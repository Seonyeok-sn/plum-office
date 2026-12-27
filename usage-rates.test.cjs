'use strict';
// All rows and storage errors are synthetic, in an isolated offline browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');
const U = require('./usage-core.js');
const luna = 'gpt-6-luna',
  custom = 'claude-sonnet-4-6';

async function pricePage(t, language = 'en') {
  const browser = await launch(language);
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1360, height: 840 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Unexpected network request');
  });
  t.after(() => assert.deepEqual(errors, []));
  await p.addInitScript((key) => {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      const native = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (args[0] === key && window.denyRates === method)
          throw new DOMException('Simulated storage error', 'QuotaExceededError');
        return native.apply(this, args);
      };
    }
  }, U.rateKey);
  await p.goto(entry);
  const meter = p.locator('#meter');
  const fields = meter.locator('[data-rate-field]');
  const edit = async (...values) => {
    for (const [index, value] of values.entries()) await fields.nth(index).fill(value);
  };
  const open = async (n = 0) => {
    await p.evaluate(() => UsagePanel.show());
    await p.waitForFunction(
      (n) => Number(document.querySelector('[data-stat=calls]')?.dataset.value) === n,
      n
    );
    await meter.locator('[data-price]').click();
    await fields.first().waitFor();
  };
  const call = async (id, usage, model = luna, status = 'done') =>
    p.evaluate(
      ({ id, usage, model, status }) => {
        const at = Date.now();
        UsagePanel.record({
          id,
          turn: 'test',
          room: current().id,
          started: at - 100,
          at,
          status,
          team: 'Design',
          model,
          usage,
        });
      },
      { id, usage, model, status }
    );
  const cost = async (expected) => {
    const actual = await meter.locator('[data-stat=cost]').getAttribute('data-value');
    if (expected === null) return assert.equal(actual, '');
    assert.notEqual(actual, '');
    assert.ok(Math.abs(Number(actual) - expected) < 1e-10, actual + ' vs ' + expected);
  };
  return {
    p,
    meter,
    fields,
    open,
    edit,
    call,
    cost,
    select: (model) => meter.locator('[data-rate-model]').selectOption(model),
    save: () => meter.locator('[data-save-rate]').click(),
    clear: () => meter.locator('[data-clear-rate]').click(),
    message: () => meter.locator('#rateMessage').innerText(),
    saved: () => p.evaluate((key) => JSON.parse(localStorage.getItem(key)), U.rateKey),
  };
}
const base = { input_tokens: 1_000_000, cached_input_tokens: 0, output_tokens: 0 };

test('Rates are optional and editable during a live call, even when a value is explicitly zero', async (t) => {
  const { p, meter, fields, open, edit, call, cost, save, clear, select, message, saved } =
    await pricePage(t);
  await call('first', base);
  await open(1);
  await cost(null);
  assert.equal(await saved(), null);
  assert.equal(await meter.locator('[data-rate-model] option[value="gpt-codex-default"]').count(), 0);
  assert.equal(await fields.first().inputValue(), '');
  assert.match(await meter.locator('.u-cost').innerText(), /Unpriced/);
  await edit('1', '', '2');
  await save();
  assert.match(await message(), /non-negative/);
  assert.equal(await fields.nth(1).getAttribute('aria-invalid'), 'true');
  assert.equal(await saved(), null);
  await edit('-1', '0.25', '4');
  await save();
  await cost(null);
  assert.equal(await saved(), null);
  await edit('0', '.25', '4');
  await fields.last().press('Enter');
  await cost(0);
  assert.deepEqual(await saved(), { [luna]: [0, 0.25, 4] });
  await fields.first().fill('2');
  await call('next', null, luna, 'running');
  assert.equal(await fields.first().inputValue(), '2');
  assert.equal(
    await fields.first().evaluate((el) => document.activeElement === el && el.selectionStart === 1),
    true
  );
  await cost(0);
  await save();
  await cost(2);
  await call('next', {
    input_tokens: 800000,
    cached_input_tokens: 300000,
    cache_creation_input_tokens: 100000,
    output_tokens: 50000,
  });
  await cost(3.275);
  // An exact reported model can be priced without pricing other models on the same route.
  await call('third', { ...base, model: custom }, 'claude-sonnet');
  await select('claude-sonnet');
  await edit('12', '1', '1');
  await save();
  await cost(3.275);
  await select(custom);
  await edit('0.01', '0', '4');
  await save();
  await cost(3.285);
  await call('mismatch', { ...base, model: custom });
  await cost(3.285);
  await call('free', { ...base, cost_usd: 0 });
  await cost(3.285);
  await call('missing', { input_tokens: 100, output_tokens: 500 });
  await cost(3.285);
  await p.reload();
  await open(6);
  await cost(3.285);
  await select(luna);
  assert.equal(await fields.first().inputValue(), '2');
  await clear();
  await cost(0.01);
  assert.equal(Object.hasOwn(await saved(), luna), false);
  await select(custom);
  await clear();
  await cost(0);
  assert.match(await meter.locator('.u-cost').innerText(), /Reported/);
  await select('claude-sonnet');
  await clear();
  assert.equal(await saved(), null);
});

test('Legacy estimates stay out of totals and provider amounts survive repricing, deletion or failed storage', async (t) => {
  const { p, meter, open, edit, call, cost, save, clear, select, message, saved } = await pricePage(t, 'ko');
  await call('old', base);
  await call('provider', { ...base, cost_usd: 0.125 });
  await open(2);
  await p.evaluate(async () => {
    const req = indexedDB.open('plum.office.usage');
    const ledger = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = ledger.transaction('calls', 'readwrite');
    const store = tx.objectStore('calls'),
      get = store.get('old');
    get.onsuccess = () =>
      store.put({ ...get.result, reported: null, cost: 42, estimated: 42, rate: 'legacy' });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    ledger.close();
  });
  await p.reload();
  await open(2);
  await cost(0.125);
  await select(luna);
  await edit('1', '0', '0');
  await save();
  await cost(1.125);
  assert.match(await message(), /이전 호출/);
  await p.evaluate(() => {
    window.denyRates = 'setItem';
  });
  await edit('3');
  await save();
  assert.match(await message(), /저장하지 못했어요/);
  await cost(1.125);
  assert.deepEqual(await saved(), { [luna]: [1, 0, 0] });
  await p.evaluate(() => {
    window.denyRates = 'removeItem';
  });
  await clear();
  assert.match(await message(), /저장하지 못했어요/);
  await cost(1.125);
  assert.deepEqual(await saved(), { [luna]: [1, 0, 0] });
  await p.evaluate(() => {
    window.denyRates = '';
  });
  await clear();
  await cost(0.125);
  await p.reload();
  await open(2);
  await cost(0.125);
  await meter.locator('[data-group=events]').click();
  const prices = await meter.locator('.u-call-cost').allInnerTexts();
  assert.equal(prices.filter((text) => text.includes('제공자 보고액')).length, 1);
  assert.equal(prices.filter((text) => text.includes('42')).length, 0);
});
test('Malformed local settings fail closed, with visible recovery and no model requests', async (t) => {
  const { p, meter, open, edit, call, cost, save, clear, saved } = await pricePage(t);
  await p.evaluate((key) => localStorage.setItem(key, '{"wrong":[1,2,3]}'), U.rateKey);
  await p.reload();
  await call('sample', base);
  await open(1);
  await cost(null);
  assert.match(await meter.innerText(), /Saved rates are invalid/);
  assert.equal(await meter.locator('[data-save-rate]').isDisabled(), true);
  await clear();
  assert.equal(await saved(), null);
  await edit('0.00000001', '0', '1');
  await save();
  await cost(1e-8);
  await p.reload();
  await open(1);
  await cost(1e-8);
  assert.equal(await meter.locator('[data-rate-field="0"]').inputValue(), '0.00000001');
});
test('Default CLI routes need a reported ID, while unreadable settings never become zero-dollar estimates', async (t) => {
  const { p, meter, open, edit, call, cost, save, select } = await pricePage(t);
  await call('alias-only', base, 'gpt-codex-default');
  await call('identified', { ...base, model: 'gpt-6.5-example' }, 'gpt-codex-default');
  await open(2);
  await cost(null);
  await select('gpt-6.5-example');
  await edit('1.50', '0', '0');
  await save();
  await cost(1.5);
  await meter.locator('[data-group=events]').click();
  assert.match(await meter.locator('.u-events').innerText(), /Model ID unavailable/);
  assert.match(await meter.locator('.u-events').innerText(), /Reported ID.*gpt-6.5-example.*CLI default/);
  await p.addInitScript(() => {
    window.denyRates = 'getItem';
  });
  await p.reload();
  await open(2);
  await cost(null);
  assert.match(await meter.locator('.u-warning').innerText(), /could not read rates/i);
  await call('reported', { cost_usd: 0.09 });
  await cost(0.09);
  assert.equal(await meter.locator('[data-stat=total]').getAttribute('data-value'), '2000000');
});
