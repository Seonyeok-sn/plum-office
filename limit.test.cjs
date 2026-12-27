'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { launch, entry } = require('./tests/browser.cjs');

async function open(t, language) {
  const browser = await launch(language);
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1360, height: 880 } });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await p.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
  await p.goto(entry);
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .last()
      .click();
  const submit = async (mode, ask, ...replies) => {
    await p.selectOption('#mode', mode);
    await p.fill('#ask', ask);
    await click('manual');
    for (const reply of replies) {
      await p.fill('#pasted', reply);
      await click('accept');
    }
  };
  return { p, click, submit };
}

test('Only one explicit whole-result upper bound qualifies, independent of the UI language', async (t) => {
  const { p } = await open(t, 'en');
  const valid = [
    ['안내문을 1,800자 이내로 작성해 줘.', 1800],
    ['공백 포함 150자 이하로 써 줘.', 150],
    ['최대 95글자로 줄여줘.', 95],
    ['다른 설명은 하지 말고 100자 이내로 써 줘.', 100],
    ['글자 제한은 최대 40자', 40],
    ['at most 1,800 characters', 1800],
    ['Write about the book in at most 1,800 characters.', 1800],
    ['Use no more than 12 chars.', 12],
    ['Up to 800 characters.', 800],
    ['Limit to 250 characters.', 250],
    ['Use 10 characters or fewer.', 10],
    ['Maximum of 1 character.', 1],
    ['Limit the entire response to 140 characters.', 140],
    ['Do not exceed 2,000 characters.', 2000],
    ['Include a page title and a button. Use at most 1,800 characters without scripts.', 1800],
    ['Write a version of the description in 150 characters max.', 150],
  ];
  const unclear = [
    '',
    '1,800자',
    '한글로 1,800자 이상',
    '최소 100자',
    '100자 이상 150자 이하',
    '100~150자 이내',
    '200자 이내 또는 300자 이하',
    '200자 이내,100자 이하',
    '도입부만 50자 이내로, 나머지는 자유롭게',
    '150자 이내로 하지 마.',
    '제목 25자 이하, 본문은 별도',
    '각 문단을 250자 이내로',
    '두 가지를 최대 500자씩',
    '100자 이내로 3개',
    '요약문은 공백 제외 200자 이내',
    '최대 -10자',
    '1.5자 이하',
    '10,00자 이하',
    '0자 이내',
    '너무 짧지 않게 500자 이내가 아니라 더 길게',
    '100자 이하라는 뜻이 뭐야?',
    'Write at least 20 characters.',
    'Between 25 and 80 characters max.',
    '80–90 characters max.',
    'Make a headline with at most 50 characters.',
    'Use at most 50 characters each.',
    'Use at most 100 characters for the intro only.',
    'Write the invitation and a separate summary of at most 120 characters.',
    'Write an essay and a blurb of at most 500 characters.',
    'Keep the body at most 1000 characters.',
    'At most 150 characters per section.',
    'At most 250 characters, excluding spaces.',
    'Make two drafts of up to 500 characters.',
    'Title up to 10 characters. Body up to 700 characters.',
    'Use at most 300 characters and no more than 120 words.',
    '1,50 characters max.',
    'Just 300 words.',
    'Up to 1.5 characters.',
    'What does “at most 200 characters” mean?',
  ];
  const cases = [...valid, ...unclear.map((text) => [text, null])];
  const failures = await p.evaluate(
    (rows) => rows.filter(([ask, max]) => requestedCharacterLimit(ask) !== max),
    cases
  );
  assert.deepEqual(failures, []);
});

test('The published bookshop request flags the measured 29-character overrun without trimming HTML', async (t) => {
  const { p, click, submit } = await open(t, 'ko');
  const event = require('./docs/measurements.json').pairs.find((pair) => pair.name === 'event');
  // Keep the public prompt and lengths. The content is a synthetic offline fixture.
  const pageOfLength = (n) => '<html><body>' + '가'.repeat(n - 26) + '</body></html>';
  const reply = pageOfLength(event.b.characters);
  await submit('single', event.request, reply);
  await click('focus:right');
  assert.equal(await p.innerText('#count'), '1,829 / 1,800자 · 29자 초과 · HTML 태그 포함');
  await click('view:edit');
  assert.equal(await p.inputValue('#doc'), reply);
  await p.fill('#doc', pageOfLength(event.a.characters));
  assert.equal(await p.innerText('#count'), '1,387 / 1,800자 · HTML 태그 포함');
});

test('Quick answers count code points, refresh on edit, and preserve the full text after reload', async (t) => {
  const { p, click, submit } = await open(t, 'ko');
  const answer = '📚'.repeat(1799) + '\n가';
  await submit('lite', '1,800자 이내로 책을 소개해 줘.', answer);
  const feed = p.locator('#feed [data-count-turn="0"]');
  assert.equal(await feed.innerText(), '1,801 / 1,800자 · 1자 초과');
  await click('focus:right');
  await click('view:edit');
  assert.equal(await p.inputValue('#doc'), answer);
  assert.equal(await p.getAttribute('#doc', 'aria-describedby'), 'count');
  assert.equal(await p.getAttribute('#count', 'role'), 'status');
  await p.fill('#doc', '📚'.repeat(1800));
  assert.equal(await p.innerText('#count'), '1,800 / 1,800자');
  assert.equal(await p.locator('.overLimit').count(), 0);
  await p.fill('#doc', '👋🏽\ne\u0301 ');
  assert.equal(await p.innerText('#count'), '6 / 1,800자');
  await p.fill('#doc', answer + '강');
  await click('focus:center');
  assert.equal(await feed.innerText(), '1,802 / 1,800자 · 2자 초과');
  await p.reload();
  assert.equal(await feed.innerText(), '1,802 / 1,800자 · 2자 초과');
  assert.equal(await p.evaluate(() => historyRow().doc), answer + '강');
});

test('HTML counts raw markup, retains edits and fits the narrow result panel with an accessible warning', async (t) => {
  const { p, click, submit } = await open(t, 'en');
  const html = '<html><body>📚</body></html>';
  await submit('single', 'Build a website for a local bookshop. Use at most 26 characters.', html);
  await click('focus:right');
  assert.equal(await p.innerText('#count'), '27 / 26 characters · 1 character over · HTML markup included');
  await click('view:edit');
  assert.equal(await p.inputValue('#doc'), html);
  assert.equal(await p.getAttribute('#doc', 'aria-describedby'), 'count');
  await p.setViewportSize({ width: 360, height: 740 });
  // Wait for the responsive toolbar to finish switching before measuring the result.
  await p.locator('#tool [data-do="swap"]').waitFor({ state: 'visible' });
  const doc = p.locator('#doc');
  assert.equal(await doc.isVisible(), true);
  for (const width of [320, 360, 410, 600]) {
    await p.setViewportSize({ width, height: 740 });
    for (const selector of ['#right', '#right .rfoot', '#count']) {
      assert.equal(
        await p.locator(selector).evaluate((e) => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth + 1),
        true,
        selector + ' at ' + width
      );
    }
  }
  const issues = await p.evaluate(async () =>
    (
      await axe.run(document.getElementById('right'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        resultTypes: ['violations'],
      })
    ).violations.map((v) => v.id)
  );
  assert.deepEqual(issues, []);
  await doc.fill('<html><body></body></html>');
  assert.equal(await p.innerText('#count'), '26 / 26 characters · HTML markup included');
  assert.equal(await p.locator('.overLimit').count(), 0);
  await doc.fill(html);
  assert.equal(await p.locator('#count.overLimit').count(), 1);
  assert.equal(await p.isEnabled('[data-do="export"]'), true);
});

test('Comparisons count each draft separately, then the selected or combined result', async (t) => {
  const { p, click, submit } = await open(t, 'en');
  await click('attach');
  await p.fill('#reference', 'A previous instruction said at most 100 characters.');
  await click('saveRef');
  await submit('compare', 'Write a note with at most 4 characters.', '📚ABC', 'Books');
  assert.deepEqual(await p.locator('.comparing .resultLimit').allTextContents(), [
    '4 / 4 characters',
    '5 / 4 characters · 1 character over',
  ]);
  await click('choose:0');
  assert.equal(await p.innerText('#count'), '4 / 4 characters');
  await click('compare');
  await click('mix');
  assert.equal(await p.innerText('#count'), '11 / 4 characters · 7 characters over');
  assert.equal(await p.inputValue('#doc'), '📚ABC\n\nBooks');
});
