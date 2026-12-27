'use strict';
// The host here has no account, file or network access. The same tests run against the extracted ZIP.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, entry, root, reloadSavedProfile } = require('./tests/browser.cjs');
function mock(initial) {
  if (window !== window.top) return;
  if (localStorage.getItem('simulateLogout')) initial.claude = 'signedOut';
  const events = new EventTarget();
  const emit = (data) => queueMicrotask(() => events.dispatchEvent(new MessageEvent('message', { data })));
  const responses = [],
    log = [];
  const provider = (k) => (k.startsWith('agy-') ? 'antigravity' : k.startsWith('gpt-') ? 'codex' : 'claude');
  initial.antigravity ??= 'missing';
  initial.geminiModels ??= [];
  let enabled = [];
  window.demoHost = { log, initial, responses };
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(req) {
      log.push(req);
      const { op, id } = req;
      if (op === 'ping')
        demoHost.skillViewsReady = typeof Skills !== 'undefined' && typeof SkillManager !== 'undefined';
      if (op === 'ping')
        emit({
          type: 'ready',
          providers: true,
          antigravity: true,
          usageSources: true,
          models: [],
          available: false,
        });
      if (op === 'providers') {
        enabled = enabled.filter(
          (k) =>
            initial[provider(k)] === 'ready' && (!k.startsWith('agy-') || initial.geminiModels.includes(k))
        );
        emit({
          type: 'ready',
          providers: true,
          usageSources: true,
          models: enabled,
          available: !!enabled.length,
          parallel: 3,
        });
        emit({ type: op, id, ...initial });
      }
      if (op === 'providerAction') emit({ type: op, id, ok: true });
      if (op === 'enableProviders') {
        const models = Object.values(Pipeline.models).filter(
          (k) => req[provider(k)] && (!k.startsWith('agy-') || initial.geminiModels.includes(k))
        );
        enabled = models;
        emit({
          type: 'ready',
          id,
          models,
          providers: true,
          enabled: true,
          available: !!models.length,
          usageSources: true,
          parallel: 3,
        });
      }
      if (op === 'start') {
        const text = responses.shift();
        emit(
          text
            ? {
                type: 'done',
                text,
                id,
                usage: { input_tokens: 15, cached_input_tokens: 4, output_tokens: 3 },
              }
            : { type: 'error', id, message: '모의 실행 오류' }
        );
      }
    },
  };
}
async function office(t, initial, language = 'ko') {
  const b = await launch(language);
  t.after(() => b.close());
  const p = await b.newPage({ offline: true, viewport: { width: 1360, height: 875 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  p.setDefaultTimeout(10000);
  await p.addInitScript(mock, initial);
  await p.goto(entry);
  await p.waitForSelector('#connections[open] .client:not(:has(.checking))');
  const act = (k) =>
    p
      .locator('#connections [data-action="' + k + '"]')
      .last()
      .click();
  const save = async () => {
    await act('step1');
    await act('apply');
    await p.waitForSelector('#connections', { state: 'hidden' });
  };
  const sent = () => p.evaluate(() => demoHost.log.filter((r) => r.op === 'start'));
  const shot = async (name) => {
    if (!process.env.PLUM_SHOTS) return;
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(180);
    await p.screenshot({ path: path.join(process.env.PLUM_SHOTS, name + '.png') });
  };
  return { p, act, save, sent, shot };
}
test('No credentials or calls on setup, skip, re-open, official auth, recover existing draft', async (t) => {
  const { p, act, sent, save } = await office(t, { codex: 'missing', claude: 'signedOut' });
  assert.ok(await p.locator('footer [data-action="step1"]').isDisabled());
  assert.equal(
    await p.locator('#connections input[type="password"],#connections input[type="text"]').count(),
    0
  );
  await p.click('.client.codex [data-action="install"]');
  await p.click('.client.antigravity [data-action="install"]');
  await act('login');
  assert.deepEqual(
    await p.evaluate(() =>
      demoHost.log.filter((r) => r.op === 'providerAction').map((r) => [r.provider, r.action])
    ),
    [
      ['codex', 'install'],
      ['antigravity', 'install'],
      ['claude', 'login'],
    ]
  );
  await act('manual');
  await p.waitForSelector('#connections', { state: 'hidden' });
  assert.equal(await p.inputValue('#mode'), 'auto');
  await p.fill('#ask', '보존할 초안');
  await p.waitForTimeout(390);
  await p.reload();
  await p.waitForSelector('.providerStatus');
  assert.equal(await p.locator('#connections').isVisible(), false);
  assert.equal(await p.inputValue('#ask'), '보존할 초안');
  await p.click('[data-do="settings"]');
  await p.click('.providerEntry');
  await p.evaluate(() => (demoHost.initial.claude = 'ready'));
  await act('probe');
  await p.waitForSelector('#use-claude');
  if (!(await p.isChecked('#use-claude'))) await p.check('#use-claude');
  await save();
  assert.equal(await p.inputValue('#ask'), '보존할 초안');
  assert.equal(await p.inputValue('#mode'), 'ceo');
  assert.deepEqual(await sent(), []);
  assert.equal(await p.evaluate(() => demoHost.log.some((r) => r.op === 'usageSources')), false);
});
test('Claude-only setup restores without prompts and uses Sonnet for CEO, Haiku for quick answers', async (t) => {
  const { p, save, sent } = await office(t, { codex: 'missing', claude: 'ready' });
  await save();
  await p.reload();
  await p.waitForFunction(() => ui.live.includes('sonnet'));
  assert.deepEqual(await p.evaluate(() => ui.live), ['haiku', 'sonnet', 'opus']);
  assert.equal(await p.evaluate(() => demoHost.log.find((x) => x.op === 'providers').skipAntigravity), true);
  assert.equal(await p.locator('#connections').isVisible(), false);
  assert.deepEqual(await sent(), []);
  const plan = {
    title: '잔업',
    room: 0,
    category: '잔업',
    context: false,
    reason: '짧은 질문',
    goal: '짧게 답하기',
    steps: [{ skill: '일반 질문', brief: '수량을 확인하세요.', model: 'opus', effort: 'high', needs: [] }],
    review: false,
  };
  await p.evaluate((plan) => demoHost.responses.push(JSON.stringify(plan), '네 개입니다.'), plan);
  await p.fill('#ask', '2+2는?');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  assert.equal((await sent()).length, 1, 'A new installation pauses after one planning call.');
  await p.locator('[data-do=ceoApprove]').first().click();
  await p.waitForFunction(() => historyRow()?.doc === '네 개입니다.');
  let log = await sent();
  assert.deepEqual(
    log.map((r) => [r.model, r.effort]),
    [
      ['claude-sonnet', 'low'],
      ['claude-haiku', 'low'],
    ]
  );
  assert.doesNotMatch(log[0].prompt, /luna|astra|sol\(|terra/);
  await p.evaluate(() => demoHost.responses.push('다섯 개입니다.'));
  await p.selectOption('#mode', 'lite');
  await p.fill('#ask', '2+3은?');
  await p.press('#ask', 'Enter');
  await p.waitForFunction(() => historyRow()?.doc === '다섯 개입니다.');
  assert.equal((await sent())[2].model, 'claude-haiku');
  await p.selectOption('#mode', 'compare');
  await p.fill('#ask', '일기를 한 줄 써 줘.');
  assert.equal(await p.evaluate(() => new Set(availableSteps().steps.map((s) => s.model)).size), 2);
});
test('Two providers honor preview, different models and selected inputs. Loss of login needs a new choice.', async (t) => {
  const { p, act, sent, shot } = await office(t, { codex: 'ready', claude: 'ready' });
  assert.equal(await p.isChecked('#use-claude'), false);
  await p.check('#use-claude');
  await shot('connect');
  await act('step1');
  assert.equal(await p.isChecked('#setupPause'), true);
  await p.selectOption('#setupCEO', 'sonnet');
  await p.selectOption('#setupFast', 'luna');
  await p.selectOption('#setupLimit', '4');
  await shot('assignment');
  await act('step0');
  await act('step1');
  assert.equal(await p.inputValue('#setupCEO'), 'sonnet');
  await act('apply');
  await p.waitForFunction(() => ui.live.length === 7);
  assert.deepEqual(await sent(), []);
  const plan = {
    title: '문구',
    room: 0,
    category: '기획',
    context: false,
    reason: '두 팀 협업',
    goal: '문구 정리',
    steps: [
      { skill: '화면 설계', brief: '강조할 곳을 정해요', needs: [], model: 'terra', effort: 'medium' },
      { skill: '첫 화면 카피', brief: '문구를 작성해요', needs: [0], model: 'sonnet', effort: 'high' },
    ],
    review: false,
  };
  await p.evaluate(
    (plan) => demoHost.responses.push(JSON.stringify(plan), '강조 영역 73', '소개글입니다.'),
    plan
  );
  await p.fill('#ask', '첫 화면 문구를 잡아줘');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  assert.equal((await sent()).length, 1);
  await p.locator('[data-do="ceoApprove"]').first().click();
  await p.waitForFunction(() => historyRow()?.doc === '소개글입니다.');
  const log = await sent();
  assert.deepEqual(
    log.map((r) => r.model),
    ['claude-sonnet', 'gpt-6.1-terra', 'claude-sonnet']
  );
  assert.match(log[2].prompt, /강조 영역 73/);
  await p.evaluate(() => localStorage.setItem('simulateLogout', '1'));
  await p.reload();
  await p.waitForSelector('#connections[open] .signedOut');
  assert.deepEqual(await sent(), []);
  assert.deepEqual(await p.evaluate(() => ui.live), []);
  assert.equal(await p.evaluate(() => historyRow()?.doc), '소개글입니다.');
});
test('Small setup does not overflow and supports a keyboard-only user', async (t) => {
  const { p, act, shot } = await office(t, { codex: 'ready', claude: 'missing' });
  for (const [width, height] of [
    [1360, 875],
    [680, 455],
    [390, 750],
  ]) {
    await p.setViewportSize({ width, height });
    await shot('first-' + width);
    for (const step of [0, 1]) {
      if (step) await act('step1');
      assert.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              '#connections,#connections section,#connections footer,#connections .setupWork,#connections .client'
            ),
          ]
            .filter((n) => n.scrollWidth > n.clientWidth + 1)
            .map((n) => [n.className, n.scrollWidth, n.clientWidth])
        ),
        [],
        width + ' step ' + step
      );
      const button = await p.locator('#connections footer .pl-action').boundingBox();
      assert.ok(
        button &&
          button.x >= 0 &&
          button.y >= 0 &&
          button.x + button.width <= width &&
          button.y + button.height <= height
      );
      if (step) await act('step0');
    }
  }
  await p.focus('#use-codex');
  await p.keyboard.press('Space');
  assert.ok(await p.isDisabled('#connections footer [data-action="step1"]'));
  await p.keyboard.press('Space');
  assert.equal(await p.isDisabled('#connections footer [data-action="step1"]'), false);
});
test('Review cannot introduce a provider outside the approved plan', async (t) => {
  const { p, save, sent } = await office(t, { codex: 'ready', claude: 'ready' });
  await p.check('#use-claude');
  await save();
  const plan = {
    title: '검토',
    room: 0,
    category: '사무',
    context: false,
    reason: '글 확인',
    goal: '확인',
    steps: [{ skill: '문서 작성', model: 'sol', effort: 'medium', brief: '글을 정리하세요.', needs: [] }],
    review: true,
    reviewEffort: 'high',
  };
  await p.evaluate(
    (plan) =>
      demoHost.responses.push(
        JSON.stringify(plan),
        '초안',
        JSON.stringify({
          pass: false,
          note: '고치세요.',
          support: '',
          revision: { model: 'sonnet', effort: 'medium' },
        })
      ),
    plan
  );
  await p.fill('#ask', '문서를 정리해 줘');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  await p.locator('[data-do="ceoApprove"]').first().click();
  await p.waitForFunction(() => historyRow()?.issue);
  assert.equal(await p.evaluate(() => historyRow().doc), '초안');
  const log = await sent();
  assert.equal(log.length, 3);
  assert.ok(log.every((r) => r.model.startsWith('gpt-')));
  assert.doesNotMatch(log[2].prompt, /claude-sonnet|sonnet\(/);
});
test('Rechecking a signed-out CEO never silently changes the routing service', async (t) => {
  const { p, act, save, sent } = await office(t, { codex: 'ready', claude: 'ready' });
  await p.check('#use-claude');
  await save();
  await p.evaluate(() => (demoHost.initial.codex = 'signedOut'));
  await p.click('.providerStatus');
  await p.waitForSelector('#connections[open] .signedOut');
  await act('close');
  assert.deepEqual(await p.evaluate(() => ui.live), ['haiku', 'sonnet', 'opus']);
  assert.equal(await p.evaluate(() => Executive.policy().model), 'sol');
  await p.fill('#ask', '문서 검토');
  await p.click('#review');
  assert.deepEqual(await sent(), []);
  await p.evaluate(() => {
    const room = makeTask();
    room.draft.mode = 'ceo';
    room.draft.ask = '두 번째 초안';
    db.items.push(room);
  });
  await p.waitForSelector('#connections[open] .signedOut');
  await act('manual');
  await p.waitForSelector('#connections', { state: 'hidden' });
  assert.ok(await p.evaluate(() => db.items.every((t) => t.draft.mode === 'auto')));
  assert.equal(await p.evaluate(() => db.items.at(-1).draft.ask), '두 번째 초안');
  assert.deepEqual(await p.evaluate(() => ui.live), []);
});
const google = ['agy-gemini-4-neon', 'agy-gemini-4-carbon', 'agy-gemini-helium', 'agy-gemini-4-hydrogen'];
test('Antigravity alone uses account models, quick answers and Neon on a writing task', async (t) => {
  const { p, act, sent } = await office(t, {
    codex: 'missing',
    claude: 'missing',
    antigravity: 'ready',
    geminiModels: google,
  });
  await act('step1');
  assert.ok(await p.isChecked('#setupPause'));
  await p.uncheck('#setupPause');
  await act('apply');
  await p.waitForSelector('#connections', { state: 'hidden' });
  await p.reload();
  await p.waitForFunction(() => ui.live.includes('gemini_neon'));
  assert.equal(
    await p.evaluate(() => Executive.policy().pause),
    false,
    'Keep explicit opt-out after reloading.'
  );
  assert.deepEqual(await p.evaluate(() => ui.live), ['gemini_neon', 'carbon', 'helium', 'hydrogen']);
  const plan = {
    title: '짧은 원고',
    room: 0,
    category: '콘텐츠',
    context: false,
    reason: '최종 윤문',
    goal: '문장 정리',
    steps: [
      {
        skill: '문서 작성',
        brief: '그대로 쓰기 좋은 문장으로 정리하세요.',
        model: 'gemini_neon',
        effort: 'medium',
        needs: [],
      },
    ],
    review: false,
  };
  await p.evaluate(
    (plan) => demoHost.responses.push(JSON.stringify(plan), '글 다듬기 완료', '간단 답변'),
    plan
  );
  await p.fill('#ask', '글을 다듬어 줘');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.doc === '글 다듬기 완료');
  await p.selectOption('#mode', 'lite');
  await p.fill('#ask', '하나 더하기 하나');
  await p.press('#ask', 'Enter');
  await p.waitForFunction(() => historyRow()?.doc === '간단 답변');
  const log = await sent();
  assert.deepEqual(
    log.map((r) => [r.model, r.effort]),
    [
      [google[3], 'low'],
      [google[0], 'medium'],
      [google[2], 'low'],
    ]
  );
  assert.doesNotMatch(log[0].prompt, /luna\(|sonnet\(|sol\(/);
});
test('Only advertised Google models are available and three-service handoffs require approval', async (t) => {
  const { p, act, sent } = await office(t, {
    codex: 'ready',
    claude: 'ready',
    antigravity: 'ready',
    geminiModels: [google[2]],
  });
  assert.equal(await p.isChecked('#use-antigravity'), false);
  await p.check('#use-claude');
  await p.check('#use-antigravity');
  await act('step1');
  assert.equal(await p.isChecked('#setupPause'), true);
  assert.equal(await p.locator('#setupCEO option').count(), 8);
  assert.equal(await p.locator('#setupCEO option[value="gemini_neon"]').count(), 0);
  await p.selectOption('#setupFast', 'helium');
  await act('apply');
  const plan = {
    title: '협업',
    room: 0,
    category: '사무',
    context: false,
    reason: '문구 정리',
    goal: '정리',
    steps: [
      { skill: '화면 설계', brief: '용도를 정하세요.', needs: [], model: 'helium', effort: 'low' },
      { skill: '첫 화면 카피', brief: '문구를 작성하세요.', needs: [0], model: 'sonnet', effort: 'medium' },
    ],
    review: false,
  };
  await p.evaluate((plan) => demoHost.responses.push(JSON.stringify(plan), '짧은 안내', '완성된 안내'), plan);
  await p.fill('#ask', '화면 소개를 다듬어줘');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  assert.equal((await sent()).length, 1);
  await p.locator('[data-do="ceoApprove"]').first().click();
  await p.waitForFunction(() => historyRow()?.doc === '완성된 안내');
  assert.deepEqual(
    (await sent()).map((r) => r.model),
    ['gpt-6.1-sol', google[2], 'claude-sonnet']
  );
  assert.match((await sent())[2].prompt, /짧은 안내/);
});
test('English onboarding supports manual mode, approval and room privacy without making calls', async (t) => {
  const { p, act, sent } = await office(t, { codex: 'ready', claude: 'signedOut' }, 'en');
  const panel = p.locator('#connections');
  const fit = async () => {
    const widths = await panel
      .locator('.setupMain,.setupRail,.setupHeader,footer')
      .evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)
      );
    assert.deepEqual(widths, []);
  };
  assert.equal(await p.locator('html').getAttribute('lang'), 'en');
  assert.match(await panel.innerText(), /Choose your AI services/);
  assert.match(await panel.innerText(), /never asks for API keys/);
  assert.equal(await panel.locator('[data-do=language]').count(), 1);
  await fit();
  await p.setViewportSize({ width: 320, height: 680 });
  await fit();
  await p.uncheck('#use-codex');
  assert.match(await panel.locator('.manualHint').innerText(), /paste the answer/);
  assert.ok(await panel.locator('footer [data-action="step1"]').isDisabled());
  await p.check('#use-codex');
  await act('step1');
  await fit();
  assert.equal(await p.evaluate(() => document.activeElement.id), 'connectTitle');
  assert.ok(await p.isChecked('#setupPause'));
  assert.match(await p.innerText('#callNotice'), /after one CEO call/);
  await p.selectOption('#setupLimit', '3');
  assert.match(await p.innerText('#callNotice'), /up to 6 more calls/);
  await p.uncheck('#setupPause');
  assert.match(await p.innerText('#callNotice'), /up to 7 calls/);
  await p.check('#setupPause');
  await p.uncheck('#setupRooms');
  await p.setViewportSize({ width: 680, height: 455 });
  await fit();
  await act('apply');
  await p.waitForFunction(() => ui.live.includes('luna'));
  await p.reload();
  await p.waitForFunction(() => ui.live.includes('luna'));
  assert.deepEqual(await p.evaluate(() => [db.ceo.pause, db.ceo.limit, db.ceo.roomList]), [true, 3, false]);
  await p.locator('.providerStatus').first().click();
  await p.waitForSelector('#use-codex');
  await act('step1');
  await fit();
  assert.ok(!(await p.isChecked('#setupRooms')));
  assert.deepEqual(await sent(), []);
  assert.equal(await p.evaluate(() => demoHost.log.some((r) => r.op === 'usageSources')), false);
});
test('English CEO review shows the shared input, team routes and remaining calls before approval', async (t) => {
  const { p, act, sent } = await office(t, { codex: 'ready', claude: 'ready' }, 'en');
  await p.check('#use-claude');
  await act('step1');
  await act('apply');
  await p.waitForFunction(() => ui.live.includes('sonnet'));
  await p.evaluate(function queuePlan() {
    const name = (s) => Planner.skillLabel(s);
    const plan = {
      title: 'Launch page',
      room: 0,
      category: Planner.categoryLabel('기획'),
      context: false,
      reason: 'A designer and a writer can prepare separate drafts.',
      goal: 'Plan a launch page',
      steps: [
        {
          skill: name('화면 설계'),
          brief: 'Outline the landing page.',
          needs: [],
          model: 'terra',
          effort: 'medium',
          why: 'Create the layout.',
        },
        {
          skill: name('첫 화면 카피'),
          brief: 'Write the headline.',
          needs: [0],
          model: 'sonnet',
          effort: 'high',
          why: 'Write an accurate headline.',
        },
      ],
      review: false,
    };
    demoHost.responses.push(JSON.stringify(plan), 'A quiet page.', 'Welcome to the bookshop.');
  });
  await p.fill('#ask', 'Prepare a bookshop launch page.');
  await p.waitForSelector('.ceoPrep');
  assert.match(await p.innerText('.ceoPrep'), /Review the plan first/);
  assert.equal((await sent()).length, 0);
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  assert.equal((await sent()).length, 1);
  assert.match(await p.innerText('.ceoLog'), /Design/);
  assert.match(await p.innerText('.ceoLog'), /Landing page copy/);
  await p.click('#briefButton');
  assert.match(await p.innerText('#brief'), /1 call · 18 tokens/);
  assert.doesNotMatch(await p.innerText('#brief'), /[가-힣]/);
  await p.click('[data-brief=close]');
  await p.setViewportSize({ width: 320, height: 690 });
  await p.waitForSelector('.ceoApproval small');
  assert.match(await p.innerText('.ceoApproval small'), /2 calls/);
  await p.click('[data-do=swap]');
  assert.ok(await p.locator('.ceoActions small').evaluate((el) => el.clientWidth >= el.scrollWidth));
  assert.equal((await sent()).length, 1);
  await p.locator('.ceoActions [data-do=ceoApprove]').click();
  await p.waitForFunction(() => historyRow()?.doc === 'Welcome to the bookshop.');
  assert.deepEqual(
    (await sent()).map((x) => x.model),
    ['gpt-6.1-sol', 'gpt-6.1-terra', 'claude-sonnet']
  );
});

test('Choosing CLI default restricts every Codex role and restores without sending any prompt', async (t) => {
  const { p, act, sent } = await office(t, { codex: 'ready', claude: 'missing' }, 'en');
  await p.check('#setupCodexDefault');
  await act('step1');
  assert.deepEqual(
    await p.locator('#setupCEO option').evaluateAll((choices) => choices.map((x) => x.value)),
    ['codex_default']
  );
  assert.equal(await p.inputValue('#setupFast'), 'codex_default');
  await act('apply');
  await p.waitForSelector('#connections', { state: 'hidden' });
  await p.waitForFunction(() => ui.live.includes('codex_default'));
  const saved = await reloadSavedProfile(p);
  assert(saved.codexEnabled && saved.codexDefault);
  await p.waitForFunction(() => ui.live.includes('codex_default'));
  assert.deepEqual(await p.evaluate(() => ui.live), ['codex_default']);
  assert.deepEqual(await sent(), []);
  await p.selectOption('#mode', 'lite');
  await p.fill('#ask', 'What is 3 + 2?');
  await p.evaluate(() => demoHost.responses.push('5'));
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.doc === '5');
  const log = await sent();
  assert.deepEqual(
    log.map((r) => [r.model, r.effort]),
    [['gpt-codex-default', 'low']]
  );
  await p.click('[data-do="connections"]');
  await p.waitForSelector('#setupCodexDefault');
  assert.equal(await p.isChecked('#setupCodexDefault'), true);
  await p.uncheck('#setupCodexDefault');
  await act('step1');
  await act('apply');
  await p.waitForFunction(() => ui.live.includes('sol'));
  assert.equal(await p.evaluate(() => ui.live.includes('codex_default')), false);
  assert.equal((await sent()).length, 1);
});

test('Manual comparison stays available with a single connected model, and offline team defaults survive edits', async (t) => {
  const { p, act, sent } = await office(t, { codex: 'ready', claude: 'missing' }, 'en');
  await p.check('#setupCodexDefault');
  await act('step1');
  await act('apply');
  await p.waitForFunction(() => ui.live.length === 1);
  await p.evaluate(() => {
    db.prefs.office = 'haiku';
    flush();
  });
  await p.click('[data-do=settings]');
  assert.equal(await p.inputValue('#pref_office'), 'haiku');
  assert.match(await p.innerText('#pref_office'), /offline/);
  await p.click('[data-do=savePrefs]');
  assert.equal(await p.evaluate(() => db.prefs.office), 'haiku');
  await p.selectOption('#mode', 'compare');
  await p.fill('#ask', 'Please write an acceptance letter.');
  await p.press('#ask', 'Control+Enter');
  await p.waitForSelector('#model1');
  assert.notEqual(await p.inputValue('#model0'), await p.inputValue('#model1'));
  await p.selectOption('#model1', 'haiku');
  assert.ok(await p.isEnabled('[data-do=manual]'));
  assert.equal(await p.locator('[data-do=run]').count(), 0);
  assert.match(await p.innerText('#right'), /Compare manually/);
  await p.click('[data-do=manual]');
  assert.deepEqual(await sent(), []);
  assert.deepEqual(
    await p.evaluate(() =>
      historyRow()
        .steps.map((s) => s.model)
        .sort()
    ),
    ['codex_default', 'haiku']
  );
});

test('Retry approval names all services that may receive the draft during review, including completed branches', async (t) => {
  const { p, save, sent } = await office(t, { codex: 'ready', claude: 'ready' });
  await p.check('#use-claude');
  await save();
  const plan = {
    title: '편집',
    room: 0,
    category: '사무',
    context: false,
    reason: '두 팀',
    goal: '완성',
    steps: [
      { skill: '화면 설계', model: 'haiku', effort: 'low', brief: '디자인 검토', needs: [] },
      { skill: '문서 작성', model: 'sol', effort: 'medium', brief: '자료 정리', needs: [0] },
    ],
    review: true,
    reviewEffort: 'medium',
  };
  await p.evaluate((plan) => demoHost.responses.push(JSON.stringify(plan), '첫 초안', ''), plan);
  await p.fill('#ask', '이 문서를 정리해 줘');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  await p.locator('[data-do=ceoApprove]').first().click();
  await p.waitForFunction(() => !ui.busy && historyRow()?.issue);
  await p.click('[data-do=resumeRun]');
  const label = await p.innerText('#dialog');
  assert.match(label, /Codex/);
  assert.match(label, /Claude Code/);
  assert.equal((await sent()).length, 3);
  await p.evaluate(() =>
    demoHost.responses.push(
      '두번째 초안',
      JSON.stringify({ pass: false, note: '수정', support: '', revision: { model: 'haiku', effort: 'low' } }),
      '완료'
    )
  );
  await p.click('#confirmResume');
  await p.waitForFunction(() => !ui.busy);
  assert.equal(await p.evaluate(() => historyRow().doc), '완료');
  assert.equal((await sent()).length, 6);
  assert.equal((await sent()).at(-1).model, 'claude-haiku');
});

test('Edit a CEO plan without another call, change provider and effort, remove review and approve after reloading', async (t) => {
  const { p, save, sent } = await office(t, { codex: 'ready', claude: 'ready' }, 'en');
  await p.check('#use-claude');
  await save();
  const plan = {
    title: 'Copy editing',
    room: 0,
    category: 'Office',
    context: false,
    reason: 'One author',
    goal: 'One polished paragraph',
    steps: [{ skill: '문서 작성', model: 'sol', effort: 'medium', brief: 'Draft a paragraph.', needs: [] }],
    review: true,
    reviewEffort: 'high',
  };
  await p.evaluate((plan) => {
    plan.steps[0].skill = Planner.skillLabel(plan.steps[0].skill);
    demoHost.responses.push(JSON.stringify(plan));
  }, plan);
  await p.fill('#ask', 'Write one paragraph about the bookshop.');
  await p.click('#review');
  await p.waitForFunction(() => historyRow()?.awaiting);
  const edit = p.locator('#feed [data-do=editPlan]');
  await p.setViewportSize({ width: 390, height: 740 });
  await edit.waitFor({ state: 'visible' });
  await p.setViewportSize({ width: 1350, height: 760 });
  await edit.click();
  await p.fill('#editBrief1', 'discard me');
  await p.press('#editBrief1', 'Escape');
  assert.equal(await p.evaluate(() => historyRow().steps[1].brief), 'Draft a paragraph.');
  await edit.click();
  assert.match(await p.innerText('#editRange'), /up to 3/);
  await p.fill('#editBrief1', '   ');
  assert.ok(await p.isDisabled('#editApply'));
  await p.fill('#editBrief1', 'Use a welcoming voice. Keep <strong> as text.');
  await p.selectOption('#editModel1', 'sonnet');
  await p.selectOption('#editEffort1', 'low');
  await p.uncheck('#editReview');
  assert.doesNotMatch(await p.innerText('#editRange'), /Codex|up to 3/);
  assert.match(await p.innerText('#editRange'), /Claude Code.*1 call/);
  await p.click('.edit-team summary');
  assert.match(await p.innerText('#editPreview1'), /welcoming voice/);
  assert.equal(await p.locator('#editPreview1 strong').count(), 0);
  for (const width of [1350, 690, 390, 320]) {
    await p.setViewportSize({ width, height: 720 });
    assert.deepEqual(
      await p
        .locator('.edit-plan,.edit-plan .modalBody,.edit-grid,.edit-team,.edit-plan .modalFoot')
        .evaluateAll((nodes) =>
          nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className)
        ),
      []
    );
  }
  assert.equal((await sent()).length, 1);
  await p.click('#editApply');
  assert.equal((await sent()).length, 1);
  await p.reload();
  await p.waitForFunction(() => ui.live.includes('sonnet'));
  assert.equal((await sent()).length, 0);
  assert.equal(await p.evaluate(() => demoHost.skillViewsReady), true);
  assert.equal(await p.evaluate(() => historyRow().steps[1].model), 'sonnet');
  assert.match(await p.innerText('#feed .ceoApproval small'), /Claude Code.*1 call/);
  assert.equal(await p.evaluate(() => db.prefs.office), undefined);
  await p.evaluate(() => demoHost.responses.push('Welcome to our shop.'));
  await p.locator('[data-do=ceoApprove]:visible').first().click();
  await p.waitForFunction(() => historyRow()?.doc === 'Welcome to our shop.' && !ui.busy);
  const log = await sent();
  assert.equal(log.length, 1);
  assert.equal(log[0].model, 'claude-sonnet');
  assert.equal(log[0].effort, 'low');
  assert.match(log[0].prompt, /welcoming voice/);
  assert.doesNotMatch(log[0].prompt, /Draft a paragraph|Write one paragraph about the bookshop/);
});
