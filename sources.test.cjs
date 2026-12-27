'use strict';

// Run the real UI in a fresh, offline Edge profile. No external application or
// account is touched. The host only answers ping and receives usage requests.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');

function offlineHost(allowed) {
  if (window !== window.top) return;
  const events = new EventTarget();
  const send = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  const requests = [];
  window.testSources = { send, requests };
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', 'auto');
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(message) {
      if (message.op === 'locale') {
        if (message.lang !== 'ko' || Object.keys(message).length !== 2)
          throw Error('Unexpected locale message');
        return;
      }
      if (message.op === 'ping') {
        queueMicrotask(() =>
          send({
            type: 'ready',
            available: true,
            usageSources: true,
            models: allowed,
            parallel: 3,
            efforts: ['low', 'medium', 'high'],
          })
        );
      } else requests.push(structuredClone(message));
    },
  };
}

async function savedData() {
  const get = (r) =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  const values = [{ ...localStorage }, { ...sessionStorage }];
  for (const { name } of await indexedDB.databases()) {
    const db = await get(indexedDB.open(name));
    try {
      for (const key of db.objectStoreNames) {
        const rows = db.transaction(key, 'readonly').objectStore(key);
        values.push(await Promise.all([get(rows.getAllKeys()), get(rows.getAll())]));
      }
    } finally {
      db.close();
    }
  }
  return JSON.stringify(values);
}

const at = Date.UTC(2026, 11, 26, 4, 30),
  hour = 3600000;
async function usagePage(t) {
  const browser = await launch();
  t.after(() => browser.close());
  const context = await browser.newContext({
    offline: true,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  const faults = [];
  await context.route(/^https?:/i, (req) => {
    faults.push('Unexpected outbound connection');
    return req.abort();
  });
  await context.addInitScript(offlineHost, Object.values(models));
  const p = await context.newPage();
  p.on('pageerror', (e) => faults.push(e.message));
  p.setDefaultTimeout(5000);
  await p.clock.setFixedTime(new Date(at));
  await p.goto(entry);
  t.after(() => assert.deepEqual(faults, []));
  await p.waitForFunction(() => ui.live.includes('luna'));
  return p;
}

test('Account and device usage streams into its own view and never enters the app ledger', async (t) => {
  const p = await usagePage(t);
  const meter = p.locator('dialog#meter');
  const cell = (key, scope = 'tfoot') => meter.locator('.src-sheet ' + scope + ' .u-col-' + key);
  const rows = meter.locator('[data-pc-row]');
  const modelOrder = () => rows.evaluateAll((items) => items.map((el) => el.dataset.pcRow));
  const click = (selector) => meter.locator(selector).click();
  const switchTo = (target) => click('[data-src="' + target + '"]');
  const open = () => p.locator('[data-do="usage"]').first().click();
  const send = (data) => p.evaluate((d) => window.testSources.send(d), data);
  const requests = () => p.evaluate(() => window.testSources.requests);
  const request = async (count) => {
    const sent = await requests();
    assert.equal(sent.length, count, 'Unexpected operation or duplicate lookup');
    for (const item of sent) {
      assert.deepEqual(Object.keys(item).sort(), ['id', 'op']);
      assert.equal(item.op, 'usageSources');
      assert.ok(item.id);
    }
    return sent.at(-1).id;
  };
  const complete = (id, payload) => send({ type: 'usageSources', id, at, ...payload });
  const partial = (id, source, data) => send({ type: 'usagePartial', id, at, source, data });
  const marker = 'offline-only-marker-894';
  const row = (ago, model, calls, raw, cached, output, reason) => ({
    at: at - ago * hour,
    model,
    calls,
    raw,
    cached,
    input: raw - cached,
    output,
    reason,
    write: 0,
    total: raw + output,
  });
  const codex = {
    status: 'ok',
    rows: [
      row(168, models.terra, 50, 90000, 0, 11, null), // excluded at 7-day edge
      row(24, null, 9, 3000, 800, 120, null),
      row(5, models.luna, 5, 800, 200, 80, 60),
      row(2, models.sol, 3, 20000, 12000, 1000, 230),
      row(0.25, models.sol, 2, 10000, 3000, 400, 70),
    ],
    limits: [{ used: 19, minutes: 10080, at: at - hour, reset: at + hour }],
  };
  const chatgpt = {
    status: 'ok',
    at,
    lifetime: 387654321,
    peak: 54321,
    days: [
      { date: '2026-12-26', tokens: 13579 },
      { date: '2026-12-25', tokens: 54321 },
    ],
    limits: [
      { name: 'codex', minutes: 300, used: 37.5, reset: at + hour },
      { name: 'codex', minutes: 10080, used: 70, reset: at + hour },
    ],
  };
  const antigravity = {
    status: 'ok',
    at,
    limits: [
      { name: marker, window: 'weekly', remaining: 25, resetAt: at + hour },
      { name: marker, window: '5h', remaining: null, count: 17 },
      { name: '<em>Disabled</em>', window: 'weekly', remaining: 93, disabled: true },
    ],
  };
  const result = { chatgpt, codex, antigravity };
  const ready = () => p.waitForFunction(() => ui.live.includes('luna'));
  assert.deepEqual(await requests(), []);
  await open();
  assert.deepEqual(await requests(), [], 'Opening app usage must not request account or device data');
  assert.equal(await meter.locator('[data-src="app"]').getAttribute('aria-pressed'), 'true');
  await switchTo('external');
  const first = await request(1);
  const sync = meter.locator('[data-sync-sources]');
  assert.ok(await sync.isDisabled());
  assert.equal(await meter.locator('[data-src="external"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await meter.locator('.src-body [role="status"]').count(), 3);
  await partial('stale', 'antigravity', antigravity);
  assert.ok(!(await meter.innerText()).includes(marker));
  await partial(first, 'codex', codex);
  assert.equal(await meter.locator('.src-body [role="status"]').count(), 2);
  assert.equal(await cell('total').getAttribute('title'), '32,280');
  assert.equal(await cell('calls').innerText(), '10');
  assert.equal(await cell('input').getAttribute('title'), '15,600');
  assert.equal(await cell('output').innerText(), '1,480');
  assert.equal(await cell('reason').innerText(), '360');
  assert.equal(await cell('cached').getAttribute('title'), '15,200');
  assert.equal(await cell('hit').innerText(), '49.4%');
  assert.deepEqual(await modelOrder(), [models.sol, models.luna]);
  await partial(first, 'chatgpt', chatgpt);
  assert.equal(await meter.locator('.src-body [role="status"]').count(), 1);
  assert.match(await meter.innerText(), /62\.5% 남음/);
  assert.match(await meter.innerText(), /30% 남음/);
  assert.doesNotMatch(await meter.innerText(), /81% 남음/);
  assert.equal(await meter.locator('.src-bars i').count(), 2);
  await click('[data-daily]');
  assert.deepEqual(await meter.locator('.src-daily b').allInnerTexts(), ['13,579', '54,321']);
  await click('[data-daily]');
  assert.equal(await meter.locator('.src-bars i').last().getAttribute('title'), '2026-12-26 · 13,579 토큰');
  await switchTo('app');
  const appCalls = meter.locator('[data-stat="calls"]');
  assert.equal(await appCalls.getAttribute('data-value'), '0');
  await partial(first, 'antigravity', antigravity);
  await complete(first, result);
  assert.equal(
    await appCalls.getAttribute('data-value'),
    '0',
    'The final event must not replace the visible app tab'
  );
  await switchTo('external');
  assert.ok(await sync.isEnabled());
  assert.equal(await request(1), first);
  assert.match(await meter.innerText(), /25% 남음/);
  assert.match(await meter.innerText(), /17회 남음/);
  assert.match(await meter.innerText(), /사용 불가/);
  assert.ok((await meter.innerText()).includes(marker));
  assert.equal(await meter.locator('.src-google em').count(), 0);
  await click('[data-src-exact]');
  assert.equal(await cell('total').innerText(), '32,280');
  assert.equal(await meter.locator('.src-history b').first().innerText(), '387,654,321');
  await click('[data-pc-sort="total"]');
  assert.deepEqual(await modelOrder(), [models.luna, models.sol]);
  await click('[data-pc-row="' + models.sol + '"]');
  assert.equal(await meter.locator('.src-sheet .u-child').count(), 2);
  assert.deepEqual(await cell('total', 'tbody .u-child').allInnerTexts(), ['10,400', '21,000']);
  await click('[data-pc-span="5"]');
  assert.equal(await cell('total').innerText(), '31,400');
  assert.equal(await cell('calls').innerText(), '5');
  assert.equal(await rows.count(), 1);
  await click('[data-pc-span="168"]');
  assert.equal(await cell('total').innerText(), '35,400');
  assert.equal(await cell('calls').innerText(), '19');
  assert.equal(await rows.count(), 3);
  assert.match(await rows.nth(1).innerText(), /모델 미보고/);
  assert.equal(await cell('reason').innerText(), '360*');
  await click('[data-pc-span="24"]');
  await sync.click();
  const second = await request(2);
  assert.notEqual(second, first);
  await complete(first, result);
  assert.ok(await sync.isDisabled());
  assert.equal(await meter.locator('.src-sheet').count(), 0);
  await complete(second, {
    codex: { ...codex, status: 'partial' },
    antigravity: { status: 'unavailable', reason: 'login' },
    chatgpt: { status: 'unavailable' },
  });
  assert.match(await meter.innerText(), /81% 남음/);
  assert.match(await meter.innerText(), /마지막 기록/);
  assert.match(await meter.innerText(), /일부 기록/);
  assert.match(await meter.innerText(), /로그인/);
  assert.ok(!(await meter.innerText()).includes(marker));
  await sync.click();
  await complete(await request(3), result);
  await p.setViewportSize({ width: 390, height: 800 });
  await p.evaluate(() => document.fonts.ready);
  const bounds = await meter.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return [b.left, b.top, innerWidth - b.right, innerHeight - b.bottom, el.clientWidth - el.scrollWidth];
  });
  assert.ok(
    bounds.every((x) => x >= -1),
    JSON.stringify(bounds)
  );
  await click('[data-usage-close]');
  await meter.waitFor({ state: 'hidden' });
  assert.doesNotMatch(
    await p.evaluate(savedData),
    /offline-only-marker-894|387654321|387,654,321|dailyUsageBuckets|usageSources/
  );
  assert.equal((await requests()).length, 3);
  await p.reload();
  await ready();
  await open();
  assert.ok(!(await meter.innerText()).includes(marker));
  await switchTo('external');
  await complete(await request(1), {
    codex: { status: 'empty', rows: [] },
    chatgpt: { status: 'unavailable' },
    antigravity: { status: 'unavailable' },
  });
  assert.equal(await meter.locator('.src-sheet').count(), 0);
  assert.match(await meter.innerText(), /보고된 사용 기록이 없어요/);
  await switchTo('app');
  assert.equal(await appCalls.getAttribute('data-value'), '0');
  await switchTo('external');
  await sync.click();
  const late = await request(2);
  await send({
    type: 'ready',
    available: true,
    usageSources: true,
    models: ['claude-sonnet'],
    parallel: 3,
    efforts: ['low', 'medium', 'high'],
  });
  await complete(late, result);
  assert.match(await meter.innerText(), /Codex 연결 안 됨/);
  assert.ok(!(await meter.innerText()).includes(marker));
  assert.equal(await meter.locator('.src-sheet').count(), 0);
  await sync.click();
  await complete(await request(3), result);
  assert.match(await meter.innerText(), /25% 남음/);
  assert.equal(await meter.locator('.src-history').count(), 0);
  assert.equal(await meter.locator('.src-sheet').count(), 0);
});

test('Antigravity quota follows the active connection and stays separate from per-call token reports', async (t) => {
  const p = await usagePage(t);
  const meter = p.locator('dialog#meter');
  const send = (data) => p.evaluate((d) => testSources.send(d), data);
  const connect = (models) =>
    send({ type: 'ready', usageSources: true, antigravity: true, available: true, models, parallel: 3 });
  const requests = () => p.evaluate(() => testSources.requests);
  const sync = meter.locator('[data-sync-sources]');
  const google = meter.locator('.src-google');
  const neon = 'agy-gemini-4-neon',
    carbon = 'agy-gemini-4-carbon';
  const quota = {
    status: 'ok',
    at,
    limits: [{ name: 'Gemini', window: '5h', remaining: 27, resetAt: at + hour }],
  };
  await connect([models.sonnet]);
  await p.locator('[data-do="usage"]').first().click();
  await meter.locator('[data-src="external"]').click();
  assert.match(await google.innerText(), /연결 안 됨/);
  assert.ok(await sync.isDisabled());
  assert.deepEqual(await requests(), []);

  await connect([models.luna]);
  await sync.click();
  const first = (await requests()).at(-1).id;
  await send({ type: 'usagePartial', id: first, at, source: 'antigravity', data: quota });
  assert.doesNotMatch(await google.innerText(), /27%/);
  await send({ type: 'usageSources', id: first, at, antigravity: quota });
  assert.doesNotMatch(await google.innerText(), /27%/);
  await connect([neon]);
  await sync.click();
  const second = (await requests()).at(-1).id;
  await send({ type: 'usagePartial', id: second, at, source: 'antigravity', data: quota });
  assert.match(await google.innerText(), /27% 남음/);
  await connect([models.sonnet]);
  await send({ type: 'usageSources', id: second, at, antigravity: quota });
  assert.doesNotMatch(await google.innerText(), /27%/);
  await connect([neon, carbon]);
  await sync.click();
  await send({ type: 'usageSources', id: (await requests()).at(-1).id, at, antigravity: quota });
  assert.match(await google.innerText(), /27% 남음/);
  assert.equal(await meter.locator('.src-sheet').count(), 0);

  await meter.locator('[data-src="app"]').click();
  assert.equal(await meter.locator('[data-stat="calls"]').innerText(), '0');
  await meter.locator('[data-toggle="unused"]').check();
  assert.match(
    await meter
      .locator('.u-unused')
      .allInnerTexts()
      .then((a) => a.join(' ')),
    /Antigravity/
  );
  await meter.locator('[data-group="model"]').click();
  const names = await meter.locator('.u-unused b').allInnerTexts();
  for (const model of ['Gemini Neon', 'Gemini Carbon', 'Gemini Helium', 'Gemini Hydrogen'])
    assert.ok(names.includes(model), model);
  await meter.locator('[data-toggle="unused"]').uncheck();
  await meter.locator('[data-group="service"]').click();
  const record = (model, usage) =>
    p.evaluate((data) => UsagePanel.record({ ...data, room: current().id }), {
      id: model,
      turn: 'gemini',
      team: 'CEO',
      status: 'done',
      model,
      started: at,
      at,
      usage,
    });
  await record(neon, null);
  assert.equal(await meter.locator('[data-stat="total"]').innerText(), '—');
  assert.match(await meter.locator('.u-breakdown').innerText(), /비용 미산정\s+—/);
  assert.match(await meter.locator('.u-plot i').last().getAttribute('title'), /토큰 미보고/);
  await record(carbon, { input_tokens: 90, cached_input_tokens: 40, output_tokens: 16 });
  const provider = meter.locator('tbody tr:has([data-unfold="antigravity"])');
  assert.match(await provider.innerText(), /Antigravity/);
  assert.equal(await provider.locator('.u-col-total').getAttribute('title'), '106 · 1건만 반영');
  assert.equal(await provider.locator('.u-col-cost').innerText(), '—');
  assert.equal(await meter.locator('[data-stat="calls"]').innerText(), '2');
  assert.equal(await meter.locator('[data-stat="total"]').innerText(), '106');
  assert.deepEqual(await p.evaluate(() => UsagePanel.turnSummary('gemini')), {
    calls: 2,
    total: 106,
    raw: null,
    output: null,
    cached: null,
    reason: null,
    missing: 1,
  });
  await meter.locator('[data-group="events"]').click();
  const log = await meter.locator('.u-events tbody').innerText();
  assert.match(log, /Antigravity\s+Gemini Neon.*미보고/);
  assert.match(log, /Antigravity\s+Gemini Carbon/);
  assert.equal((await requests()).length, 3);
  assert.ok((await requests()).every((r) => r.op === 'usageSources'));
});
