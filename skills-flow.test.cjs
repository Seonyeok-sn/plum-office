'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');
const { mockBridge, connectFixture } = require('./tests/bookshop.cjs');

async function fixture(t, lang = 'ko', native = false) {
  const browser =
    process.env.PLUM_TEST_WEBKIT === '1'
      ? await require('playwright').webkit.launch({ headless: true })
      : await launch(lang);
  t.after(() => browser.close());
  const p = await browser.newPage({
    locale: lang === 'ko' ? 'ko-KR' : 'en-US',
    offline: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 1330, height: 840 },
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  p.setDefaultTimeout(6500);
  if (native)
    await p.addInitScript(
      mockBridge,
      ['luna', 'sol', 'terra', 'sonnet'].map((k) => require('./pipeline.js').models[k])
    );
  await p.goto(entry);
  if (native) {
    await connectFixture(p);
    await p.evaluate(() => {
      db.ceo = { model: 'sol', fast: 'luna', pause: true, roomList: false, limit: 8, review: false };
      const bridge = window.chrome.webview,
        send = bridge.postMessage;
      window.sentPrompts = [];
      bridge.postMessage = (message) => {
        if (message.op === 'start') sentPrompts.push(message.prompt);
        send(message);
      };
    });
  }
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .last()
      .click();
  const option = (key) => p.locator('[data-skill-action="' + key + '"]:visible').last();
  const action = (key) => option(key).click();
  async function add(name = '번역 감수', role = '표현 검토', guide = '고유명사 표를 확인하세요.') {
    await action('add');
    await p.fill('#skillName', name);
    await p.fill('#skillRole', role);
    await p.fill('#skillGuide', guide);
    await action('save');
  }
  return { p, click, action, add, option };
}

for (const lang of ['ko', 'en'])
  test('Search pinned sources and control effective local and personal instructions · ' + lang, async (t) => {
    const { p, click, action, option } = await fixture(t, lang);
    await click('directory');
    assert.equal(await p.locator('#dialog .sk-teams nav button').count(), 11);
    await p.fill('#skillQuery', 'Leonxlnx/taste-skill');
    assert.ok((await p.locator('.sk-result').count()) >= 1);
    await p
      .locator('[data-skill-action^="pick/design/"]')
      .filter({ hasText: lang === 'ko' ? '화면 설계' : 'Interface design' })
      .click();
    const key = 'extra/workspace-layout';
    const prompt = () =>
      p.evaluate(() => {
        const r = {
          ask: 'Build the page',
          source: '',
          mode: 'single',
          steps: [{ team: 'design', skill: '화면 설계', model: 'terra' }],
        };
        return getPrompt(r, 0);
      });
    const guide = await p.evaluate(
      () => Planner.store.community.find((x) => x.id === 'workspace-layout')[LANG]
    );
    assert.equal((await prompt()).split(guide).length, 2);
    await action(key);
    assert.equal(await option(key).getAttribute('aria-checked'), 'false');
    assert.ok(!(await prompt()).includes(guide));
    const note = 'Guide <img src=x onerror="fail()"> & check\\nFollow the editorial brief.'.replace(
      '\\n',
      '\n'
    );
    await action('personal');
    await p.fill('#skillGuide', note);
    await action('save');
    assert.equal((await prompt()).split(note).length, 2);
    assert.equal(await p.locator('#dialog img').count(), 0);
    await action('note');
    assert.ok(!(await prompt()).includes(note));
    await action('note');
    await action('skill');
    assert.ok(await p.isDisabled('#dialog [data-do=pin]'));
    assert.ok(await option(key).isDisabled());
    assert.ok(!(await prompt()).includes(note));
    await p.reload();
    await click('directory');
    assert.equal(await option('skill').getAttribute('aria-checked'), 'false');
    await action('skill');
    await action(key);
    assert.ok((await prompt()).includes(note));
    assert.ok((await prompt()).includes(guide));
    await p.selectOption('#skillFilter', 'personal');
    assert.equal(await p.locator('.sk-result').count(), 1);
    await action('personal');
    p.once('dialog', (d) => d.accept());
    await action('remove');
    assert.ok(!(await prompt()).includes(note));
    await action('clear');
    await p.selectOption('#skillFilter', 'all');
    assert.equal(await p.locator('.sk-result').count(), 58);
    await p.selectOption('#skillFilter', 'community');
    assert.equal(
      await p.locator('.sk-result').count(),
      await p.evaluate(() => new Set(Planner.store.community.map((x) => x.team + x.skill)).size)
    );
    await p.fill('#skillQuery', 'does-not-exist-785');
    assert.equal(await p.locator('.sk-result').count(), 0);
    await action('clear');
    for (const [width, height] of [
      [320, 608],
      [390, 844],
      [685, 620],
      [880, 705],
      [1160, 712],
    ]) {
      await p.setViewportSize({ width, height });
      assert.deepEqual(
        await p.evaluate(() => {
          const dialog = document.querySelector('#dialog');
          return [dialog, ...dialog.querySelectorAll('.modalFoot,.modalBody,.teamInfo,.sk-bar')]
            .filter((x) => x.scrollWidth > x.clientWidth + 1)
            .map((x) => x.className);
        }),
        []
      );
    }
  });

test('Custom team lifecycle, device-local workflows and portable read-only answers', async (t) => {
  const { p, click, action, add } = await fixture(t);
  await click('directory');
  await add('디자인');
  assert.ok(await p.isVisible('#skillStatus.danger'));
  await action('cancel');
  await add();
  assert.equal(await p.innerText('.teamInfo h2'), '번역 감수팀');
  await click('pin');
  await p.fill('#ask', '원고를 감수해 줘.');
  await p.evaluate(() => act('review'));
  assert.ok(await p.evaluate(() => availableSteps().steps.at(-1).team === 'custom1'));
  await click('manual');
  assert.ok(
    (await p.locator('.manual textarea[readonly]').inputValue()).includes('고유명사 표를 확인하세요.')
  );
  await p.fill('#pasted', '원고 검토 완료');
  await click('accept');
  await p.reload();
  assert.equal(await p.evaluate(() => historyRow().doc), '원고 검토 완료');
  const out = await p.evaluate(() => {
    const workflow = {
      name: 'device only',
      steps: [{ team: 'custom1', skill: 'custom1', needs: [], model: 'sol', effort: 'medium' }],
    };
    db.workflows = [{ ...workflow, id: 'test' }];
    flush();
    return {
      json: ArchiveCore.encode([current()]),
      base: ArchiveCore.encode(
        [],
        [{ name: 'other', steps: [{ ...workflow.steps[0], team: 'office', skill: '문서 작성' }] }]
      ),
      workflow,
    };
  });
  assert.ok(!out.json.includes('고유명사 표'));
  const withCustom = JSON.stringify({ ...JSON.parse(out.base), workflows: [out.workflow] });
  assert.deepEqual(
    await p.evaluate(
      ({ json, withCustom }) => {
        const prefs = Planner.store.state,
          good = [];
        for (const target of [null, prefs]) {
          Planner.configure(target);
          const [room] = ArchiveCore.additions(
            ArchiveCore.decode(json),
            [],
            [],
            makeTask,
            crypto.randomUUID.bind(crypto)
          ).rooms;
          good.push(
            room.archive && room.turns[0].steps[0].team === 'local' && room.turns[0].doc === '원고 검토 완료'
          );
          try {
            ArchiveCore.decode(withCustom);
            good.push(false);
          } catch {
            good.push(true);
          }
        }
        return good;
      },
      { json: out.json, withCustom }
    ),
    [true, true, true, true]
  );
  await p.evaluate(() => directory('custom1'));
  await action('edit');
  await p.fill('#skillName', '예약 출판');
  await action('save');
  await action('edit');
  await action('archive');
  assert.ok(!(await p.locator('#side [data-do="team:custom1"]').count()));
  await click('close');
  await click('settings');
  await click('defaults');
  await click('savePrefs');
  await p.reload();
  assert.ok(await p.evaluate(() => team('custom1').archived && !Planner.enabled('custom1', 'custom1')));
  await p.evaluate(() => directory('custom1'));
  await action('restore');
  assert.equal(await p.innerText('.teamInfo h2'), '예약 출판팀');
  assert.ok(
    await p.evaluate(
      () => Planner.enabled('custom1', 'custom1') && db.workflows[0].steps[0].team === 'custom1'
    )
  );
});

test('CEO sees the new role, omits off skills and dispatches only the assigned guide', async (t) => {
  const { p, click, action, add } = await fixture(t, 'en', true);
  await click('directory');
  await action('skill');
  await add('Editorial', 'Backlist and print runs', 'Respect the glossary and check terminology.');
  assert.equal(await p.locator('.teamInfo h2').innerText(), 'Editorial');
  await click('close');
  await p.fill('#ask', 'Please proofread this invitation for our bookshop.');
  await p.press('#ask', 'Enter');
  await p.waitForFunction(() => previewTest.calls.length === 1);
  const menu = await p.evaluate(() => sentPrompts[0]);
  assert.match(menu, /Editorial assignment/);
  assert.match(menu, /Backlist and print runs/);
  assert.doesNotMatch(menu, /Respect the glossary|Interface design/);
  await p.evaluate(() =>
    previewTest.reply(
      0,
      JSON.stringify({
        room: 0,
        title: 'Editorial',
        category: 'Content',
        context: false,
        reason: 'Spelling check',
        goal: 'Review wording',
        review: false,
        steps: [
          {
            skill: 'Editorial assignment',
            model: 'sol',
            brief: 'Check the title.',
            effort: 'low',
            needs: [],
            why: 'Short draft',
          },
        ],
      })
    )
  );
  await p.waitForFunction(() => historyRow()?.awaiting);
  assert.equal(await p.evaluate(() => historyRow().steps[1].team), 'custom1');
  await p.evaluate(() => {
    const old = Planner.store.state;
    Planner.configure(Planner.store.change({ type: 'archive', id: 'custom1', archived: true }).state);
    Executive.approve();
    Planner.configure(old);
  });
  assert.equal(await p.evaluate(() => sentPrompts.length), 1);
  await click('ceoApprove');
  await p.waitForFunction(() => sentPrompts.length === 2);
  assert.equal(
    (await p.evaluate(() => sentPrompts[1])).split('Respect the glossary and check terminology.').length,
    2
  );
  await p.evaluate(() => previewTest.reply(1, 'Invitation proofed.'));
  await p.waitForFunction(() => historyRow()?.doc === 'Invitation proofed.');
  await p.evaluate(() => directory('custom1'));
  await action('edit');
  await action('archive');
  await click('close');
  assert.equal(await p.evaluate(() => previewTest.calls.length), 2);
});

test('Settings conflicts do not change routing, blocked manual actions stay stoppable', async (t) => {
  const { p, click, action } = await fixture(t);
  await click('directory');
  await click('pin');
  await p.fill('#ask', '작은 화면을 검토해 줘.');
  await p.evaluate(() => act('review'));
  await click('manual');
  await p.evaluate(() => {
    const s = historyRow().steps[0];
    Planner.configure(
      Planner.store.change({ type: 'skill', team: s.team, skill: s.skill, enabled: false }).state
    );
    historyRow().paste = 'pending';
    render();
    act('accept');
    act('copyPrompt:0');
  });
  assert.equal(await p.evaluate(() => historyRow().answers[0].status), 'manual');
  assert.equal(await p.locator('.manual textarea').count(), 0);
  await click('stopManual');
  await click('stopOK');
  await p.evaluate(() => directory('office', 0));
  await p.evaluate(() => localStorage.setItem(STORE, JSON.stringify({ ...db, otherWindow: 'keep' })));
  await action('skill');
  assert.ok(await p.isVisible('#skillStatus.danger'));
  assert.ok(
    await p.evaluate(
      () => team('office').skills[0].enabled && JSON.parse(localStorage.getItem(STORE)).otherWindow === 'keep'
    )
  );
});
