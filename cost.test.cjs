'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const usage = require('./usage-core.js');
const cost = require('./cost-core.js');
const { calculate, csv } = require('./scripts/measurements.cjs');
const { launch, entry } = require('./tests/browser.cjs');
const { openComparison } = require('./tests/measured.cjs');
const { mockBridge, connectFixture } = require('./tests/bookshop.cjs');
const { models } = require('./pipeline.js');

function row(id, u = {}, route = 'gpt-6.1-sol') {
  return usage.normalize({
    id,
    turn: 'test',
    model: route,
    status: 'done',
    usage: {
      input_tokens: 900,
      cached_input_tokens: 500,
      output_tokens: 100,
      reasoning_output_tokens: 70,
      ...u,
    },
  });
}
test('17 recorded calls reproduce the published pairs without inferring a bill', () => {
  const m = calculate().results;
  const labels = [
    'calls',
    'total',
    'raw',
    'cached',
    'output',
    'reason',
    'api',
    'credits',
    'noDiscountApi',
    'reported',
    'reports',
  ];
  const simplify = (run) => labels.map((k) => run[k]);
  assert.deepEqual(simplify(m.all.a), [
    10,
    174969,
    171625,
    7680,
    3344,
    204,
    0.2255947,
    5.6398675,
    0.2401867,
    null,
    0,
  ]);
  assert.deepEqual(simplify(m.all.b), [
    7,
    114934,
    113078,
    16512,
    1856,
    225,
    0.0938861,
    2.3471525,
    0.1095725,
    null,
    0,
  ]);
  assert.deepEqual(
    ['notice', 'decision', 'event'].map((k) => [m[k].a.total, m[k].b.total]),
    [
      [33796, 14384],
      [48958, 28956],
      [92215, 71594],
    ]
  );
  assert.equal(m.event.a.characters, 1387);
  assert.equal(m.event.b.characters - 1800, 29);
  assert.equal(csv().trimEnd().split('\r\n').length, 18);
  assert.equal(
    readFileSync(join(__dirname, 'docs/measurements.csv'), 'utf8').replaceAll('\r', ''),
    csv().replaceAll('\r', '')
  );
  const fields = csv()
    .trimEnd()
    .split('\r\n')
    .slice(1)
    .map((s) => s.split(','));
  assert.ok(fields.every((f) => f.length === 16 && f[13] === '' && f[14] === ''));
});
test('the archived rates reproduce the planning and execution components even after live rate changes', () => {
  const { results, breakdown, rates, rateDate } = calculate();
  assert.equal(rateDate, '2026-12-27');
  const { planning, teams } = breakdown.all;
  assert.deepEqual([planning.calls, planning.total, planning.api], [3, 59029, 0.11637]);
  assert.deepEqual([teams.calls, teams.total, teams.api], [7, 115940, 0.1092247]);
  // All recorded values fit in 10^-8 units. Add the integers to avoid
  // binary floating point rounding in a + b, even for a one-cent change.
  const ticks = (n) => BigInt(n.toFixed(8).replace('.', ''));
  for (const [name, { planning: a, teams: b }] of Object.entries(breakdown)) {
    for (const key of ['total', 'raw', 'output', 'calls', 'api', 'noDiscountApi', 'credits'])
      assert.equal(ticks(a[key]) + ticks(b[key]), ticks(results[name].a[key]));
  }
  const alternative = structuredClone(rates);
  alternative['gpt-6.1-sol'].api = [0, 0, 0];
  const record = row('a');
  assert.equal(cost.reference(record, alternative).api, 0);
  assert.equal(cost.reference(record, rates).api, 0.00185);
  assert.equal(calculate().results.all.a.api, 0.2255947);
});
test('all six released final answers match their measured lengths and selected requirements', () => {
  const originals = require('./docs/outputs.json');
  const records = require('./docs/measurements.json');
  assert.deepEqual(
    Object.keys(originals),
    records.pairs.map((p) => p.name)
  );
  for (const pair of records.pairs) {
    const runs = originals[pair.name];
    assert.deepEqual(Object.keys(runs), ['a', 'b']);
    for (const side of ['a', 'b']) {
      const answer = runs[side];
      assert.equal(Array.from(answer).length, pair[side].characters);
      if (pair.name === 'notice') {
        const lines = answer.split(/\n+/);
        assert.equal(lines.length, 2);
        assert.match(lines[1], /^.+3월 4일[^.]*휴관[^.]*\. [^.]*3월 5일 오전 10시[^.]*\.$/);
      } else if (pair.name === 'decision') {
        for (const term of ['B를 선택', '60석', '45명', '24만 원', '25만 원', '남는 예산은 1만 원'])
          assert(answer.includes(term));
        assert(answer.split('.').filter((s) => s).length <= 3);
      } else {
        for (const term of [
          '<title>한밤책방',
          '<meta name="description"',
          '4월 12일 오후 7시',
          '2층 낭독실',
          '선착순 20명',
          '매장 카운터',
          '무료',
        ])
          assert(answer.includes(term));
        assert.doesNotMatch(answer, /<script|\bsrc\s*=|url\s*\(|https?:|@import/i);
        assert.equal(Array.from(answer).length <= 1800, side === 'a');
      }
    }
  }
});
test('separate missing reports, estimated prices, provider zeroes and normalized subtotals', () => {
  const a = row('a', { cost_usd: 0 });
  const b = usage.priced(row('b'), { 'gpt-6.1-sol': [10, 1, 12] });
  const m = cost.summarize([a, b]);
  assert.equal(m.reported, null);
  assert.equal(m.reports, 1);
  assert.equal(m.estimated, null);
  assert.equal(m.api, 0.0037);
  assert.equal(m.credits, 0.0925);
  assert.equal(m.total, 2000);
  assert.equal(cost.summarize([a]).reported, 0);
  assert.equal(cost.summarize([b]).estimated, 0.0057);
  assert.equal(cost.summarize([a, { ...b, status: 'canceled' }]).total, null);
  assert.equal(cost.summarize([a, { ...b, status: 'running' }]).api, null);
  assert.deepEqual(cost.difference(0, 0.5), { delta: 0.5, percent: null });
  assert.deepEqual(cost.difference(null, 0), { delta: null, percent: null });
  assert.deepEqual(cost.difference(100, 75), { delta: -25, percent: -25 });
  assert.equal(cost.difference(0.1, 0.10000001).delta, 1e-8);
  assert.equal(cost.validEntry('1000000000.00000001'), false);
  assert.equal(cost.validEntry('999999999.99999999'), false);
  assert.equal(cost.validEntry('.125'), true);
  assert.equal(cost.summarize([{ ...a, total: Number.MAX_SAFE_INTEGER }]).total, Number.MAX_SAFE_INTEGER);
  assert.equal(cost.summarize([a, { ...a, total: Number.MAX_SAFE_INTEGER }]).total, null);
});
test('malformed counters, provider conflicts and unsupported IDs cannot create price equivalents', () => {
  for (const invalid of [
    row('a', { cached_input_tokens: null }),
    row('b', { cache_creation_input_tokens: 401 }),
    row('c', { input_tokens: -2 }),
    row('d', { model: 'agy-gemini-4-neon' }),
    row('e', {}, 'gpt-codex-default'),
    row('f', {}, 'claude-opus'),
    row('g', { model: 'gpt-not-listed' }),
    { ...row('h'), total: 12 },
    { ...row('i'), modelSource: 'unknown' },
  ])
    assert.deepEqual(cost.reference(invalid), { api: null, credits: null });
  assert.equal(cost.reference(row('w', { cache_creation_input_tokens: 40 })).api, null);
  assert.equal(cost.reference(row('w', { cache_creation_input_tokens: 40 })).credits, 0.04625);
  assert.equal(cost.reference(row('l', { input_tokens: 272001 })).api, null);
  assert.equal(cost.reference(row('z', { model: 'gpt-6-luna' })).api, 0.000095);
});
test('statement values require exact call membership, one unit and explicit input', () => {
  const storage = new Map();
  const proxy = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  const a = row('a'),
    b = row('b');
  assert.equal(cost.receipt(proxy, [a]), null);
  for (const v of [undefined, NaN, '', ' ', '-1', '2.123456789', '1e3', '1,500', '0x3', '1000000001'])
    assert.throws(() => cost.storeReceipt(proxy, [a], v, 'USD'));
  assert.throws(() => cost.storeReceipt(proxy, [a], '1', 'EUR'));
  assert.throws(() => cost.storeReceipt(proxy, [a, a], '1', 'USD'));
  assert.throws(() => cost.storeReceipt(proxy, [a, { ...b, turn: 'other' }], '1', 'USD'));
  assert.throws(() => cost.storeReceipt(proxy, [{ ...a, status: 'running' }], '1', 'USD'));
  cost.storeReceipt(proxy, [a, b], '0.00000001', 'credits');
  assert.deepEqual(cost.receipt(proxy, [b, a]), { unit: 'credits', amount: 1e-8 });
  assert.deepEqual(cost.receipt(proxy, [a]), { stale: true });
  assert.deepEqual(cost.receipt(proxy, [a, b, row('c')]), { stale: true });
  cost.storeReceipt(proxy, [a], '0', 'KRW');
  assert.deepEqual(cost.receipt(proxy, [a]), { unit: 'KRW', amount: 0 });
  storage.set(storage.keys().next().value, '{"amount":-2}');
  assert.throws(() => cost.receipt(proxy, [a]));
  cost.storeReceipt(proxy, [a], null);
  assert.equal(storage.size, 0);
});
async function screen(t, lang) {
  const browser = await launch(lang);
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Network call');
  });
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (s) => {
          window.copiedStats = s;
        },
      },
    })
  );
  await p.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
  return p;
}
async function audit(p) {
  const problems = await p.evaluate(async () => {
    const report = await axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    });
    return report.violations.map((r) => [r.id, r.nodes.slice(0, 2).map((v) => [v.target, v.failureSummary])]);
  });
  assert.deepEqual(problems, []);
}
for (const lang of ['en', 'ko'])
  test(
    'Compare saved work, incomplete plans, statement entries and copy only figures (' + lang + ')',
    async (t) => {
      const p = await screen(t, lang);
      const close = () => p.click('#meter [data-usage-close]');
      const open = async () => {
        await p.locator('[data-do=usage]:visible').first().click();
        await p.click('#meter [data-src=compare]');
      };
      const diff = (k) => p.innerText('[data-metric=' + k + '] td:last-child');
      await openComparison(p, async (state) => {
        await open();
        assert.equal(await p.isDisabled('[data-bill-input="0"]'), state === 'awaiting');
        assert.equal(await p.isDisabled('[data-pair="1"]'), true);
        assert.equal(await diff('total'), '—');
        await close();
      });
      assert.match(await p.innerText('.cost-status'), lang === 'ko' ? /단계가 같아요/ : /steps match/);
      assert.match(await diff('total'), /−20,621/);
      assert.match(await diff('api'), /−41.5%/);
      assert.equal(await diff('reported'), '—');
      assert.equal(await p.locator('[data-call-breakdown]').count(), 9);
      const first = p.locator('[data-call-breakdown]').first();
      await first.focus();
      await p.keyboard.press('Enter');
      const opened = p.locator('.cost-call[open]');
      assert.equal(await opened.locator('[data-call-metric=api]').innerText(), '$0.048158');
      assert.equal(await opened.locator('[data-call-metric=reported]').innerText(), '—');
      assert.equal(await opened.locator('[data-call-metric=output]').innerText(), '978');
      assert.match(
        await opened.locator('.cost-cells').innerText(),
        lang === 'ko' ? /요청 모델/ : /Requested model/
      );
      await audit(p);
      await p.click('[data-swap]');
      assert.equal(await opened.locator('[data-call-metric=api]').innerText(), '$0.048158');
      assert.equal(await p.locator('.cost-run').last().locator('.cost-call[open]').count(), 1);
      assert.match(await diff('total'), /\+20,621/);
      await p.selectOption('[data-pair="0"]', await p.inputValue('[data-pair="1"]'));
      assert.match(await diff('total'), /−20,621/);
      await p.click('[data-bills] summary');
      const save = async (i, value, unit) => {
        await p.selectOption('[data-bill-unit="' + i + '"]', unit);
        await p.fill('[data-bill-input="' + i + '"]', value);
        await p.click('[data-receipt="' + i + '"] button[type=submit]');
      };
      await save(0, '-25', 'USD');
      assert.equal(await p.locator('#bill-status.cost-warning').count(), 1);
      await save(0, '10.00', 'USD');
      await save(1, '3.75', 'credits');
      assert.equal(await diff('paid'), '—');
      await save(1, '3.75', 'USD');
      assert.match(await diff('paid'), /−\$6\.25/);
      await p.locator('[data-call-breakdown]').last().click();
      assert.equal(await opened.last().locator('[data-call-metric=cached]').innerText(), '16,512');
      assert.equal(await opened.last().locator('[data-call-metric=api]').innerText(), '$0.0070246');
      assert.equal(await opened.last().locator('[data-call-metric=reported]').innerText(), '—');
      await p.click('[data-cost-copy]');
      const copied = await p.evaluate(() => window.copiedStats);
      assert.match(copied, /statementManual\t10\t3\.75/);
      assert.match(copied, /providerReportedUSD\t\t\n/);
      assert.doesNotMatch(copied, /Bookshop|reading|낭독회|gpt-/i);
      await p.click('[data-method] summary');
      for (const width of [1280, 1120, 830, 720, 390, 320]) {
        await p.setViewportSize({ width, height: 832 });
        const clipped = await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              '#meter,#meter .u-body,#meter .cost-columns,#meter .u-head,#meter .cost-picker,#meter form,#meter .cost-cells,#meter .cost-call summary'
            ),
          ]
            .filter((x) => x.scrollWidth > x.clientWidth + 1)
            .map((x) => [x.className, x.clientWidth, x.scrollWidth])
        );
        assert.deepEqual(clipped, [], String(width) + ' ' + JSON.stringify(clipped));
      }
      await audit(p);
      await p.setViewportSize({ width: 1440, height: 900 });
      await close();
      await p.reload();
      await open();
      await p.waitForFunction(() =>
        document.querySelector('[data-metric=paid] td:last-child')?.innerText.includes('6.25')
      );
      await p.click('[data-bills] summary');
      await p.click('[data-bill-clear="1"]');
      assert.equal(await diff('paid'), '—');
      await p.click('[data-src=app]');
      assert.equal(await p.locator('#meter .cost-view').count(), 0);
      await close();
    }
  );
test('Live completion refreshes an open comparison without reopening, with missing cached counts uncolored', async (t) => {
  const p = await screen(t, 'en');
  await p.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
  await p.goto(entry);
  await connectFixture(p);
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  const open = async () => {
    await click('usage');
    await p.click('#meter [data-src=compare]');
  };
  await open();
  await p.waitForSelector('#meter .u-empty');
  await p.keyboard.press('Escape');
  for (let i = 0; i < 2; i++) {
    if (i) await click('new');
    await p.selectOption('#mode', 'lite');
    await p.fill('#ask', 'Two plus ' + i);
    if ((await p.locator('#review').getAttribute('data-do')) === 'review') {
      await click('review');
      await click('run');
    } else await click('instant');
    await p.waitForFunction((n) => previewTest.calls.length === n, i + 1);
    if (i) await open();
    await p.evaluate(
      (n) =>
        previewTest.reply(n, String(n + 2), {
          input_tokens: 100,
          cached_input_tokens: n ? undefined : 0,
          output_tokens: n + 1,
        }),
      i
    );
    await p.waitForFunction((n) => !ui.busy && historyRow().doc === String(n + 2), i);
  }
  await p.waitForFunction(() =>
    document.querySelector('[data-metric=total] td:last-child')?.innerText.includes('+1')
  );
  assert.equal(await p.locator('.cost-run h4').filter({ hasText: 'Quick' }).count(), 2);
  assert.equal(await p.locator('.cost-bar i').count(), 3);
  assert.equal(await p.innerText('[data-metric=api] td:last-child'), '—');
  assert.equal(await p.isEnabled('[data-bill-input="1"]'), true);
});
