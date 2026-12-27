'use strict';
// Exercise the English panels offline. All provider replies and metering rows
// below are synthetic and are discarded with the ephemeral browser context.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');
async function pageFor(t, init) {
  const browser = await launch('en');
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1360, height: 875 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Unexpected outbound request');
  });
  t.after(() => assert.deepEqual(errors, []));
  if (init) await p.addInitScript(init);
  await p.goto(entry);
  assert.equal(await p.locator('html').getAttribute('lang'), 'en');
  return p;
}
async function checkPanels(p, selector) {
  const actual = await p.locator(selector).evaluateAll((nodes) => {
    const visible = nodes.filter((el) => el.offsetWidth);
    return {
      clipped: visible.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.id || el.className),
      text: visible
        .map((el) =>
          [
            el.innerText,
            ...Array.from(el.querySelectorAll('[aria-label],[title]'), (n) =>
              [n.title, n.getAttribute('aria-label')].join(' ')
            ),
          ].join(' ')
        )
        .join(' '),
    };
  });
  assert.deepEqual(actual.clipped, []);
  assert.doesNotMatch(actual.text, /[가-힣]/);
}

function usageHost() {
  if (window !== window.top) return;
  const events = new EventTarget();
  window.mockUsageHost = {
    requests: [],
    send(data) {
      events.dispatchEvent(new MessageEvent('message', { data }));
    },
  };
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(req) {
      if (req.op === 'locale') return;
      if (req.op === 'ping')
        return queueMicrotask(() =>
          mockUsageHost.send({
            type: 'ready',
            available: true,
            usageSources: true,
            models: ['gpt-6-luna', 'agy-gemini-4-neon'],
            parallel: 3,
            efforts: ['low', 'medium', 'high'],
          })
        );
      mockUsageHost.requests.push(req);
    },
  };
}
function mockQuotas() {
  const at = Date.now(),
    hour = 3600000;
  const id = mockUsageHost.requests.at(-1).id;
  const codex = {
    status: 'ok',
    rows: [
      {
        at: at - hour,
        model: 'gpt-6-luna',
        calls: 3,
        raw: 23000,
        cached: 6000,
        output: 2000,
        input: 17000,
        reason: 500,
        write: null,
        total: 25000,
      },
      {
        at: at - hour * 9,
        model: 'gpt-6.1-terra',
        calls: 6,
        raw: 43000,
        cached: 7000,
        output: 4000,
        input: 36000,
        reason: 500,
        write: null,
        total: 47000,
      },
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
  const group = 'Gemini Long Group Name';
  const antigravity = {
    status: 'ok',
    at,
    limits: [
      { name: group, window: 'weekly', remaining: 25, resetAt: at + hour },
      { name: group, window: '5h', remaining: null, count: 17 },
      { name: 'Gemini Carbon', window: 'weekly', remaining: 93, disabled: true },
    ],
  };
  mockUsageHost.send({ type: 'usageSources', id, at, chatgpt, codex, antigravity });
}
function seedCalls() {
  const at = Date.now() - 5000;
  const calls = [
    {
      team: '디자인팀',
      model: 'gpt-6.1-sol',
      usage: { input_tokens: 60000, cached_input_tokens: 50000, output_tokens: 25000, model: 'gpt-6-luna' },
    },
    {
      team: 'Design',
      model: 'gpt-6-astra',
      usage: { input_tokens: 23000, cached_input_tokens: 4595, output_tokens: 250, model: 'gpt-6.1-orion' },
    },
    { team: 'office', model: 'agy-gemini-4-neon', usage: null },
    {
      team: '총괄 · 주제 분류',
      model: 'gpt-6.1-terra',
      usage: { input_tokens: 25000, cached_input_tokens: 500, output_tokens: 650, model: 'x' },
    },
    {
      team: 'Quick answer',
      model: 'gpt-6-luna',
      usage: { input_tokens: 4500, cached_input_tokens: 1500, output_tokens: 450 },
    },
    {
      team: '빠른 답변',
      model: 'claude-sonnet',
      usage: { input_tokens: 33000, output_tokens: 670, model: 'claude-sonnet-4-6', cost_usd: 0.011 },
    },
  ];
  calls.forEach((row, i) =>
    UsagePanel.record({
      ...row,
      at: at + i,
      started: at - 5030,
      room: current().id,
      id: 'c' + i,
      turn: 'run',
      effort: 'low',
      status: 'done',
    })
  );
  UsagePanel.show();
}

test('English usage keeps model IDs, partial costs and account quotas distinct at desktop and narrow sizes', async (t) => {
  const p = await pageFor(t, usageHost);
  await p.waitForFunction(() => ui.live.includes('luna'));
  await p.evaluate(seedCalls);
  const meter = p.locator('#meter');
  await meter.locator('.u-sheet').waitFor();
  const count = () => meter.locator('[data-stat=total]').getAttribute('data-value');
  assert.equal(await count(), '172520');
  assert.match(await meter.locator('.u-cost').innerText(), /Partial/);
  await meter.locator('[data-group=team]').click();
  assert.match(await meter.locator('[data-unfold=design]').innerText(), /Design\s+2 calls/);
  assert.match(await meter.locator('[data-unfold=quick]').innerText(), /Quick answer\s+2 calls/);
  await meter.locator('[data-group=events]').click();
  const ids = await meter.locator('.u-model-id').allTextContents();
  assert.ok(ids.some((txt) => /Reported ID.*gpt-6-luna.*Requested ID.*gpt-6.1-sol/.test(txt)));
  assert.ok(ids.some((txt) => /Model mismatch.*Requested ID.*gpt-6.1-terra/.test(txt)));
  assert.match(await meter.locator('.u-events').innerText(), /Unreported/);
  await meter.locator('[data-price]').click();
  assert.match(await meter.locator('.u-info').innerText(), /past and future estimates/);
  for (const width of [1360, 680, 390, 320]) {
    await p.setViewportSize({ width, height: 790 });
    await checkPanels(p, '#meter,.u-head,.u-body,.u-info,.u-tools');
  }
  assert.deepEqual(await p.evaluate(() => mockUsageHost.requests), []);
  await meter.locator('[data-src=external]').click();
  assert.deepEqual(await p.evaluate(() => mockUsageHost.requests.map((req) => req.op)), ['usageSources']);
  await p.evaluate(mockQuotas);
  assert.match(await meter.innerText(), /62.5% remaining/);
  assert.match(await meter.innerText(), /17 calls left/);
  assert.match(await meter.innerText(), /Device total/);
  await meter.locator('[data-daily]').click();
  for (const width of [320, 390, 680, 955, 1360]) {
    await p.setViewportSize({ width, height: 830 });
    await checkPanels(
      p,
      '#meter,.src-grid,.src-history,.src-ags,.src-gauge,.src-title,.src-local,.src-limits'
    );
  }
  await meter.locator('[data-src=app]').click();
  assert.equal(await count(), '172520');
  assert.deepEqual(await p.evaluate(() => mockUsageHost.requests.map((req) => req.op)), ['usageSources']);
});

function setupWorkflow(all = false) {
  const teams = all ? Planner.teams.map((t) => t.id) : ['design', 'research', 'marketing', 'office'];
  const steps = WorkflowCore.normalize(
    teams.map((id, i) => ({
      team: id,
      skill: team(id).skills.find((s) => s.name !== '웹 구현').name,
      model: 'terra',
      effort: 'medium',
      needs: i === teams.length - 1 ? Array.from({ length: i }, (_, j) => j) : [],
    }))
  );
  const request = {
    ask: 'Write release notes',
    mode: 'workflow',
    steps,
    flowId: 'custom',
    workflow: { name: 'Release notes', steps },
    answers: steps.map((s, i) => ({
      text: 'Output ' + i,
      status: i === steps.length - 1 ? 'waiting' : 'running',
    })),
    doc: '',
  };
  const room = current();
  room.title = 'Release notes';
  room.turns.push(request);
  turn = room.version = room.turns.length - 1;
  inProgress.set(room.id, request);
  ui.review = false;
  ui.pick = 0;
  ui.focus = '';
  render();
}
function mapBounds() {
  const all = (sel) =>
    [...document.querySelectorAll(sel)]
      .map((e) => ({
        id: e.closest('[data-bay]')?.dataset.bay || e.className,
        box: e.getBoundingClientRect(),
      }))
      .filter((r) => r.box.width);
  const map = all('.floor-inline .office-map')[0]?.box;
  if (!map) return {};
  const labels = all('.floor-inline .bay-name,.floor-inline .bay-task');
  const conflicts = [];
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i].box;
    if (a.left < map.left - 2 || a.right > map.right + 2) conflicts.push(labels[i].id + ' out');
    for (let j = i + 1; j < labels.length; j++) {
      if (labels[i].id === labels[j].id) continue;
      const b = labels[j].box;
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
        conflicts.push(labels[i].id + '-' + labels[j].id);
    }
  }
  return { size: Math.round(map.width), conflicts };
}

test('Saved workflows trace only actual dependencies and can inspect step zero, completion and dialog selection', async (t) => {
  const p = await pageFor(t);
  await p.evaluate(setupWorkflow, false);
  const floor = p.locator('.floor-inline');
  const paths = () =>
    floor.locator('.plan-path').evaluateAll((nodes) => nodes.map((n) => [n.dataset.from, n.dataset.to]));
  const selected = () => floor.locator('.track-step[aria-pressed=true]').getAttribute('data-step');
  assert.equal(
    await floor
      .locator('.bay-running')
      .filter({ has: p.locator('.bay-name') })
      .count(),
    3
  );
  assert.deepEqual(await paths(), []);
  assert.equal(await floor.locator('.floor-transfers').count(), 0);
  await p.evaluate(() => {
    const r = historyRow();
    r.answers.forEach((a, i) => (a.status = i === 3 ? 'running' : 'done'));
    ui.pick = 3;
    FloorView.update();
  });
  const incoming = [
    ['design', 'office'],
    ['research', 'office'],
    ['marketing', 'office'],
  ];
  assert.deepEqual(await paths(), incoming);
  assert.equal(await floor.locator('.plan-link').count(), 3);
  assert.match(
    await floor.locator('.floor-transfers').innerText(),
    /Design \+ Research \+ Marketing\s+Office/
  );
  await p.evaluate(() => {
    const r = historyRow();
    r.answers[3].status = 'done';
    r.doc = 'Release notes';
    inProgress.delete(current().id);
    FloorView.update();
  });
  assert.deepEqual(await paths(), incoming);
  assert.equal(await floor.locator('.plan-link').count(), 0);
  await floor.locator('[data-bay=design]').click();
  assert.equal(await selected(), '0');
  assert.deepEqual(await paths(), []);
  await floor.locator('[data-step="3"].track-step').click();
  assert.equal(await selected(), '3');
  await floor.locator('[data-do=building]').click();
  assert.equal(await p.locator('#building .plan-hit').count(), 3);
  await p.locator('#building [data-stage][data-step="1"]').click();
  assert.equal(await selected(), '1');
  assert.equal(await p.locator('#building').isVisible(), false);
  await checkPanels(p, '.floor-inline,.floor-heading,.floor-steps');
});

test('All English office labels stay separate across the desktop and portrait layouts', async (t) => {
  const p = await pageFor(t);
  await p.evaluate(setupWorkflow, true);
  for (const width of [1600, 1366, 1190, 1024, 950, 835, 820, 705, 522, 490, 390, 360, 320]) {
    await p.setViewportSize({ width, height: 830 });
    const bounds = await p.evaluate(mapBounds);
    assert.deepEqual(bounds.conflicts, [], 'Conflicting labels at ' + width + 'px');
    await checkPanels(p, '.floor-inline,.floor-heading,.floor-steps');
  }
});

test('Imported web results open as inert source and never appear as active rooms or metered calls', async (t) => {
  const p = await pageFor(t, usageHost);
  const html = '<!doctype html><html><body><p>Archived page</p></body></html>';
  await p.evaluate((doc) => {
    const room = current();
    room.archive = true;
    room.title = 'Read-only snapshot';
    room.turns = [
      {
        ask: 'Read the page',
        mode: 'archive',
        source: '',
        doc,
        steps: [{ team: 'product', skill: '웹 구현', model: 'sol', effort: 'medium', web: true }],
        answers: [{ status: 'done', text: doc }],
      },
    ];
    turn = room.version = 0;
    FloorView.open();
    UsagePanel.record({
      id: 'stale',
      room: room.id,
      at: Date.now(),
      started: Date.now(),
      status: 'done',
      turn: 'stale',
      team: 'Product',
      model: 'gpt-6-luna',
      usage: { input_tokens: 12, output_tokens: 8 },
    });
  }, html);
  assert.equal(await p.locator('#building [data-stage]').count(), 0);
  assert.equal(await p.locator('#building .bay-idle').count(), 12);
  await p.locator('#building [data-exit-floor]').click();
  await p.locator('#briefButton').click();
  const result = p.locator('#brief [data-brief="result:0"]');
  assert.match(await result.innerText(), /View source/);
  assert.equal(await p.locator('#brief .brief-meter').count(), 0);
  await result.click();
  assert.equal(await p.inputValue('#readText'), html);
  assert.equal(await p.locator('#readText').evaluate((el) => el.readOnly), true);
  assert.equal(await p.locator('#dialog iframe').count(), 0);
  await p.keyboard.press('Escape');
  await p.evaluate(() => UsagePanel.show());
  assert.equal(await p.innerText('#meter [data-stat=calls]'), '0');
  assert.equal(await p.locator('#meter [data-scope=room]').count(), 0);
  assert.deepEqual(await p.evaluate(() => mockUsageHost.requests), []);
});
