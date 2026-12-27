'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');

function summaryHost(available) {
  const events = new EventTarget(),
    calls = [];
  const emit = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  window.projectCalls = calls;
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', 'auto');
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(data) {
      const { op, id } = data;
      calls.push(data);
      if (op === 'ping')
        queueMicrotask(() => emit({ type: 'ready', available: true, models: available, parallel: 3 }));
      if (op === 'projectFacts')
        queueMicrotask(() =>
          emit({
            type: 'projectFacts',
            id,
            data: {
              status: 'ok',
              project: '작업실',
              schedules: [{ name: '작업실 점검', when: '매시간' }],
              git: { branch: 'main', total: 1, changes: [{ code: 'M', path: 'work.txt' }] },
              prs: Array.from({ length: 9 }, (_, i) => ({
                repo: 'example/project',
                number: i + 1,
                status: 'OPEN',
                checked: '2026-01-01',
                url: 'https://github.com/example/project/pull/' + (i + 1),
              })),
            },
          })
        );
      if (op === 'start')
        setTimeout(
          () =>
            emit({
              type: 'done',
              id,
              text: '1.609344 km',
              usage: { input_tokens: 133, output_tokens: 7, cached_input_tokens: 0 },
            }),
          25
        );
    },
  };
}

test('Summary follows only the selected request, never queries the project, and isolates drafts', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 900 },
  });
  await page.addInitScript(summaryHost, Object.values(models));
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(5000);
  await page.goto(entry);
  const button = page.locator('#briefButton'),
    panel = page.locator('#brief');
  const item = (name) => panel.locator('[data-brief="' + name + '"]');
  const calls = (op) => page.evaluate((op) => projectCalls.filter((x) => x.op === op), op);
  assert.equal((await calls('projectFacts')).length, 0);
  await button.click();
  assert.equal(await button.getAttribute('aria-expanded'), 'true');
  assert.equal((await calls('projectFacts')).length, 0);
  assert.doesNotMatch(
    await panel.innerText(),
    /매시간|작업실 점검|전체 채팅방|변경 사항|풀 리퀘스트|예약|프로젝트 기록/
  );
  assert.equal(await panel.locator('[data-brief=reload]').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  const ask = page.locator('#ask');
  await ask.fill('1마일은 몇 km야?');
  await ask.press('Enter');
  await page.locator('#feed article.reading').waitFor();
  assert.doesNotMatch((await calls('start'))[0].prompt, /작업실 점검|work\.txt/);
  await page.evaluate(() => {
    Object.assign(historyRow(), { source: '수업 자료 원문', filename: '노트.txt' });
  });
  await button.click();
  await item('usage').waitFor();
  assert.match(await item('usage').innerText(), /140 토큰/);
  await item('usage').click();
  await page.locator('#meter[open]').waitFor();
  assert.match(await page.locator('#meter').innerText(), /이 요청/);
  await page.keyboard.press('Escape');
  await item('step:0').click();
  assert.match(await page.locator('#readText').inputValue(), /1\.609344 km/);
  await page.keyboard.press('Escape');
  await item('source:0').click();
  assert.equal(await page.locator('#readText').inputValue(), '수업 자료 원문');
  await page.keyboard.press('Escape');
  await item('result:0').click();
  assert.equal(await panel.isVisible(), false);
  assert.equal(await page.evaluate(() => historyRow().doc), '1.609344 km');
  await page.evaluate(() => {
    const t = current(),
      r = historyRow();
    t.turns.push({
      ...r,
      ask: '다른 요청',
      doc: '두 번째 결과',
      flowId: 'other-turn',
      filename: '다른 자료',
      source: '다른 원문',
    });
    openTask(t, 0);
  });
  await button.click();
  assert.equal(await panel.locator('[data-brief^="result:"]').count(), 1);
  assert.doesNotMatch(await panel.innerText(), /다른 요청|다른 자료/);
  await page.evaluate(() => openTask(current(), 1));
  await panel.getByText('다른 자료', { exact: true }).waitFor();
  assert.doesNotMatch(await panel.innerText(), /노트\.txt|1마일|140 토큰/);
  await item('source:0').click();
  assert.equal(await page.locator('#readText').inputValue(), '다른 원문');
  await page.keyboard.press('Escape');
  await page.evaluate(() =>
    populate({ ask: '검토 전 초안', filename: '초안 자료', source: '초안 내용' }, true)
  );
  await panel.getByText('초안 자료', { exact: true }).waitFor();
  assert.doesNotMatch(await panel.innerText(), /다른 요청|다른 자료|노트\.txt|1마일|140 토큰/);
  assert.equal(await item('result:0').count(), 0);
  assert.equal(await item('step:0').count(), 0);
  await page.evaluate(() => act('back'));
  await panel.getByText('다른 자료', { exact: true }).waitFor();
  await page.evaluate(() => create());
  await panel.locator('.brief-empty').waitFor();
  assert.doesNotMatch(await panel.innerText(), /다른 요청|다른 자료|노트\.txt|전체 채팅방|1마일|140 토큰/);
  assert.equal(await item('result:0').count(), 0);
  await item('close').click();
  await page.setViewportSize({ width: 840, height: 730 });
  await button.click();
  await item('close').click();
  assert.equal(await panel.isVisible(), false);
  assert.equal((await calls('start')).length, 1);
  assert.equal((await calls('projectFacts')).length, 0);
  assert.equal((await calls('openPull')).length, 0);
  assert.deepEqual(errors, []);
});
