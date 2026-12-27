'use strict';

// A fresh Edge profile uses local files and a simulated host. No account or network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, entry, root, reloadSavedProfile } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');

function mockBridge(allowed) {
  if (window.top !== window) return;
  const events = new EventTarget();
  const emit = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  const calls = [],
    other = [];
  window.testHost = { calls, other, done: (id, text) => emit({ type: 'done', id, text }) };
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', 'auto');
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(message) {
      if (JSON.stringify(message) === '{"op":"locale","lang":"ko"}') return;
      if (message.op === 'ping')
        queueMicrotask(() =>
          emit({
            type: 'ready',
            available: true,
            models: allowed,
            efforts: ['low', 'medium', 'high'],
            parallel: 3,
          })
        );
      else if (message.op === 'start') calls.push(structuredClone(message));
      else other.push(message.op);
    },
  };
}

test('Topic routing keeps related work together, separates projects, and respects explicit room overrides', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 920 },
  });
  const faults = [];
  await ctx.route(/^https?:/i, (route) => {
    faults.push('Unexpected network request');
    return route.abort();
  });
  await ctx.addInitScript(mockBridge, Object.values(models));
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => faults.push(e.message));
  const action = (key) => p.locator('[data-do="' + key + '"]');
  const click = (key) => action(key).click();
  const ask = (text) => p.fill('#ask', text);
  const fresh = async (text) => {
    await click('new');
    await ask(text);
  };
  const destination = () => p.locator('#destination').innerText();
  const changeRoom = () => p.locator('#destination [data-do="route"]').click();
  const selected = () => p.locator('#side .taskrow[aria-current="page"]').getAttribute('data-do');
  const calls = () => p.evaluate(() => window.testHost.calls);
  const finish = ({ id }, text) => p.evaluate(([id, text]) => window.testHost.done(id, text), [id, text]);
  const expectCount = async (n) => {
    await p.waitForFunction((count) => window.testHost.calls.length >= count, n);
    const list = await calls();
    assert.equal(list.length, n);
    return list;
  };
  const showTitle = async (title) => {
    const heading = p.frameLocator('#right iframe').locator('h1');
    assert.equal(await heading.innerText(), title);
  };
  const html = (title) => '<!doctype html><html lang="ko"><body><h1>' + title + '</h1></body></html>';
  const runSite = async (title, request, source, excluded) => {
    const n = (await calls()).length;
    await click('review');
    assert.equal((await calls()).length, n);
    await click('run');
    const [a, b] = (await expectCount(n + 2)).slice(n);
    await finish(a, '제목 아래에 메뉴를 배치합니다.');
    await finish(b, '방문자에게 먼저 전시와 일정을 안내합니다.');
    const last = (await expectCount(n + 3)).at(-1);
    assert.equal(last.team, '제품개발팀');
    for (const { prompt } of [a, b, last]) {
      assert.ok(prompt.includes(request));
      if (source) assert.ok(prompt.includes(source), 'The chosen room must supply the complete prior HTML');
      if (excluded) assert.doesNotMatch(prompt, excluded);
    }
    await finish(last, html(title));
    await showTitle(title);
    return selected();
  };
  const quick = async (question, answer, excluded) => {
    const n = (await calls()).length;
    await click('instant');
    const call = (await expectCount(n + 1)).at(-1);
    assert.equal(call.model, models.luna);
    assert.equal(call.effort, 'low');
    assert.ok(call.prompt.includes(question));
    assert.doesNotMatch(call.prompt, excluded);
    await finish(call, answer);
    assert.equal(await p.locator('#feed article.reading').last().innerText(), answer);
    return selected();
  };

  await p.goto(entry);
  await p.locator('#status').getByText('Codex 감지').waitFor();
  const orbit = '궤도 전시 홈페이지 만들어 줘';
  const mobile = '궤도 모바일 메뉴도 고쳐 줘';
  const cafe = '연두 카페 웹사이트 만들어 줘';
  await fresh(orbit);
  assert.match(await destination(), /새 채팅방/);
  assert.deepEqual(await calls(), []);
  const orbitRoom = await runSite('궤도 초안 572', orbit);
  await fresh(mobile);
  assert.match(await destination(), /이어가기.*궤도/s);
  assert.notEqual(await selected(), orbitRoom, 'A suggestion must not move the user before execution');
  assert.equal(await runSite('궤도 모바일 154', mobile, html('궤도 초안 572')), orbitRoom);
  assert.equal(await p.locator('#version option').count(), 2);
  await click('turns');
  assert.deepEqual(await p.locator('#dialog .roomChoice b').allTextContents(), [mobile, orbit]);
  await p.locator('#dialog [data-do="jump:0"]').click();
  await showTitle('궤도 초안 572');
  await p.selectOption('#version', '1');
  await showTitle('궤도 모바일 154');

  // Start a different project from the composer of the current web room.
  await ask(cafe);
  assert.match(await destination(), /새 채팅방.*연두/s);
  const cafeRoom = await runSite('연두 카페 868', cafe, '', /궤도|572|154/);
  assert.notEqual(cafeRoom, orbitRoom);

  const mile = '1마일은 몇 km야?';
  const planet = '태양계에서 가장 큰 행성은 뭐야?';
  await ask(mile);
  assert.match(await destination(), /새 채팅방.*잔업/s);
  const oddJobs = await quick(mile, '1.609344km예요.', /연두|궤도|868|154/);
  assert.ok(oddJobs !== cafeRoom && oddJobs !== orbitRoom);
  await fresh(planet);
  assert.match(await destination(), /이어가기.*잔업/s);
  assert.doesNotMatch(await destination(), /맥락 포함/);
  assert.equal(await quick(planet, '목성이에요.', /마일|609344|궤도|연두/), oddJobs);
  assert.equal(await p.locator('#version option').count(), 2);

  await ask('아까 궤도 전시 사이트에 모바일 예약 기능을 추가해 줘.');
  assert.match(await destination(), /이어가기.*궤도/s);
  await click('review');
  assert.match(await p.locator('#feed .graph').innerText(), /자동화팀/);
  if (process.env.PLUM_ROOM_PREVIEW) {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(__dirname, 'screens', 'route.png') });
  }
  await changeRoom();
  assert.ok(await p.isChecked('#roomContext'));
  if (process.env.PLUM_ROOM_PREVIEW)
    await p.screenshot({ path: path.join(__dirname, 'screens', 'rooms.png') });
  await p.uncheck('#roomContext');
  assert.doesNotMatch(await destination(), /이전 대화 포함/);
  assert.equal(await p.locator('#office [data-do=reviewsource]').count(), 0);
  assert.equal(await p.evaluate(() => availableSteps().source), '');
  await changeRoom();
  await p.check('#roomContext');
  assert.match(await destination(), /이전 대화 포함/);
  assert.equal((await calls()).length, 11);
  const split = '사과 영어로 뭐야?';
  await ask(split);
  assert.match(await destination(), /이어가기.*잔업/s);
  await changeRoom();
  await click('target:new');
  assert.match(await destination(), /새 채팅방/);
  assert.equal(await selected(), oddJobs);
  const separate = await quick(split, 'Apple이에요.', /마일|목성|태양계|궤도|연두/);
  assert.notEqual(separate, oddJobs);
  assert.equal(await p.locator('#version option').count(), 0);
  await ask('1온스는 몇 g이야?');
  assert.equal(await p.evaluate(() => availableSteps().route.target), oddJobs.split(':')[1]);
  await ask('');
  await click(oddJobs);
  assert.equal(await p.locator('#version option').count(), 2);
  assert.doesNotMatch(await p.locator('#feed').innerText(), /Apple/);
  await click('turns');
  assert.deepEqual(await p.locator('#dialog .roomChoice b').allTextContents(), [planet, mile]);
  await p.locator('#dialog [data-do="close"]').click();

  // Optional classification is a separate, opt-in call. It can see room metadata, not answers.
  const followup = '관람 안내 문구를 다듬어 줘';
  await ask(followup);
  await changeRoom();
  await click('checkRoute');
  const data = JSON.parse(await p.inputValue('#aiData'));
  assert.equal(data.질문, followup);
  const candidate = data.기존채팅.find((t) => t.최근질문 === mobile);
  assert.ok(candidate);
  assert.equal((await calls()).length, 12);
  await p.getByRole('button', { name: '분류 요청 1회' }).click();
  const judge = (await expectCount(13)).at(-1);
  assert.equal(judge.model, models.luna);
  assert.equal(judge.effort, 'low');
  assert.ok(judge.prompt.includes(followup) && judge.prompt.includes(mobile));
  assert.doesNotMatch(judge.prompt, /<html|궤도 모바일 154|연두 카페 868|609344|목성이에요|Apple이에요/);
  await finish(
    judge,
    JSON.stringify({
      room: candidate.번호,
      category: '웹',
      context: true,
      reason: '전시의 안내 문구를 수정합니다.',
      roles: ['사용성 검토', '소개 글'],
    })
  );
  await p.locator('#dialog').waitFor({ state: 'hidden' });
  assert.match(await destination(), /이어가기.*궤도/s);
  assert.equal(await selected(), oddJobs);
  assert.deepEqual(await p.evaluate(() => availableSteps().steps.map((x) => x.team)), [
    'design',
    'marketing',
  ]);
  assert.equal((await calls()).length, 13, 'Classification must not start any work itself');
  assert.deepEqual(await p.evaluate(() => window.testHost.other), []);

  await p.reload();
  await p.locator('#status').getByText('Codex 감지').waitFor();
  assert.equal(await selected(), oddJobs);
  assert.equal(await p.inputValue('#ask'), followup);
  await click(orbitRoom);
  await showTitle('궤도 모바일 154');
  assert.equal(await p.locator('#version option').count(), 2);
  await click(cafeRoom);
  await showTitle('연두 카페 868');
  await click(separate);
  assert.equal(await p.locator('#feed article.reading').last().innerText(), 'Apple이에요.');
  assert.deepEqual(await calls(), []);
  assert.deepEqual(faults, []);
});

test('CEO creates requested rooms locally and sends only the work to the assigned team', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const p = await browser.newPage({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 920 },
  });
  await p.addInitScript(mockBridge, Object.values(models));
  const faults = [];
  p.on('pageerror', (e) => faults.push(e.message));
  p.setDefaultTimeout(10000);
  const ask = p.locator('#ask');
  const submit = async (text) => {
    await ask.fill(text);
    await ask.press('Enter');
  };
  const active = p.locator('#side .taskrow[aria-current="page"]');
  const selected = () => active.getAttribute('data-do');
  const calls = () => p.evaluate(() => window.testHost.calls);
  const reply = async (text) => {
    await p.evaluate((value) => window.testHost.done(window.testHost.calls.at(-1).id, value), text);
    await p.locator('#feed article.reading').filter({ hasText: text }).waitFor();
  };
  const ready = () => p.locator('#status').getByText('Codex 감지').waitFor();
  await p.goto(entry);
  await ready();
  await submit('1마일은 몇 km야?');
  await reply('1.609344km예요.');
  const oddJobs = await selected();
  assert.match(await active.innerText(), /잔업/);
  assert.ok(await p.isChecked('#include'));

  await ask.fill('테스트용 채팅방을 생성하고 간단한 작업을 실행해라');
  assert.equal(await selected(), oddJobs);
  assert.equal((await calls()).length, 1);
  await ask.press('Enter');
  const sent = await calls();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].model, models.luna);
  assert.match(sent[1].prompt, /환영/);
  assert.doesNotMatch(sent[1].prompt, /마일|609344|채팅방을 생성|간단한 작업을 실행/);
  const testRoom = await selected();
  assert.notEqual(testRoom, oddJobs);
  assert.match(await active.innerText(), /테스트용/);
  assert.equal(await p.evaluate(() => current().separate), true);
  assert.equal(await p.evaluate(() => historyRow().parent), null);
  await reply('새로운 대화를 환영해요.');
  await reloadSavedProfile(p);
  await ready();
  assert.equal(await selected(), testRoom);
  assert.match(await p.locator('#feed').innerText(), /새로운 대화를 환영해요/);
  assert.doesNotMatch(await p.locator('#feed').innerText(), /609344/);
  assert.deepEqual(await calls(), []);

  await submit('독서 모임 채팅방 만들어줘');
  const bookRoom = await selected();
  assert.ok(bookRoom !== testRoom && bookRoom !== oddJobs);
  assert.match(await active.innerText(), /독서 모임/);
  assert.equal(await p.evaluate(() => current().turns.length), 0);
  assert.deepEqual(await calls(), []);
  await reloadSavedProfile(p);
  await ready();
  assert.equal(await selected(), bookRoom);
  await submit('1kg은 몇 g이야?');
  assert.equal((await calls()).length, 1);
  assert.doesNotMatch((await calls())[0].prompt, /환영해요|마일|609344/);
  await reply('1000g이에요.');
  assert.equal(await selected(), bookRoom);
  assert.match(await active.innerText(), /독서 모임/);

  await submit('새 채팅방을 만들고 전시 웹사이트 만들어줘');
  await p.locator('#right [data-do="run"]').waitFor();
  assert.equal(await p.locator('#right .planrow').count(), 3);
  assert.match(await p.locator('#right').innerText(), /웹 구현/);
  assert.equal(await selected(), bookRoom, 'Review alone must not create or switch rooms');
  assert.equal((await calls()).length, 1);
  assert.deepEqual(faults, []);
});
