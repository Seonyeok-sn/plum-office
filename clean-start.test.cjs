'use strict';
// An isolated, offline Edge profile. Never open the installed app's profile.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
function oldRoom() {
  const text =
    '# 담당자와 기한\n\n**수빈**　목요일까지\n**도윤**　월요일\n**인쇄소 견적 요청**　담당자와 기한 미정';
  return {
    id: 'notes',
    title: '표지 제작 회의록',
    sample: true,
    kind: 'list',
    draft: { ask: '', source: '', mode: 'auto', team: '', skill: '', include: true, models: [] },
    turns: [
      {
        ask: '회의 메모에서 담당자와 기한만 뽑아 줘.',
        source:
          '수빈은 목요일까지 표지 두 가지를 만들기로 했다. 도윤은 월요일에 설문 결과를 공유한다. 인쇄소에 견적을 요청할 사람은 아직 미정이다.',
        mode: 'auto',
        steps: [
          {
            team: 'office',
            model: 'luna',
            skill: '회의록 정리',
            reason: '메모에 적힌 담당자와 기한만 정리해요.',
          },
        ],
        answers: [{ text, status: 'done' }],
        doc: text,
        sample: true,
      },
    ],
    version: 0,
  };
}

test('Blank home, legacy migration, preserved edits, and deleting the final room', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ offline: true, viewport: { width: 1360, height: 850 } });
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const click = (k) => p.locator('[data-do="' + k + '"]').click();
  const stored = () => p.evaluate(() => structuredClone(db));
  const install = async (items) => {
    await p.evaluate((items) => {
      db = { items, current: 'notes', prefs: { office: 'terra' }, favorites: { '사무/회의록 정리': 'sol' } };
      flush();
    }, items);
    await p.reload();
  };
  const atHome = async () => {
    assert.ok(await p.locator('body.deskHome #ask').isVisible());
    assert.equal(await p.inputValue('#ask'), '');
    assert.equal(await p.locator('#right').isVisible(), false);
    assert.equal(await p.locator('#tool').isVisible(), false);
    assert.deepEqual(
      await p.evaluate(() => [$('feed').clientWidth === $('panels').clientWidth, $('feed').clientHeight > 0]),
      [true, true]
    );
  };
  await p.goto(entry);
  await atHome();
  await p.fill('#ask', '참석자 명단을 정리해 줘.');
  await click('focus:center');
  await p.fill('#ask', '');
  await atHome();
  await p.fill('#ask', '회의록을 정리해 줘.');
  assert.ok(await p.locator('#right').isVisible());
  await click('focus:right');
  await click('expand');
  await p.fill('#ask', '');
  await atHome();
  await click('search');
  assert.equal(await p.locator('#found .taskrow').count(), 0);
  await p.locator('#found [data-do="team:design"]').click();
  assert.equal(await p.locator('#dialog [data-do^="suggest:"]').count(), 0);
  await click('close');
  await p.setViewportSize({ width: 390, height: 810 });
  await atHome();
  await p.fill('#ask', '회의록을 정리해 줘.');
  await click('swap');
  await click('swap');
  await p.fill('#ask', '');
  await atHome();
  await p.setViewportSize({ width: 1360, height: 850 });
  const actual = oldRoom();
  actual.id = 'personal';
  delete actual.sample;
  delete actual.turns[0].sample;
  actual.draft.ask = '추가할 조건을 작성 중';
  await install([oldRoom(), actual]);
  await atHome();
  await p.reload();
  const kept = await stored();
  assert.deepEqual(
    kept.items.find((item) => item.id === 'personal'),
    actual
  );
  assert.equal(kept.items.length, 2);
  assert.ok(kept.items.every((item) => !item.sample && item.id !== 'notes'));
  assert.deepEqual(kept.prefs, { office: 'terra' });
  assert.deepEqual(kept.favorites, { '사무/회의록 정리': 'sol' });
  assert.equal(await p.locator('#side .taskrow').count(), 1);
  await click('open:personal');
  assert.equal(await p.inputValue('#ask'), actual.draft.ask);
  const edited = oldRoom();
  edited.turns[0].doc += '!';
  await install([edited]);
  await p.reload();
  assert.equal((await stored()).items[0].turns[0].doc, edited.turns[0].doc);
  assert.equal((await stored()).items[0].sample, undefined);
  const draft = oldRoom();
  draft.draft.source = '추가 참고 자료';
  draft.draft.ask = '지난 회의록을 수정해 줘.';
  await install([draft]);
  assert.equal(await p.inputValue('#ask'), draft.draft.ask);
  assert.equal((await stored()).items[0].draft.source, draft.draft.source);
  await click('more');
  await click('delete');
  await click('deleteOK');
  await atHome();
  await p.reload();
  await atHome();
  assert.equal(await p.locator('#side .taskrow').count(), 0);
  assert.equal((await stored()).items.length, 1);
  assert.deepEqual(errors, []);
});
