'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const U = require('./usage-core.js');
const e = (usage, model = 'gpt-6.1-terra', at = 90000000) =>
  U.normalize({ status: 'done', turn: 'first', room: 'a', at, model, usage });
const costs = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' vs ' + expected);
const rates = { 'gpt-6.1-terra': [2, 0.25, 5] };
test('cache and reasoning subsets never inflate total counts or billed output', () => {
  const a = e({
    input_tokens: 15400,
    cached_input_tokens: 12000,
    cache_creation_input_tokens: 3000,
    output_tokens: 800,
    reasoning_output_tokens: 130,
  });
  assert.equal(a.total, 16200);
  assert.equal(a.input, 400);
  assert.equal(a.reason, 130);
  assert.equal(a.cost, null);
  assert.equal(a.rate, null);
  const priced = U.priced(a, rates);
  costs(priced.cost, ((400 + 3000) * 2 + 12000 * 0.25 + 800 * 5) / 1e6);
  assert.equal(priced.reported, null);
  assert.equal(priced.rate, 'user');
  const b = e({ input_tokens: 0, cached_input_tokens: 0, output_tokens: 33, cost_usd: 0 });
  assert.equal(b.cost, 0);
  assert.equal(b.estimated, null);
  const sum = U.summary([priced, b]);
  assert.equal(sum.turns, 1);
  assert.equal(sum.calls, 2);
  assert.equal(sum.known.write, 1);
  assert.equal(sum.hit, 12000 / 15400);
  costs(sum.coverage, 1);
});
test('no default price, automatic thresholds or history rewrites', () => {
  const row = e({ input_tokens: 500000, cached_input_tokens: 300000, output_tokens: 15000 });
  const legacy = { ...row, cost: 7, estimated: 7, rate: 'old-calculation' };
  const base = U.priced(legacy);
  assert.equal(base.cost, null);
  assert.equal(base.estimated, null);
  assert.equal(base.reported, null);
  const repriced = U.priced(legacy, rates);
  costs(repriced.cost, (200000 * 2 + 300000 * 0.25 + 15000 * 5) / 1e6);
  assert.equal(U.priced(repriced, {}).cost, null);
  assert.equal(legacy.cost, 7);
  assert.equal(legacy.rate, 'old-calculation');
  assert.equal(U.priced({ ...legacy, reported: 0 }, rates).cost, 0);
  assert.equal(U.priced({ ...legacy, reported: 0.02 }, rates).estimated, null);
  assert.equal(U.priced({ ...legacy, status: 'running' }, rates).cost, null);
});
test('reported costs win, unsupported models and missing subsets are not invented', () => {
  const a = e({ input_tokens: 10, cached_input_tokens: 5, output_tokens: 4, model: 'gpt-unknown' });
  assert.equal(a.cost, null);
  assert.equal(a.total, 14);
  const b = e({ input_tokens: 200, cached_input_tokens: 230, output_tokens: 6, reasoning_output_tokens: 10 });
  assert.equal(b.cached, null);
  assert.equal(b.reason, null);
  assert.equal(b.cost, null);
  assert.equal(b.input, null);
  for (const writes of [-1, 31, '8']) {
    const malformed = e({
      input_tokens: 80,
      cached_input_tokens: 50,
      cache_creation_input_tokens: writes,
      output_tokens: 5,
    });
    assert.equal(malformed.total, 85);
    assert.equal(malformed.write, null);
    assert.equal(malformed.input, null);
    assert.equal(malformed.estimated, null);
  }
  const c = e({ input_tokens: 80, cached_input_tokens: 10, output_tokens: 2, cost_usd: 0.42 });
  assert.equal(c.estimated, null);
  const all = U.summary([a, b, c, e({})]);
  assert.equal(all.cost, 0.42);
  assert.equal(all.unpriced, 220);
  assert.equal(all.coverage, 82 / 302);
  assert.equal(all.missing, 1);
  assert.equal(all.hit, 15 / 90);
});
test('mixed-service summaries keep cache subsets, count existing Codex rows and leave Claude unpriced', () => {
  const old = U.priced(e({ input_tokens: 210, cached_input_tokens: 180, output_tokens: 20 }), rates);
  delete old.service;
  const c = e(
    {
      input_tokens: 240,
      cached_input_tokens: 150,
      cache_creation_input_tokens: 40,
      output_tokens: 20,
      total_cost_usd: 0.1,
      model: 'claude-sonnet-4-6',
    },
    'claude-sonnet'
  );
  assert.equal(c.service, 'claude');
  assert.equal(c.model, 'claude-sonnet-4-6');
  assert.equal(c.total, 260);
  assert.equal(c.input, 50);
  assert.equal(c.write, 40);
  assert.equal(c.cost, null);
  assert.equal(c.estimated, null);
  assert.equal(c.reason, null);
  const rows = [old, c];
  const byService = U.groups(rows, 'service');
  assert.deepEqual(
    byService.map((x) => [x.name, x.calls, x.total]),
    [
      ['codex', 1, 230],
      ['claude', 1, 260],
    ]
  );
  const sum = U.summary(rows);
  assert.equal(sum.total, 490);
  assert.equal(sum.turns, 1);
  assert.equal(sum.raw, 450);
  assert.equal(sum.input + sum.cached + sum.write + sum.output, sum.total);
  assert.equal(sum.unpriced, 260);
  assert.equal(sum.cost, old.cost);
  costs(sum.coverage, 230 / 490);
});
test('route controls service identity even when a conflicting model is reported', () => {
  const row = e(
    { input_tokens: 20, cached_input_tokens: 5, output_tokens: 3, model: 'gpt-6-astra' },
    'claude-opus'
  );
  assert.equal(row.model, 'claude-opus');
  assert.equal(row.cost, null);
  assert.equal(e({}, 'claude-haiku').service, 'claude');
  assert.equal(U.serviceOf('arbitrary'), 'unknown');
});
test('Antigravity calls use their own route and never inherit Codex rates or assumed token subsets', () => {
  const neon = 'agy-gemini-4-neon',
    carbon = 'agy-gemini-4-carbon';
  const a = e({ input_tokens: 800, cached_input_tokens: 600, output_tokens: 70, model: 'gpt-6-astra' }, neon);
  assert.equal(a.service, 'antigravity');
  assert.equal(a.model, neon);
  assert.equal(a.total, 870);
  assert.equal(a.input, 200);
  for (const key of ['write', 'reason', 'cost', 'reported', 'estimated', 'rate']) assert.equal(a[key], null);
  const b = e({ input_tokens: 10, output_tokens: 20, model: 'gemini-4-carbon' }, carbon);
  assert.equal(b.model, carbon);
  assert.equal(b.total, 30);
  assert.equal(b.cached, null);
  assert.equal(b.input, null);
  const c = e(null, 'agy-gemini-helium');
  assert.equal(c.total, null);
  assert.equal(c.cost, null);
  const d = e({ input_tokens: 0, cached_input_tokens: 0, output_tokens: 0 }, 'agy-gemini-4-hydrogen');
  assert.equal(d.total, 0);
  assert.equal(d.cost, null);
  const old = e({ input_tokens: 50, cached_input_tokens: 0, output_tokens: 50, model: neon });
  assert.equal(old.service, 'codex');
  assert.equal(old.model, 'gpt-6.1-terra');
  const rows = [a, b, c, d, old, e({}, 'claude-opus')];
  assert.deepEqual(
    U.groups(rows, 'service').map((g) => [g.name, g.calls, g.total]),
    [
      ['antigravity', 4, 900],
      ['codex', 1, 100],
      ['claude', 1, null],
    ]
  );
  const sum = U.summary(rows);
  assert.equal(sum.total, 1000);
  assert.equal(sum.missing, 2);
  assert.equal(sum.known.cached, 3);
  // The Codex route also reported a conflicting ID, so all 1,000 tokens
  // must remain unpriced. No source supplied a price of zero.
  assert.equal(old.modelSource, 'conflict');
  assert.equal(old.estimated, null);
  assert.equal(sum.unpriced, 1000);
  assert.equal(sum.cost, null);
  assert.equal(sum.coverage, 0);
  const bin = U.chart(rows, '5', old.at).bins.at(-1);
  assert.equal(bin.missing, 2);
  assert.equal(bin.calls, 6);
  assert.equal(bin.total, sum.total);
});
test('rate matches depend on exact models, with no alias or service fallback', () => {
  const base = { input_tokens: 50, cached_input_tokens: 10, output_tokens: 3 };
  const requested = e(base);
  assert.equal(requested.modelSource, 'requested');
  assert.equal(requested.estimated, null);
  const reported = e({ ...base, model: 'gpt-6-luna' });
  assert.equal(reported.modelSource, 'reported');
  assert.equal(reported.model, 'gpt-6-luna');
  assert.equal(reported.requestedModel, 'gpt-6.1-terra');
  assert.equal(U.priced(reported, rates).cost, null);
  const exact = { 'gpt-6-luna': [3, 0, 1] };
  costs(U.priced(reported, exact).estimated, (40 * 3 + 3) / 1e6);
  for (const model of [
    'gpt-6-luna-v99',
    'gpt-future',
    'claude-sonnet',
    'agy-gemini-4-carbon',
    'model secret',
    '',
    42,
  ]) {
    const row = U.priced(e({ ...base, model }), rates);
    assert.equal(row.cost, null);
    assert.equal(row.rate, null);
    assert.equal(row.estimated, null);
  }
  const alias = 'gpt-codex-default';
  assert.equal(U.priced(e(base, alias), { [alias]: [1, 1, 1] }).cost, null);
  assert.equal(U.priced(e({ ...base, model: 'gpt-6-luna' }, alias), exact).cost, 123 / 1e6);
  const paid = U.priced(e({ ...base, model: 'invalid', cost_usd: 0.009 }), rates);
  assert.equal(paid.reported, 0.009);
  assert.equal(paid.cost, 0.009);
  assert.equal(paid.rate, null);
  for (const model of ['claude-sonnet-4-6', 'agy-gemini-4-carbon']) {
    const estimate = U.priced(e({ ...base, model }, model), { [model]: [0, 0, 0] });
    assert.equal(estimate.cost, 0);
    assert.equal(estimate.reported, null);
    assert.equal(estimate.estimated, 0);
  }
});
test('charges require valid token counts and complete rates, including explicit zeros', () => {
  const ok = { input_tokens: 800, cached_input_tokens: 0, output_tokens: 0 };
  const row = e(ok);
  assert.equal(U.priced(row, rates).cost, 0.0016);
  for (const key of Object.keys(ok)) {
    for (const n of [undefined, null, -1, NaN, 1.25, '3']) {
      assert.equal(U.priced(e({ ...ok, [key]: n }), rates).cost, null);
    }
  }
  assert.equal(U.priced(e({ ...ok, cache_creation_input_tokens: 900 }), rates).cost, null);
  for (const bad of [
    [1, 2],
    [1, null, 2],
    [1, , 3],
    [1, '', 0],
    [-1, 2, 3],
    [1, NaN, 1],
    [1, 2, Infinity],
  ]) {
    assert.equal(U.priced(row, { [row.model]: bad }).cost, null);
  }
  assert.equal(U.priced(e({ ...ok, cost_usd: 0 }), rates).cost, 0);
  assert.equal(U.priced(e({ ...ok, cost_usd: 0 }), rates).estimated, null);
  assert.equal(U.priced(e({ ...ok, cost_usd: 0 }), rates).reported, 0);
});
test('rate settings reject empty, negative, non-decimal and malformed data, while preserving zero', () => {
  for (const v of [
    undefined,
    null,
    '',
    '  ',
    '-1',
    '.',
    'NaN',
    '1e6',
    '0x10',
    '1,234',
    '12$',
    '0.000000001',
    'Infinity',
  ])
    assert.equal(U.parsePrice(v), null, String(v));
  for (const [text, value] of [
    ['0', 0],
    ['.5', 0.5],
    [' 2.55 ', 2.55],
    ['0.00000001', 1e-8],
  ])
    assert.equal(U.parsePrice(text), value);
  const kv = new Map();
  const storage = {
    getItem: (key) => kv.get(key),
    setItem: (key, v) => kv.set(key, v),
    removeItem: (key) => kv.delete(key),
  };
  assert.deepEqual(U.readPrices(storage), {});
  const a = U.writePrices(storage, 'gpt-6-luna', [0, 0, 0.25]);
  assert.deepEqual(a, { 'gpt-6-luna': [0, 0, 0.25] });
  U.writePrices(storage, 'claude-sonnet', [5, 0.5, 10]);
  assert.deepEqual(U.writePrices(storage, 'claude-sonnet', null), a);
  assert.throws(() => U.writePrices(storage, 'gpt-6-luna', [1, null, 0]));
  assert.throws(() => U.writePrices(storage, 'gpt-codex-default', [1, 0, 1]));
  assert.throws(() => U.writePrices(storage, '__proto__', [0, 0, 0]));
  assert.deepEqual(U.readPrices(storage), a);
  U.writePrices(storage, 'gpt-6-luna', null);
  assert.equal(kv.size, 0);
  for (const raw of ['false', '[]', 'null', '{}x', '{"gpt-6-luna":[null,1,2]}']) {
    kv.set(U.rateKey, raw);
    assert.throws(() => U.readPrices(storage));
  }
});
test('buckets add to visible total and preserve each call at a boundary', () => {
  const now = 1750000000000;
  const rows = [0.0, 0.5, 5, 6, 23, 24, 167, 168, 171].map((n) =>
    e({ input_tokens: 56, output_tokens: 21 }, 'gpt-6-luna', now - n * U.hour)
  );
  for (const [period, n] of [
    ['all', 9],
    ['5', 2],
    ['24', 5],
    ['168', 7],
  ]) {
    const r = U.filter(rows, 'a', period, now),
      chart = U.chart(r, period, now);
    assert.equal(r.length, n);
    assert.equal(
      chart.bins.reduce((s, b) => s + b.total, 0),
      n * 77
    );
  }
  assert.equal(U.filter(rows, 'b', 'all', now).length, 0);
});
