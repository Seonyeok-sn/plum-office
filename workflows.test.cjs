'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('./workflow-core.js');
const { entry, launch } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');
const steps = [
  { team: 'research', skill: '자료 분석', model: 'terra', effort: 'low', needs: [] },
  { team: 'expert', skill: '반론 검토', model: 'astra', effort: 'high', needs: [] },
  { team: 'marketing', skill: '뉴스레터', model: 'sol', effort: 'medium', needs: [0, 1] },
];

test('A saved CEO plan keeps its dependencies and discards content, review and repair prompts', () => {
  const original = {
    mode: 'ceo',
    ask: 'secret',
    source: 'secret',
    steps: [
      { team: 'ceo' },
      ...steps.map((s, i) => ({
        ...s,
        brief: 'secret',
        why: 'secret',
        needs: i === 2 ? [1, 2] : [0],
        author: i === 2,
      })),
      { team: 'ceo', brief: 'secret' },
      { ...steps[2], author: true, brief: 'secret' },
    ],
  };
  assert.deepEqual(core.fromTurn(original), steps);
  assert.equal(core.fromTurn({ ...original, mode: 'compare' }), null);
  const copy = core.normalize(steps);
  copy[2].needs.pop();
  assert.deepEqual(steps[2].needs, [0, 1]);
  for (const bad of [
    [],
    [...steps, ...steps, ...steps, ...steps],
    [{ ...steps[0], skill: '웹 구현' }],
    [{ ...steps[0], model: '__proto__' }],
    [{ ...steps[0], effort: 'auto' }],
    [{ ...steps[0], needs: [0] }],
    [...steps.slice(0, 2), { ...steps[2], needs: [1] }],
    [...steps.slice(0, 2), { ...steps[2], needs: [0, 1, 1] }],
  ]) {
    assert.throws(() => core.normalize(bad));
  }
});

function mock(routes) {
  if (window !== window.top) return;
  window.calls = [];
  const bus = new EventTarget();
  const emit = (data) => queueMicrotask(() => bus.dispatchEvent(new MessageEvent('message', { data })));
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: bus.addEventListener.bind(bus),
    postMessage(m) {
      if (m.op === 'ping') emit({ type: 'ready', available: true, parallel: 3, models: routes });
      if (m.op === 'start') calls.push(m);
    },
  };
  window.answer = (i, text) =>
    emit({
      id: calls[i].id,
      type: 'done',
      text,
      usage: { input_tokens: 100, cached_input_tokens: 5, output_tokens: 20 },
    });
}

async function setup(t, native = true) {
  const browser = await launch('en');
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 880 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  if (native) await page.addInitScript(mock, Object.values(models));
  await page.goto(entry);
  return {
    page,
    click: (k) =>
      page
        .locator('[data-do="' + k + '"]:visible')
        .first()
        .click(),
  };
}
test('Build a workflow, run a parallel handoff without a CEO call, use it again without earlier data', async (t) => {
  const { page: p, click } = await setup(t);
  await click('flows');
  await click('flowNew');
  await p.fill('#wfName', 'Weekly notes');
  await click('wfAdd');
  await click('wfAdd');
  const sel = (i, f) => p.locator('[data-wf-i="' + i + '"][data-wf-field="' + f + '"]');
  for (const [i, s] of steps.entries()) {
    await sel(i, 'team').selectOption(s.team);
    await sel(i, 'skill').selectOption(s.skill);
    await sel(i, 'model').selectOption(s.model);
    await sel(i, 'effort').selectOption(s.effort);
  }
  await p.uncheck('[data-wf-i="1"][data-parent="0"]');
  await click('wfSave');
  assert.match(await p.innerText('#wfError'), /does not feed/);
  await p.check('[data-wf-i="2"][data-parent="0"]');
  await click('wfSave');
  await p.click('.wf-use');
  await p.fill('#ask', 'Plan a winter campaign. Marker A-51.');
  await p.press('#ask', 'Enter');
  assert.deepEqual(await p.evaluate(() => calls), []);
  await click('run');
  await p.waitForFunction(() => calls.length === 2);
  const log = () => p.evaluate(() => calls);
  assert.deepEqual(
    (await log()).map((x) => [x.model, x.effort]),
    steps.slice(0, 2).map((s) => [models[s.model], s.effort])
  );
  await p.evaluate(() => answer(1, 'Second result B-87.'));
  assert.equal((await log()).length, 2);
  await p.evaluate(() => answer(0, 'First result C-72.'));
  await p.waitForFunction(() => calls.length === 3);
  const last = (await log())[2];
  assert.match(last.prompt, /C-72/);
  assert.match(last.prompt, /B-87/);
  assert.equal(last.model, models.sol);
  await p.evaluate(() => answer(2, 'Final D-82'));
  await p.waitForFunction(() => !ui.busy && historyRow()?.doc === 'Final D-82');
  await click('more');
  await click('flowCapture');
  await p.fill('#wfName', 'Next report');
  await click('wfSave');
  assert.doesNotMatch(await p.evaluate(() => JSON.stringify(db.workflows)), /A-51|B-87|C-72|D-82/);
  await p.reload();
  assert.equal((await log()).length, 0);
  await click('flowUseCopy');
  assert.equal(await p.inputValue('#ask'), '');
  await p.fill('#ask', 'A completely new brief.');
  await click('run');
  await p.waitForFunction(() => calls.length === 2);
  assert.doesNotMatch(JSON.stringify(await log()), /A-51|B-87|C-72|D-82/);
  await p.evaluate(() => {
    answer(0, 'A');
    answer(1, 'B');
  });
  await p.waitForFunction(() => calls.length === 3);
  await p.evaluate(() => answer(2, 'Updated result'));
  await p.waitForFunction(() => !ui.busy);
  assert.equal(await p.evaluate(() => db.items.filter((t) => t.turns.length).length), 2);
  await click('flows');
  await p.locator('[data-do^="flowDelete:"]').first().click();
  await p.locator('[data-do^="flowDeleteOK:"]').click();
  assert.equal(await p.locator('.wf-use').count(), 1);
});

test('Manual workflow survives reload and hands off only declared parents', async (t) => {
  const { page: p, click } = await setup(t, false);
  await p.evaluate((steps) => {
    db.workflows = [{ id: 'safe', name: 'No provider', steps }];
    flush();
  }, steps);
  await click('flows');
  await click('flowUse:safe');
  await p.fill('#ask', 'Draft a short note.');
  await p.reload();
  await click('manual');
  await p.fill('#pasted', 'Research R1');
  await click('accept');
  assert.doesNotMatch(await p.inputValue('.manual textarea[readonly]'), /Research R1/);
  await p.fill('#pasted', 'Review R2');
  await p.reload();
  assert.equal(await p.inputValue('#pasted'), 'Review R2');
  await click('accept');
  assert.match(await p.inputValue('.manual textarea[readonly]'), /Research R1.*Review R2/s);
  await p.fill('#pasted', 'Closing lines');
  await click('accept');
  assert.equal(await p.evaluate(() => historyRow().doc), 'Closing lines');
});

test('Editing a workflow repairs only its active draft and keeps the new request and reference', async (t) => {
  const { page: p, click } = await setup(t);
  await p.evaluate(() => {
    ui.live = ['sol'];
    db.workflows = [
      {
        name: 'Routine',
        id: 'maker',
        steps: [{ team: 'office', skill: '문서 작성', effort: 'low', model: 'haiku', needs: [] }],
      },
    ];
    renderSide();
  });
  await click('flows');
  await click('flowUse:maker');
  await p.fill('#ask', 'A fresh brief.');
  await click('attach');
  await p.fill('#reference', 'One new reference');
  await click('saveRef');
  assert.equal(await p.locator('[data-do=run]').count(), 0);
  await p.click('#right [data-do="flowEdit:maker"]');
  await p.selectOption('[data-wf-field=model]', 'sol');
  await click('wfSave');
  assert.equal(await p.inputValue('#ask'), 'A fresh brief.');
  assert.equal(await p.evaluate(() => draft().source), 'One new reference');
  assert.equal(await p.evaluate(() => availableSteps().steps[0].model), 'sol');
  await click('run');
  await p.waitForFunction(() => calls.length === 1);
  assert.match(await p.evaluate(() => calls[0].prompt), /One new reference/);
  await p.evaluate(() => answer(0, 'Done.'));
  await p.waitForFunction(() => !ui.busy);
  await click('flows');
  await click('flowEdit:maker');
  await p.selectOption('[data-wf-field=model]', 'luna');
  await click('wfSave');
  assert.equal(await p.evaluate(() => historyRow().workflow.steps[0].model), 'sol');
});

test('Retry a failed branch only after approval. Do not repeat successful calls or lose original parents.', async (t) => {
  const { page: p, click } = await setup(t);
  await p.evaluate((steps) => {
    db.workflows = [{ id: 'retry', name: 'Write a report', steps }];
    flush();
  }, steps);
  await click('flows');
  await click('flowUse:retry');
  await p.fill('#ask', 'Review this report.');
  await click('run');
  await p.waitForFunction(() => calls.length === 2);
  await p.evaluate(() => {
    answer(1, 'RETAIN-783');
    answer(0, '');
  });
  await p.waitForFunction(() => !ui.busy);
  const firstID = await p.evaluate(() => historyRow().flowId);
  assert.equal(await p.evaluate(() => historyRow().answers[1].status), 'done');
  await click('resumeRun');
  assert.equal(await p.locator('#dialog details').count(), 2);
  assert.equal(await p.evaluate(() => calls.length), 2);
  await p.locator('#dialog [data-do=close]').first().click();
  await p.reload();
  assert.equal(await p.evaluate(() => calls.length), 0);
  await click('resumeRun');
  await p.click('#confirmResume');
  await p.waitForFunction(() => calls.length === 1);
  assert.equal(await p.evaluate(() => calls[0].model), models.terra);
  await p.evaluate(() => answer(0, 'REDONE-179'));
  await p.waitForFunction(() => calls.length === 2);
  const final = await p.evaluate(() => calls[1]);
  assert.equal(final.model, models.sol);
  assert.match(final.prompt, /RETAIN-783/);
  assert.match(final.prompt, /REDONE-179/);
  await p.evaluate(() => answer(1, 'Completed report'));
  await p.waitForFunction(() => !ui.busy);
  assert.deepEqual(await p.evaluate(() => [historyRow().flowId, historyRow().doc, historyRow().retries]), [
    firstID,
    'Completed report',
    1,
  ]);
  assert.equal(await p.locator('[data-do=resumeRun]').count(), 0);
});

test('Optional workflow files have identical graphs in both languages and never start work on import', async (t) => {
  const archive = require('./archive-core.js');
  const fs = require('node:fs');
  const path = require('node:path');
  const templates = ['en', 'ko'].map((lang) => {
    const data = fs.readFileSync(path.join(__dirname, 'docs', 'workflows.' + lang + '.json'), 'utf8');
    const clean = archive.decode(data);
    assert.deepEqual(JSON.parse(data), clean);
    assert.deepEqual(clean.rooms, []);
    assert.deepEqual(
      clean.workflows.map((w) => w.steps.length),
      [2, 3, 4]
    );
    return clean;
  });
  assert.deepEqual(
    templates[0].workflows.map((w) => w.steps),
    templates[1].workflows.map((w) => w.steps)
  );
  const { page: p, click } = await setup(t);
  await click('archive');
  await p.setInputFiles('#archiveFile', path.join(__dirname, 'docs', 'workflows.en.json'));
  await p.waitForSelector('#importConfirm');
  assert.equal(await p.locator('.wf-import').count(), 3);
  await p.locator('.wf-import summary').last().click();
  assert.equal(await p.locator('.wf-import[open] li').count(), 4);
  assert.doesNotMatch(await p.innerText('.wf-import[open]'), /[가-힣]/);
  await p.click('#importConfirm');
  await p.waitForSelector('.wf-use');
  assert.equal(await p.evaluate(() => calls.length), 0);
  for (let i = 0; i < 3; i++) {
    if (i) await click('flows');
    await p.locator('.wf-use').nth(i).click();
    await p.fill('#ask', 'Task variant ' + i);
    const expected = templates[0].workflows[i].steps;
    const pos = await p.evaluate(() => calls.length);
    await click('run');
    await p.waitForFunction((n) => calls.length === n, pos + expected.length - 1);
    await p.evaluate(
      ({ pos, count }) => {
        for (let j = count - 2; j >= 0; j--) answer(pos + j, 'Input ref #' + (pos + j));
      },
      { pos, count: expected.length }
    );
    await p.waitForFunction((n) => calls.length === n, pos + expected.length);
    const slice = await p.evaluate((pos) => calls.slice(pos), pos);
    assert.deepEqual(
      slice.map((s) => s.effort),
      expected.map((s) => s.effort)
    );
    assert.deepEqual(
      slice.map((s) => s.model),
      expected.map((s) => models[s.model])
    );
    for (const call of slice) {
      assert.match(call.prompt, new RegExp('Task variant ' + i));
      assert.doesNotMatch(call.prompt, /[가-힣]/);
    }
    for (const index of expected.at(-1).needs)
      assert.ok(slice.at(-1).prompt.includes('Input ref #' + (pos + index)));
    const reply = i === 2 ? '<!doctype html><html><body>Ready</body></html>' : 'Draft ' + i;
    await p.evaluate((reply) => answer(calls.length - 1, reply), reply);
    await p.waitForFunction((reply) => !ui.busy && historyRow()?.doc === reply, reply);
  }
  assert.equal(await p.evaluate(() => calls.length), 9);
  assert.equal(await p.evaluate(() => db.items.filter((t) => t.turns.length).length), 3);
});
