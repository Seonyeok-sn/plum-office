'use strict';
// A compact, offline calculation from selected usage fields and a frozen rate card.
// No client, profile, network connection or AI account is used.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const usage = require('../usage-core.js');
const cost = require('../cost-core.js');
const sample = require('../docs/measurements.json');
const { date: rateDate, sources, rates } = sample.reference;

function rows(calls) {
  return calls.map((c) => usage.normalize({ ...c, status: 'done' }));
}
function total(calls) {
  const actual = rows(calls);
  const measured = cost.summarize(actual, rates);
  const hypothetical = cost.summarize(
    actual.map((r) => ({ ...r, cached: 0, input: r.raw })),
    rates
  );
  assert.equal(measured.tokensKnown, calls.length);
  assert.equal(measured.pricedCalls, calls.length);
  // The reference model was requested. These calls do not carry the actual
  // model ID or the price of the run. Keep absent amounts as nulls.
  assert.equal(measured.reported, null);
  assert.equal(measured.reports, 0);
  return {
    calls: measured.calls,
    raw: measured.raw,
    cached: measured.cached,
    output: measured.output,
    reason: measured.reason,
    total: measured.total,
    api: measured.api,
    credits: measured.credits,
    reported: measured.reported,
    reports: measured.reports,
    noDiscountApi: hypothetical.api,
    noDiscountCredits: hypothetical.credits,
  };
}
function calculate() {
  const aggregate = (side) => total(sample.pairs.flatMap((pair) => pair[side].calls));
  const results = { all: { a: aggregate('a'), b: aggregate('b') } };
  for (const pair of sample.pairs) {
    const { name, a, b } = pair;
    assert.equal(a.calls[0].team, 'ceo');
    const plan = (calls) => calls.map(({ team, model, effort }) => [team, model, effort]);
    assert.deepEqual(plan(a.calls.slice(1)), plan(b.calls));
    const analyze = (run) => ({ ...total(run.calls), characters: run.characters });
    results[name] = { a: analyze(a), b: analyze(b) };
  }
  const all = sample.pairs.flatMap((p) => p.a.calls);
  const byStage = (calls) => ({
    planning: total(calls.filter((c) => c.team === 'ceo')),
    teams: total(calls.filter((c) => c.team !== 'ceo')),
  });
  const breakdown = {
    all: byStage(all),
    ...Object.fromEntries(sample.pairs.map((p) => [p.name, byStage(p.a.calls)])),
  };
  return {
    version: sample.version,
    date: sample.date,
    rateDate,
    sources,
    rates,
    breakdown,
    results,
  };
}
function csv() {
  // Only fixed labels and numbers from the published synthetic jobs.
  const header = [
    'task',
    'run',
    'call',
    'team',
    'requested_model',
    'effort',
    'input_incl_cache',
    'cached_input',
    'output_incl_reasoning',
    'reasoning',
    'total',
    'api_equivalent_usd',
    'standard_credit_equivalent',
    'provider_usd',
    'billed_usd',
    'rate_date',
  ];
  const lines = [header.join(',')];
  for (const pair of sample.pairs)
    for (const k of ['a', 'b']) {
      rows(pair[k].calls).forEach((r, i) => {
        const ref = cost.reference(r, rates);
        const row = [
          pair.name,
          k.toUpperCase(),
          i + 1,
          r.team,
          r.model,
          r.effort,
          r.raw,
          r.cached,
          r.output,
          r.reason,
          r.total,
          ref.api,
          ref.credits,
          r.reported,
          '',
          rateDate,
        ];
        for (const value of row) assert.match(String(value ?? ''), /^[A-Za-z0-9][A-Za-z0-9._-]*$|^$/);
        lines.push(row.join(','));
      });
    }
  return lines.join('\r\n') + '\r\n';
}
if (require.main === module) {
  const data = calculate();
  if (process.argv[2] === '--csv') process.stdout.write(csv());
  else if (process.argv[2] === '--check') {
    const expected = fs.readFileSync(path.join(__dirname, '../docs/measurements.csv'), 'utf8');
    assert.equal(expected.replaceAll('\r\n', '\n'), csv().replaceAll('\r\n', '\n'));
  } else process.stdout.write(JSON.stringify(data, null, 2) + '\n');
}
module.exports = { calculate, csv };
