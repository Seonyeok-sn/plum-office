'use strict';

const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');
const { mockBridge, connectFixture, brief } = require('./tests/bookshop.cjs');

let browser;
before(async () => {
  browser =
    process.env.PLUM_TEST_WEBKIT === '1'
      ? await require('playwright').webkit.launch({ headless: true })
      : await launch();
});
after(async () => browser?.close());

async function workspace(t, lang = 'en', withBridge = false) {
  const context = await browser.newContext({
    locale: lang === 'ko' ? 'ko-KR' : 'en-US',
    offline: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 1380, height: 840 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  if (withBridge)
    await page.addInitScript(
      mockBridge,
      ['luna', 'sol', 'terra', 'sonnet'].map((key) => require('./pipeline.js').models[key])
    );
  await page.goto(entry);
  if (withBridge) await connectFixture(page);
  const button = (key) => page.locator('[data-do="' + key + '"]:visible').last();
  const click = (key) => button(key).click();
  const toggle = (key) => page.locator('[data-skill-action="' + key + '"]:visible').last();
  const action = (key) => toggle(key).click();
  const open = (id, index = 0) => page.evaluate(([id, index]) => directory(id, index), [id, index]);
  async function remove(accept = true) {
    await action('edit');
    page.once('dialog', (dialog) => (accept ? dialog.accept() : dialog.dismiss()));
    await action('deleteTeam');
  }
  async function add(guide) {
    await action('add');
    await page.fill('#skillName', 'Editorial');
    await page.fill('#skillRole', 'Check the print run');
    await page.fill('#skillGuide', guide);
    await action('save');
  }
  return { page, click, button, toggle, action, open, remove, add };
}

test('A team pause survives restart without overwriting individual skills, guides or model pins', async (t) => {
  const { page, click, toggle, action, open, remove } = await workspace(t, 'ko');
  const skill = await page.evaluate(() => {
    const id = 'design',
      key = team(id).skills[1].name;
    db.favorites = { [id + '/' + key]: 'terra', ['office/문서 작성']: 'sol' };
    db.prefs = { design: 'sol', office: 'luna' };
    return key;
  });
  await open('design', 1);
  await action('personal');
  await page.fill('#skillGuide', 'Unique local direction');
  await action('save');
  await open('design');
  await action('skill');
  const before = await page.evaluate(() => team('design').skills.map((s) => [s.enabled, s.guide]));
  assert.equal(before[0][0], false);
  assert.match(before[1][1], /Unique local direction/);
  await action('power');
  assert.equal(await toggle('power').getAttribute('aria-checked'), 'false');
  assert.ok(await toggle('skill').isDisabled());
  await page.reload();
  assert.equal(await page.locator('#side [data-do="team:design"]').count(), 0);
  assert.deepEqual(
    await page.evaluate((key) => {
      const t = team('design');
      const plan = Dispatch.plan({ mode: 'single', team: t.id, skill: key, ask: 'Design a page.' });
      return [
        t.powered,
        t.skills.every((s) => !s.enabled && !s.guide),
        Planner.blocked(plan)?.team,
        db.favorites['design/' + key],
        db.prefs.design,
        OfficePlan.layout(Planner.teams).ids.includes(t.id),
      ];
    }, skill),
    [false, true, 'design', 'terra', 'sol', false]
  );
  await open('design');
  await action('power');
  assert.deepEqual(await page.evaluate(() => team('design').skills.map((s) => [s.enabled, s.guide])), before);
  await remove(false);
  assert.equal(await page.evaluate(() => team('design').removed), false);
  await action('cancel');
  await remove();
  assert.deepEqual(
    await page.evaluate(() => [
      db.prefs,
      db.favorites,
      team('design').removed,
      JSON.stringify(db.skillSettings).includes('Unique local direction'),
    ]),
    [{ office: 'luna' }, { 'office/문서 작성': 'sol' }, true, false]
  );
  await page.reload();
  await click('directory');
  await action('showRemoved');
  await action('restoreBase/design');
  assert.deepEqual(
    await page.evaluate(() => [
      team('design').removed,
      team('design').skills.every((s) => s.enabled && !s.personal),
      db.prefs.design ?? null,
    ]),
    [false, true, null]
  );
});

test('Reusing a deleted team name never reassigns old drafts, workflow IDs or transcripts', async (t) => {
  const { page, click, button, open, action, add, remove } = await workspace(t);
  await click('directory');
  await add('Original editorial brief');
  await action('power');
  await page.reload();
  assert.equal(await page.evaluate(() => Planner.enabled('custom1', 'custom1')), false);
  await open('custom1');
  await action('power');
  await click('pin');
  await page.fill('#ask', 'Review this print run.');
  await page.evaluate(() => act('review'));
  await click('manual');
  await open('custom1');
  await action('power');
  assert.ok(await page.isVisible('#skillStatus.danger'));
  assert.equal(await page.evaluate(() => team('custom1').powered), true);
  await click('close');
  await page.fill('#pasted', 'Proof signed off');
  await click('accept');
  await page.evaluate(() => {
    const w = {
      name: 'Printer approval',
      id: 'old',
      steps: [{ team: 'custom1', skill: 'custom1', needs: [], model: 'sol', effort: 'medium' }],
    };
    db.workflows = [w];
    db.prefs.custom1 = 'sol';
    db.favorites = { 'custom1/custom1': 'terra' };
    const other = makeTask();
    Object.assign(other.draft, { workflow: structuredClone(w), mode: 'workflow', ask: 'Check this copy' });
    db.items.push(other);
    flush();
  });
  await open('custom1');
  await remove();
  await add('Replacement editorial brief');
  await page.reload();
  const check = await page.evaluate(() => {
    const archive = ArchiveCore.decode(ArchiveCore.encode([current()]));
    const old = archive.rooms[0].turns[0].stages[0];
    return {
      profile: !!storageLock,
      doc: historyRow().doc,
      previous: old.team,
      label: old.skill,
      oldCanRun: Planner.enabled('custom1', 'custom1'),
      newSkill: Planner.skillKey('Editorial assignment'),
      assigned: Planner.enabled('custom2', 'custom2'),
      hasOldBrief: JSON.stringify(db.skillSettings).includes('Original editorial brief'),
      pinned: Object.keys(db.favorites),
      oldPreference: Object.hasOwn(db.prefs, 'custom1'),
      saved: db.workflows[0].steps[0].team,
    };
  });
  assert.deepEqual(check, {
    profile: false,
    doc: 'Proof signed off',
    previous: 'local',
    label: 'Editorial assignment',
    oldCanRun: false,
    newSkill: 'custom2',
    assigned: true,
    hasOldBrief: false,
    pinned: [],
    oldPreference: false,
    saved: 'custom1',
  });
  await page.evaluate(() => openTask(db.items.at(-1), -1));
  assert.match(await page.innerText('#right'), /Editorial was removed/);
  assert.ok(await button('manual').isDisabled());
  await page.evaluate(() => startRequest(true));
  assert.equal(await page.evaluate(() => current().turns.length), 0);
  // A deleted team's repair action must never show an unrelated active team.
  const repair = page.locator('[data-skill-action="open/custom1/0"]');
  if (await repair.count()) {
    await repair.click();
    assert.match(await page.innerText('.teamInfo h2'), /Editorial/);
    assert.equal(await page.locator('.teamInfo [data-skill-action="power"]').count(), 0);
  }
});

test('With no teams the office and CEO stay safe, and a built-in team can still be restored', async (t) => {
  const { page, click, action, remove } = await workspace(t, 'en', true);
  await page.evaluate(() => {
    let next = Planner.store;
    for (const t of Planner.teams) if (t.id !== 'design') next = next.change({ type: 'remove', id: t.id });
    db.skillSettings = next.state;
    Planner.configure(next.state);
    flush();
    render();
    directory('design');
  });
  await remove();
  await click('close');
  await page.evaluate(() => FloorView.open());
  assert.deepEqual(
    await page.locator('#building [data-bay]').evaluateAll((els) => els.map((b) => b.dataset.bay)),
    ['ceo']
  );
  await page.click('#building [data-exit-floor]');
  await page.fill('#ask', 'Check this draft.');
  await page.press('#ask', 'Enter');
  assert.match(await page.evaluate(() => availableSteps().warning), /[Ee]nable at least one/);
  assert.equal(await page.evaluate(() => previewTest.calls.length), 0);
  await click('directory');
  await action('showRemoved');
  await action('restoreBase/design');
  await click('close');
  assert.deepEqual(await page.evaluate(() => Planner.activeTeams().map((t) => t.id)), ['design']);
  await page.evaluate(() => Workflows.action('flowNew'));
  assert.equal(await page.inputValue('[data-wf-field="team"]'), 'design');
  assert.equal(await page.evaluate(() => previewTest.calls.length), 0);
});

test('An approval lock covers every team; restored pending work is checked again before execution', async (t) => {
  const { page, click, action, open } = await workspace(t, 'en', true);
  const { request, plan } = await page.evaluate(brief);
  await page.fill('#ask', request);
  await page.press('#ask', 'Enter');
  await page.waitForFunction(() => previewTest.calls.length === 1);
  await page.evaluate((plan) => previewTest.reply(0, JSON.stringify(plan)), plan);
  await page.waitForFunction(() => historyRow()?.awaiting);
  await open('product');
  await action('power');
  assert.ok(await page.isVisible('#skillStatus.danger'));
  assert.equal(await page.evaluate(() => team('product').powered), true);
  await click('close');
  // Simulate a saved approval from a profile where the team has since been paused.
  await page.evaluate(() => {
    db.skillSettings = Planner.store.change({ type: 'power', id: 'product', enabled: false }).state;
    Planner.configure(db.skillSettings);
    render();
    Executive.approve();
  });
  assert.deepEqual(await page.evaluate(() => [historyRow().awaiting, previewTest.calls.length]), [true, 1]);
  await open('product');
  await action('power');
  await click('close');
  assert.equal(await page.evaluate(() => !!Planner.pending(historyRow())), false);
  await click('ceoApprove');
  await page.waitForFunction(() => previewTest.calls.length === 4);
  await page.evaluate(() => {
    previewTest.reply(1, 'A');
    previewTest.reply(2, 'B');
    previewTest.reply(3, 'C');
  });
  await page.waitForFunction(() => previewTest.calls.length === 5);
  await page.evaluate(() => previewTest.reply(4, '<!doctype html><html><body>Reading</body></html>'));
  await page.waitForFunction(() => !ui.busy && historyRow().answers.at(-1).status === 'done');
  assert.equal(await page.evaluate(() => previewTest.calls.length), 5);
});

test('A retired desk is read-only; its workflow and usage stay separate after more than six hires', async (t) => {
  const { page } = await workspace(t);
  const ids = await page.evaluate(() => {
    let next = Planner.store;
    const add = (name) => ({ type: 'add', name, role: 'Review', guide: 'Review material' });
    next = next.change(add('Editorial'));
    Planner.configure(next.state);
    const record = (id, tokens) => {
      const time = Date.now();
      UsagePanel.record({
        id,
        turn: 'ledger-' + id,
        room: current().id,
        started: time,
        at: time,
        status: 'done',
        team: 'Editorial',
        model: Pipeline.models.sol,
        effort: 'low',
        usage: { input_tokens: tokens, cached_input_tokens: 0, output_tokens: 7 },
      });
    };
    record('old', 123);
    next = next.change({ type: 'remove', id: 'custom1' });
    for (let i = 2; i <= 7; i++) next = next.change(add(i === 7 ? 'Editorial' : 'Team ' + i));
    db.skillSettings = next.state;
    Planner.configure(next.state);
    record('new', 445);
    flush();
    return next.state.custom.map((t) => t.id);
  });
  assert.deepEqual(ids, ['custom2', 'custom3', 'custom4', 'custom5', 'custom6', 'custom7']);
  await page.waitForFunction(() => UsagePanel.turnSummary('ledger-new')?.total === 452);
  await page.reload();
  await page.waitForFunction(() => !!UsagePanel.turnSummary('ledger-old'));
  const check = await page.evaluate(() => {
    const desks = (participants) =>
      OfficePlan.layout(Planner.teams, participants).ids.filter((id) => id.startsWith('custom'));
    const step = { team: 'custom7', skill: 'custom7', needs: [], model: 'sol', effort: 'medium' };
    const transcript = ArchiveCore.encode([
      {
        title: 'Local',
        turns: [{ ask: 'Read', steps: [step], answers: [{ text: 'OK', status: 'done' }], doc: 'OK' }],
      },
    ]);
    const current = desks([]),
      previous = desks(['custom1', 'custom7']);
    return {
      current,
      previous,
      portable: ArchiveCore.portable({ steps: [step] }),
      stage: ArchiveCore.decode(transcript).rooms[0].turns[0].stages[0].team,
      active: Planner.skillKey('Editorial assignment'),
      calls: ['old', 'new'].map((id) => UsagePanel.turnSummary('ledger-' + id)?.total),
    };
  });
  assert.deepEqual(check.current, ids);
  assert.equal(check.previous.length, 6);
  assert.ok(check.previous.includes('custom1') && check.previous.includes('custom7'));
  assert.equal(check.portable, false);
  assert.equal(check.stage, 'local');
  assert.equal(check.active, 'custom7');
  assert.deepEqual(check.calls, [130, 452]);
  await page.evaluate(() => UsagePanel.show('default'));
  await page.click('[data-group=team]');
  const rows = await page.locator('.u-sheet tbody tr').allTextContents();
  assert.ok(
    rows.some((s) => s.includes('Editorial') && s.includes('Former') && s.includes('130')),
    rows.join('\n')
  );
  assert.ok(
    rows.some((s) => s.includes('Editorial') && !s.includes('Former') && s.includes('452')),
    rows.join('\n')
  );
});

test('A profile conflict rolls back every part of a team removal', async (t) => {
  const { page, open, remove } = await workspace(t);
  await page.evaluate(() => {
    db.prefs.design = 'sol';
    db.favorites = { ['design/' + team('design').skills[0].name]: 'terra' };
    flush();
    localStorage.setItem(STORE, JSON.stringify({ ...db, otherWindow: 'keep' }));
  });
  await open('design');
  await remove();
  assert.ok(await page.isVisible('#skillStatus.danger'));
  assert.deepEqual(
    await page.evaluate(() => [
      JSON.parse(localStorage.getItem(STORE)).otherWindow,
      team('design').removed,
      db.prefs.design,
      Object.values(db.favorites),
      Planner.activeTeams().some((t) => t.id === 'design'),
    ]),
    ['keep', false, 'sol', ['terra'], true]
  );
});

test('A disabled team retains its local SKILL.md; removal unlinks only that team', async (t) => {
  const { page, open, action, remove } = await workspace(t);
  await page.evaluate(async () => {
    const file = new File(
      ['---\nname: proof-check\ndescription: Review the final proof\n---\n\nVerify folio parity.\n'],
      'SKILL.md',
      { type: 'text/markdown' }
    );
    const [choice] = await PlumSkillSources.local([file]);
    const item = await PlumSkillSources.read(choice);
    await PlumLibrary.commit({
      item,
      write: true,
      targets: [{ team: 'design' }, { team: 'office' }],
      refs: [],
      enabled: true,
      teams: Planner.teams,
      save(packages) {
        db.packages = packages;
        flush();
      },
    });
    Planner.configure(db.skillSettings);
  });
  const status = () =>
    page.evaluate(async () => {
      await PlumLibrary.ready();
      const applies = (id) => team(id).skills.some((s) => s.guide.includes('Verify folio parity.'));
      const [pkg] = PlumLibrary.list();
      return [
        applies('design'),
        applies('office'),
        pkg.targets.map((x) => x.team),
        pkg.enabled,
        PlumLibrary.has(pkg),
      ];
    });
  assert.deepEqual(await status(), [true, true, ['design', 'office'], true, true]);
  await open('design');
  await action('power');
  await page.reload();
  assert.deepEqual(await status(), [false, true, ['design', 'office'], true, true]);
  await open('design');
  await action('power');
  assert.deepEqual(await status(), [true, true, ['design', 'office'], true, true]);
  await remove();
  await action('showRemoved');
  await action('restoreBase/design');
  await page.reload();
  assert.deepEqual(await status(), [false, true, ['office'], true, true]);
  await open('office');
  await remove();
  const [entry] = await page.evaluate(() => PlumLibrary.list());
  assert.equal(entry.name, 'proof-check');
  assert.equal(entry.enabled, false);
  assert.deepEqual(entry.targets, []);
  assert.match(
    await page.evaluate(async () => (await PlumLibrary.read(PlumLibrary.list()[0])).body),
    /Verify folio parity/
  );
});

test('Retry omits a completed former team but blocks a paused unfinished step', async (t) => {
  const { page, open, action, remove, click } = await workspace(t);
  await page.evaluate(() => {
    const custom = Planner.store.change({
      type: 'add',
      name: 'Editorial',
      role: 'Check a proof',
      guide: 'Private prior guide',
    });
    db.skillSettings = custom.state;
    Planner.configure(custom.state);
    const steps = [
      { team: 'custom1', skill: 'custom1', needs: [], model: 'sol', effort: 'medium' },
      { team: 'office', skill: '문서 작성', needs: [0], model: 'sol', effort: 'medium' },
    ];
    const workflow = { name: 'Bookshop', steps };
    const r = {
      mode: 'workflow',
      workflow,
      steps,
      flowId: 'test-retry',
      ask: 'Prepare a bookshop notice',
      source: '',
      doc: '',
      answers: [
        { status: 'done', text: 'Use the approved date.' },
        { status: 'error', error: 'Test interruption' },
      ],
    };
    current().turns.push(r);
    turn = current().version = 0;
    flush();
    render();
  });
  const retry = () => page.evaluate(() => !!Recovery.button(historyRow()));
  assert.equal(await retry(), true);
  await open('custom1');
  await remove();
  await click('close');
  assert.equal(await retry(), true);
  await open('office');
  await action('power');
  await page.reload();
  assert.equal(await retry(), false);
  await open('office');
  await action('power');
  await click('close');
  assert.equal(await retry(), true);
  assert.deepEqual(await page.evaluate(() => Recovery.remaining(historyRow(), 0).map((s) => s.index)), [1]);
  const prompt = await page.evaluate(() => getPrompt(historyRow(), 1));
  assert.match(prompt, /Use the approved date/);
  assert.doesNotMatch(prompt, /Private prior guide/);
});

test('Korean team aliases reject new collisions, but retired names and old profiles still work', async (t) => {
  const { page } = await workspace(t, 'ko');
  const result = await page.evaluate(() => {
    const add = (name) => ({ type: 'add', name, role: '교정', guide: '표기를 확인하세요.' });
    const rename = (id, name) => ({ type: 'team', id, name, role: '교정' });
    const failure = (store, action) => {
      try {
        store.change(action);
        return null;
      } catch (e) {
        return e.message;
      }
    };
    const first = Planner.store.change(add('편집'));
    const suffix = first.change(rename('custom1', '편집팀'));
    const pair = first.change(add('인쇄'));
    const removed = first.change({ type: 'remove', id: 'custom1' }).change(add('편집팀'));
    const errors = [
      failure(first, add('편집팀')),
      failure(suffix, add('편집')),
      failure(pair, rename('custom2', '편집팀')),
      failure(pair, rename('design', '편집팀')),
    ];
    // Previous releases accepted both spellings. Losing either ID on load
    // would invalidate existing workflows, including drafts in other rooms.
    const legacy = structuredClone(pair.state);
    legacy.custom[1].name = '편집팀';
    Planner.configure(legacy);
    const ids = Planner.store.state.custom.map((t) => t.id);
    return { errors, ids, restored: removed.state.custom.map((t) => [t.id, t.name]) };
  });
  assert.deepEqual(result.errors, Array(4).fill('duplicate'));
  assert.deepEqual(result.ids, ['custom1', 'custom2']);
  assert.deepEqual(result.restored, [['custom2', '편집팀']]);
});
