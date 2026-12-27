'use strict';

// Real UI and routing in an isolated offline Edge profile. All completions are simulated.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');

const pendingKey = 'plum.office.usage.pending.v1';
async function readJournal() {
  const result = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const db = await result(indexedDB.open('plum.office.usage'));
  try {
    return await result(db.transaction('calls').objectStore('calls').getAll());
  } finally {
    db.close();
  }
}

function offlineHost({ allowed, mode = 'auto' }) {
  if (window !== window.top) return;
  const events = new EventTarget();
  const send = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  const starts = [],
    unexpected = [];
  window.testUsage = { starts, unexpected, send };
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', mode);
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(message) {
      if (JSON.stringify(message) === '{"op":"locale","lang":"ko"}') return;
      if (message.op === 'ping') {
        queueMicrotask(() =>
          send({
            type: 'ready',
            available: true,
            models: allowed,
            parallel: 3,
            efforts: ['low', 'medium', 'high'],
          })
        );
      } else if (message.op === 'start') {
        starts.push({ id: message.id, team: message.team, model: message.model });
        queueMicrotask(() => send({ type: 'started', id: message.id }));
      } else unexpected.push(message.op);
    },
  };
}

test('Usage across teams, rooms and rolling periods is conserved and never resubmitted', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const context = await browser.newContext({
    offline: true,
    locale: 'ko-KR',
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  const faults = [];
  await context.route(/^https?:/i, (req) => {
    faults.push('Unexpected outbound connection');
    return req.abort();
  });
  await context.addInitScript(offlineHost, { allowed: Object.values(models) });
  const p = await context.newPage();
  p.on('pageerror', (e) => faults.push(e.message));
  p.setDefaultTimeout(5500);
  const now = Date.UTC(2026, 11, 26, 4, 30);
  const hoursAgo = (n) => p.clock.setFixedTime(new Date(now - n * 3600000));
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]')
      .first()
      .click();
  const ask = (text) => p.fill('#ask', text);
  const ready = () => p.waitForFunction(() => ui.live.includes('luna'));
  const calls = () => p.evaluate(() => window.testUsage.starts);
  const finish = (id, text, usage) =>
    p.evaluate((data) => window.testUsage.send(data), { type: 'done', id, text, usage });
  const tokens = (input, cached, output, reasoning = 0) => ({
    input_tokens: input,
    cached_input_tokens: cached,
    output_tokens: output,
    reasoning_output_tokens: reasoning,
  });
  const meter = p.locator('dialog#meter');
  const filter = (name, value) => meter.locator('[data-' + name + '="' + value + '"]').click();
  const open = async (scope) => {
    await click('usage');
    await meter.waitFor();
    await filter('scope', scope);
    await filter('period', 'all');
  };
  const close = async () => {
    await meter.locator('[data-usage-close]').click();
    await meter.waitFor({ state: 'hidden' });
  };
  const verify = async (expected) => {
    const actual = await meter
      .locator('[data-stat]')
      .evaluateAll((nodes) => Object.fromEntries(nodes.map((el) => [el.dataset.stat, el.dataset.value])));
    for (const [key, value] of Object.entries(expected)) {
      assert.ok(actual[key] != null && actual[key] !== '', 'Missing usage field ' + key);
      assert.ok(
        Math.abs(Number(actual[key]) - value) < 1e-8,
        key + ': expected ' + value + ', got ' + actual[key] + ' in ' + JSON.stringify(actual)
      );
    }
  };
  const quick = async (question, answer, usage) => {
    const before = (await calls()).length;
    await ask(question);
    await click('instant');
    const list = await calls();
    assert.equal(list.length, before + 1);
    assert.equal(list.at(-1).model, models.luna);
    await finish(list.at(-1).id, answer, usage);
    assert.equal(await p.locator('#feed article.reading').last().innerText(), answer);
  };

  await hoursAgo(192);
  await p.goto(entry);
  await ready();
  await click('new');
  await ask('반가워를 영어로 번역해 줘.');
  await click('manual');
  await p.fill('#pasted', 'Nice to meet you.');
  await click('accept');
  await open('all');
  await verify({ calls: 0 });
  await close();
  assert.deepEqual(await calls(), []);

  // A large prompt alone gives no evidence of a provider price.
  await quick('1마일은 몇 km야?', '1.609344 km', tokens(300000, 200000, 2000));
  await hoursAgo(30);
  await click('new');
  await ask('궤도 전시 웹사이트를 만들어 줘');
  await click('review');
  await click('run');
  const [, design, marketing] = await calls();
  assert.deepEqual([design.model, marketing.model], [models.astra, models.sol]);
  await open('room');
  await verify({ calls: 2 });
  // Reverse completion order, duplicate reply and unknown id must not change any total.
  await finish(marketing.id, '전시 위치와 일정을 안내합니다.', tokens(60000, 20000, 1800, 300));
  await finish(marketing.id, '중복 메시지', tokens(777, 333, 666));
  await finish('unknown-id', '알 수 없는 요청', tokens(4444, 2222, 222));
  await verify({ calls: 2, total: 61800 });
  assert.equal(await meter.locator('[data-stat=cost]').getAttribute('data-value'), '');
  await finish(design.id, '제목 아래에 작품을 배치합니다.', {
    ...tokens(100000, 90000, 200, 100),
    cost_usd: 0.14,
  });
  await p.waitForFunction(() => window.testUsage.starts.length === 4);
  await verify({ calls: 3, total: 162000 });
  const product = (await calls()).at(-1);
  assert.equal(product.model, models.sol);
  await finish(
    product.id,
    '<!doctype html><html><body><h1>궤도</h1></body></html>',
    tokens(50000, 0, 10000, 750)
  );
  await p.frameLocator('#right iframe').locator('h1').waitFor();
  // Only the design step reports a cost. Do not assign prices to the others.
  await verify({ calls: 3, input: 100000, cached: 110000, output: 12000, total: 222000, cost: 0.14 });
  await filter('scope', 'all');
  await verify({ calls: 4, total: 524000, cost: 0.14 });
  await close();

  await hoursAgo(6);
  await quick('태양계에서 가장 큰 행성은 뭐야?', '목성', tokens(10000, 5000, 900));
  await open('room');
  await verify({ calls: 2, total: 312900 });
  await close();
  await hoursAgo(0);
  await ask('관람 안내 문구를 다듬어 줘');
  await p.locator('#destination [data-do="route"]').click();
  await click('checkRoute');
  await p.getByRole('button', { name: '분류 요청 1회' }).click();
  const manager = (await calls()).at(-1);
  assert.match(manager.team, /총괄/);
  await finish(
    manager.id,
    JSON.stringify({
      room: 0,
      category: '콘텐츠',
      title: '관람 안내',
      context: false,
      reason: '새 요청입니다.',
      roles: ['소개 글'],
    }),
    tokens(10000, 0, 2000, 25)
  );
  await p.locator('#dialog').waitFor({ state: 'hidden' });
  assert.equal((await calls()).length, 6);
  await open('room');
  await verify({ calls: 3, total: 324900 });
  await filter('scope', 'all');
  const all = {
    calls: 6,
    rooms: 2,
    input: 215000,
    cached: 315000,
    output: 16900,
    total: 546900,
    hit: 315000 / 530000,
    cost: 0.14,
  };
  await verify(all);
  await filter('period', '5');
  await verify({ calls: 1, total: 12000 });
  await filter('period', '24');
  await verify({ calls: 2, total: 22900 });
  await filter('period', '168');
  await verify({ calls: 5, total: 244900 });
  await filter('period', 'all');
  await verify(all);
  const groups = meter.locator('tbody [data-unfold]');
  const children = meter.locator('tbody tr.u-child');
  assert.equal(await groups.count(), 1);
  assert.match(await groups.first().innerText(), /Codex/);
  await filter('group', 'team');
  assert.equal(await groups.count(), 5);
  await filter('group', 'model');
  assert.equal(await groups.count(), 3);
  assert.equal(await children.count(), 5);
  assert.match(await groups.first().innerText(), /Luna/);
  await groups.first().click();
  assert.equal(await children.count(), 3);
  await filter('toggle', 'expanded');
  assert.equal(await children.count(), 0);
  await filter('toggle', 'unused');
  assert.match(await meter.locator('tbody tr.u-unused').filter({ hasText: 'Terra' }).innerText(), /Terra/);
  await filter('toggle', 'unused');
  await filter('toggle', 'exact');
  assert.equal(await meter.locator('[data-stat=total]').innerText(), '546,900');
  await filter('sort', 'total');
  assert.match(await groups.first().innerText(), /Astra/);
  await filter('group', 'room');
  assert.equal(await groups.count(), 2);
  await filter('group', 'events');
  assert.equal(await meter.locator('.u-events tbody tr').count(), 6);
  assert.match(await meter.locator('.u-events tbody tr').first().innerText(), /총괄 검토/);
  await meter.locator('[data-price]').click();
  assert.match(await meter.locator('.u-info').innerText(), /과거와 새 호출/);
  await meter.locator('[data-price]').click();
  await verify(all);
  await close();
  assert.equal(await p.inputValue('#ask'), '관람 안내 문구를 다듬어 줘');
  assert.deepEqual(await p.evaluate(() => window.testUsage.unexpected), []);
  await p.reload();
  await ready();
  assert.equal(await p.evaluate(() => Date.now()), now);
  await open('all');
  await verify(all);
  assert.deepEqual(await calls(), [], 'Viewing usage must never trigger a model call.');
  const saved = await p.evaluate(readJournal);
  assert.equal(saved.length, 6);
  assert.doesNotMatch(JSON.stringify(saved), /궤도|목성|관람 안내|1마일|1\.609344 km|"text"|"prompt"/);
  await close();

  // One historical request keeps all department calls but no other rooms or turns.
  const project = saved.find((x) => x.id === design.id);
  const summary = (id) => p.evaluate((id) => UsagePanel.turnSummary(id), id);
  const turn = (id) => p.evaluate((id) => UsagePanel.openTurn(id), id);
  assert.equal(await summary(''), null);
  assert.equal(await summary('no-such-turn'), null);
  assert.deepEqual(await summary(project.turn), {
    calls: 3,
    total: 222000,
    raw: 210000,
    output: 12000,
    cached: 110000,
    reason: 1150,
    missing: 0,
  });
  await turn(project.turn);
  await verify({ calls: 3, rooms: 1, total: 222000, output: 12000, cached: 110000 });
  assert.equal(await meter.locator('[data-group=model]').getAttribute('aria-pressed'), 'true');
  assert.equal(await groups.count(), 2);
  assert.equal(await meter.getByText('GPT-6 Luna', { exact: true }).count(), 0);
  await filter('group', 'events');
  assert.equal(await meter.locator('.u-events tbody tr').count(), 3);
  await filter('scope', 'all');
  await verify(all);
  await filter('scope', 'room');
  await verify({ calls: 3, total: 324900 });
  await filter('scope', 'turn');
  await verify({ calls: 3, total: 222000 });
  await filter('period', '24');
  await verify({ calls: 0 });
  await close();

  await click('new');
  await quick('물의 화학식은 뭐야?', 'H₂O', undefined);
  await open('all');
  assert.equal(await meter.locator('[data-scope=turn]').count(), 0);
  await verify({ ...all, calls: 7 });
  await p.setViewportSize({ width: 390, height: 800 });
  await p.evaluate(() => document.fonts.ready);
  const bounds = await meter.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      right: r.right,
      bottom: r.bottom,
      top: r.top,
      overflow: el.scrollWidth - el.clientWidth,
    };
  });
  // A table may scroll inside its own container, but the dialog must stay on screen.
  assert.ok(
    bounds.left >= -1 &&
      bounds.right <= 391 &&
      bounds.top >= -1 &&
      bounds.bottom <= 801 &&
      bounds.overflow <= 1,
    JSON.stringify(bounds)
  );
  await filter('period', '24');
  await verify({ total: 22900 });
  await close();
  // Live updates preserve an honest subtotal when a metric wasn't reported.
  const record = (id, status, usage) =>
    p.evaluate((event) => UsagePanel.record(event), {
      id,
      turn: 'live-turn',
      room: project.room,
      started: now,
      at: now,
      status,
      team: 'CEO',
      model: models.sol,
      effort: 'low',
      usage,
    });
  await record('first', 'running');
  assert.deepEqual(await summary('live-turn'), {
    calls: 1,
    total: null,
    raw: null,
    output: null,
    cached: null,
    reason: null,
    missing: 1,
  });
  await p.evaluate(
    (allowed) =>
      testUsage.send({
        type: 'ready',
        usageSources: true,
        available: true,
        models: allowed,
        parallel: 3,
        efforts: ['low', 'medium', 'high'],
      }),
    Object.values(models)
  );
  await turn('live-turn');
  await record('first', 'done', tokens(750, 500, 100, 30));
  await record('second', 'running');
  await verify({ calls: 2, total: 850 });
  assert.deepEqual(await summary('live-turn'), {
    calls: 2,
    total: 850,
    raw: null,
    output: null,
    cached: null,
    reason: null,
    missing: 1,
  });
  await record('second', 'done', { input_tokens: 150, output_tokens: 0 });
  await verify({ calls: 2, total: 1000 });
  assert.deepEqual(await summary('live-turn'), {
    calls: 2,
    total: 1000,
    raw: 900,
    output: 100,
    cached: null,
    reason: null,
    missing: 0,
  });
  await p.evaluate(() => UsagePanel.moveTurn('live-turn', current().id));
  assert.equal(
    await meter.locator('.u-room').innerText(),
    await p.evaluate(() => current().title + ' · 이 요청')
  );
  await verify({ calls: 2, total: 1000 });
  // The host reports cache tokens as subsets of total input for both services.
  await p.evaluate((event) => UsagePanel.record(event), {
    id: 'claude-call',
    turn: 'live-turn',
    room: await p.evaluate(() => current().id),
    started: now,
    at: now,
    status: 'done',
    team: '디자인팀',
    model: 'claude-sonnet',
    effort: 'high',
    usage: {
      input_tokens: 840,
      cached_input_tokens: 700,
      cache_creation_input_tokens: 90,
      output_tokens: 40,
    },
  });
  await verify({ calls: 3, total: 1880, output: 140 });
  await filter('group', 'service');
  assert.equal(await groups.count(), 2);
  const providerRow = (name) =>
    meter.locator('tbody tr').filter({ has: p.locator('[data-unfold="' + name + '"]') });
  assert.equal(await providerRow('claude').locator('.u-col-total').innerText(), '880');
  assert.equal(await providerRow('claude').locator('.u-col-cost').innerText(), '—');
  assert.equal(await providerRow('claude').locator('.u-col-input').innerText(), '50');
  assert.equal(await providerRow('claude').locator('.u-col-write').innerText(), '90');
  assert.equal(await providerRow('codex').locator('.u-col-total').getAttribute('title'), '1,000');
  if ((await meter.locator('[data-unfold=claude]').getAttribute('aria-expanded')) === 'false') {
    await meter.locator('[data-unfold=claude]').click();
  }
  assert.match(await children.allInnerTexts().then((arr) => arr.join(' ')), /Claude Sonnet/);
  await filter('group', 'events');
  assert.match(await meter.locator('.u-events tbody').innerText(), /Claude Code[\s\S]*Claude Sonnet/);
  await filter('group', 'service');
  for (const width of [390, 800, 960, 1120, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    const overflow = await meter.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(overflow <= 1, 'usage overflow ' + overflow + ' px at width ' + width);
  }
  await close();
  assert.equal((await calls()).length, 1);
  assert.deepEqual(await p.evaluate(() => window.testUsage.unexpected), []);
  assert.deepEqual(faults, []);
});

test('Reload immediately after a parallel failure keeps all CEO and department calls', async (t) => {
  const browser = await launch(),
    faults = [];
  t.after(async () => {
    await browser.close();
    assert.deepEqual(faults, []);
  });
  const context = await browser.newContext();
  const p = await context.newPage();
  p.on('pageerror', (e) => faults.push(e.message));
  await context.route(/^https?:/i, (route) => {
    faults.push('Unexpected network request');
    return route.abort();
  });
  await p.addInitScript(offlineHost, { allowed: Object.values(models), mode: 'ceo' });
  p.setDefaultTimeout(5500);
  await p.goto(entry);
  await p.waitForFunction(() => ui.live.includes('luna'));
  await p.fill('#ask', '도서관 웹사이트를 만들어 줘.');
  await p.press('#ask', 'Enter');
  await p.waitForFunction(() => testUsage.starts.length === 1);

  const plan = {
    title: '도서관',
    room: 0,
    category: '웹',
    context: false,
    review: false,
    goal: '도서관 안내 웹사이트',
    reason: '설계와 소개 문구를 받아 구현해요.',
    steps: [
      {
        skill: '화면 설계',
        model: 'sol',
        effort: 'medium',
        why: '설계',
        brief: '좌석을 배치하세요.',
        needs: [],
      },
      {
        skill: '첫 화면 카피',
        model: 'luna',
        effort: 'low',
        why: '문구',
        brief: '소개 문구를 쓰세요.',
        needs: [],
      },
      {
        skill: '웹 구현',
        model: 'terra',
        effort: 'high',
        why: '구현',
        brief: 'HTML을 완성하세요.',
        needs: [0, 1],
      },
    ],
  };
  // Keep a second connection busy while the renderer closes. A real device
  // can also queue transactions behind other reads or a slow disk.
  const lock = await context.newPage();
  await lock.goto(entry);
  await lock.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('plum.office.usage');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('calls', 'readonly');
          tx.oncomplete = () => db.close();
          const store = tx.objectStore('calls');
          const deadline = performance.now() + 5000;
          function hold() {
            if (!window.releaseUsageLock && performance.now() < deadline) store.get('hold').onsuccess = hold;
          }
          hold();
          resolve();
        };
      })
  );
  // Simulate fast replies in a single task. Reload immediately on idle, before
  // the renderer can process a queue of IndexedDB success events.
  const navigation = p.waitForEvent('load');
  await p.evaluate(async (plan) => {
    const tickUntil = async (predicate) => {
      for (let i = 0; i < 100; i++) {
        if (predicate()) return;
        await Promise.resolve();
      }
      throw Error('Expected pipeline state not reached');
    };
    const { starts, send } = testUsage;
    const done = (i, text, n) =>
      send({
        type: 'done',
        id: starts[i].id,
        text,
        usage: { input_tokens: n, cached_input_tokens: 2, output_tokens: 5 },
      });
    done(0, JSON.stringify(plan), 100);
    await tickUntil(() => starts.length === 3);
    done(1, '좌석표', 200);
    send({ type: 'error', id: starts[2].id, message: 'Offline department failure' });
    await tickUntil(() => !ui.busy);
    if (starts.length !== 3 || testUsage.unexpected.length) throw Error('Unexpected call');
    location.reload();
  }, plan);
  await navigation;
  const staged = await p.evaluate((key) => sessionStorage.getItem(key), pendingKey);
  assert.equal(JSON.parse(staged).length, 3);
  assert.doesNotMatch(staged, /도서관|좌석표|Offline department failure|"text"|"prompt"/);
  await lock.evaluate(() => {
    window.releaseUsageLock = true;
  });
  await lock.close();
  await p.waitForFunction(() => ui.live.includes('luna'));
  await p.waitForFunction((key) => sessionStorage.getItem(key) === null, pendingKey);
  const saved = await p.evaluate(readJournal);
  assert.deepEqual(saved.map((r) => [r.team, r.status, r.total]).sort(), [
    ['ceo', 'done', 105],
    ['design', 'done', 205],
    ['marketing', 'error', null],
  ]);
  assert.equal(new Set(saved.map((r) => r.turn)).size, 1);
  assert.equal(new Set(saved.map((r) => r.room)).size, 1);
  await p.waitForFunction((id) => UsagePanel.turnSummary(id)?.calls === 3, saved[0].turn);
  assert.deepEqual(await p.evaluate((id) => UsagePanel.turnSummary(id), saved[0].turn), {
    calls: 3,
    total: 310,
    raw: null,
    output: null,
    cached: null,
    reason: null,
    missing: 1,
  });
  assert.deepEqual(await p.evaluate(() => [testUsage.starts, testUsage.unexpected]), [[], []]);
});

test('An unavailable ledger can recover a moved turn without replaying it', async (t) => {
  const browser = await launch(),
    faults = [];
  t.after(async () => {
    await browser.close();
    assert.deepEqual(faults, []);
  });
  const p = await browser.newPage();
  p.on('pageerror', (e) => faults.push(e.message));
  p.setDefaultTimeout(5000);
  await p.addInitScript(offlineHost, { allowed: Object.values(models) });
  await p.addInitScript((key) => {
    if (window !== window.top || sessionStorage.getItem(key)) return;
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('Storage denied');
      },
    });
  }, pendingKey);
  await p.goto(entry);
  await p.waitForFunction(() => ui.live.includes('luna'));
  await p.evaluate(() => {
    const base = {
      turn: 'handoff',
      team: 'CEO',
      room: 'draft',
      started: 1,
      at: 2,
      model: 'gpt-6-luna',
      effort: 'low',
    };
    UsagePanel.record({ ...base, id: 'route', status: 'running' });
    UsagePanel.record({
      ...base,
      id: 'route',
      status: 'done',
      usage: { input_tokens: 200, output_tokens: 10, cost_usd: 0 },
    });
    UsagePanel.record({ ...base, id: 'work', status: 'running' });
    UsagePanel.moveTurn(base.turn, 'destination');
  });
  assert.match(await p.innerText('#totalUsage'), /저장 확인/);
  await p.reload();
  await p.waitForFunction((key) => sessionStorage.getItem(key) === null, pendingKey);
  const rows = await p.evaluate(readJournal);
  assert.deepEqual(
    rows.map((r) => [r.id, r.room, r.status, r.total, r.reported]),
    [
      ['route', 'destination', 'done', 210, 0],
      ['work', 'destination', 'interrupted', null, null],
    ]
  );
  assert.deepEqual(await p.evaluate(() => [testUsage.starts, testUsage.unexpected]), [[], []]);
});
