'use strict';
// Offline, isolated browser contexts. The fake bridge never starts a native process.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { models } = require('./pipeline.js');
const { launch, entry, root } = require('./tests/browser.cjs');

const ask =
  '바람 도서관의 예약 웹사이트를 만들어 줘. 화면과 검색 설명, 소개 문구, 예약 흐름을 각각 검토해 줘.';
const plan = {
  title: '바람 도서관',
  room: 0,
  category: '웹',
  context: false,
  review: false,
  goal: '바람 도서관 예약용 단일 웹페이지',
  reason: '독립적인 네 분야의 제안을 제품개발팀에 전달해요.',
  steps: [
    {
      skill: '화면 설계',
      model: 'sol',
      effort: 'medium',
      why: '화면 구성 조정',
      brief: '도서관 좌석 선택 화면을 설계해 주세요.',
      needs: [],
    },
    {
      skill: '제목·검색 설명',
      model: 'luna',
      effort: 'low',
      why: '한 줄 요약',
      brief: '예약 안내용 검색 설명을 작성해 주세요.',
      needs: [],
    },
    {
      skill: '첫 화면 카피',
      model: 'sol',
      effort: 'low',
      why: '짧은 카피',
      brief: '도서관을 소개하는 첫 문장을 써 주세요.',
      needs: [],
    },
    {
      skill: '업무 흐름',
      model: 'astra',
      effort: 'medium',
      why: '예약 조건 대조',
      brief: '좌석 예약과 취소 흐름을 검토해 주세요.',
      needs: [],
    },
    {
      skill: '웹 구현',
      model: 'terra',
      effort: 'high',
      why: '복합 화면과 예약 구현',
      brief: '네 부서의 결과를 반영해 HTML 문서를 완성해 주세요.',
      needs: [0, 1, 2, 3],
    },
  ],
};
const replies = {
  디자인팀: '남색 가로 배너와 민트색 좌석표 583',
  SEO팀: '공부할 자리 찾기 164',
  마케팅팀: '나만의 조용한 오후 927',
  자동화팀: '좌석 선택 후 날짜 확인 406',
};

function mockHost(allowed) {
  if (window !== window.top) return;
  const events = new EventTarget();
  const emit = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  const active = new Set(),
    calls = [],
    cancel = [];
  window.fakeOffice = {
    calls,
    cancel,
    active,
    peak: 0,
    done(id, text, usage) {
      active.delete(id);
      emit({ id, type: 'done', text, usage });
    },
  };
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(message) {
      const { op, id } = message;
      if (op === 'ping')
        queueMicrotask(() =>
          emit({
            type: 'ready',
            available: true,
            models: allowed,
            parallel: 3,
            efforts: ['low', 'medium', 'high'],
          })
        );
      if (op === 'start') {
        calls.push(structuredClone(message));
        active.add(id);
        window.fakeOffice.peak = Math.max(active.size, window.fakeOffice.peak);
        queueMicrotask(() => emit({ id, type: 'started' }));
      }
      if (op === 'cancel') {
        active.delete(id);
        cancel.push(id);
        queueMicrotask(() => emit({ id, type: 'canceled' }));
      }
    },
  };
}

async function openOffice(t) {
  const browser = await launch();
  const faults = [];
  t.after(async () => {
    await browser.close();
    assert.deepEqual(faults, []);
  });
  const ctx = await browser.newContext({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 920 },
  });
  await ctx.route(/^https?:/i, (route) => {
    faults.push('unexpected network request');
    return route.abort();
  });
  await ctx.addInitScript(mockHost, Object.values(models));
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => faults.push(e.message));
  const ready = () => page.locator('#status').getByText('Codex 감지').waitFor();
  const calls = () => page.evaluate(() => fakeOffice.calls);
  const expectCalls = async (n) => {
    await page.waitForFunction((n) => fakeOffice.calls.length >= n, n);
    const sent = await calls();
    assert.equal(sent.length, n);
    return sent;
  };
  const finish = ({ id }, text) => page.evaluate(([id, text]) => fakeOffice.done(id, text), [id, text]);
  const idle = () => page.waitForFunction(() => !ui.busy && !fakeOffice.active.size);
  await page.goto(entry);
  await ready();
  const composer = page.locator('#ask');
  await composer.fill(ask);
  assert.deepEqual(await calls(), [], 'typing must not start any model');
  await composer.press('Enter');
  const [ceo] = await expectCalls(1);
  assert.equal(ceo.team, 'CEO');
  assert.equal(ceo.model, models.sol);
  assert.equal(ceo.effort, 'low');
  assert.match(ceo.prompt, /model.*effort/);
  assert.ok(ceo.prompt.includes(ask));
  return { page, ready, calls, expectCalls, finish, idle, ceo };
}

test('CEO assigns five departments, four independent inputs reach the final author, and reload makes no calls', async (t) => {
  const { page, ready, calls, expectCalls, finish, idle, ceo } = await openOffice(t);
  await finish(ceo, JSON.stringify(plan));
  const first = (await expectCalls(4)).slice(1);
  assert.equal(await page.evaluate(() => fakeOffice.active.size), 3);
  assert.ok(first.every((m) => Object.hasOwn(replies, m.team)));
  await finish(first[1], replies[first[1].team]);
  const fourth = (await expectCalls(5)).at(-1);
  assert.equal(await page.evaluate(() => fakeOffice.active.size), 3);
  assert.deepEqual([...first, fourth].map((m) => m.team).sort(), Object.keys(replies).sort());
  assert.ok(
    !fourth.prompt.includes(replies[first[1].team]),
    'no unrelated handoff to a queued independent department'
  );
  for (const msg of [fourth, first[2]]) {
    await finish(msg, replies[msg.team]);
    assert.equal((await calls()).length, 5, 'final author must wait for all four inputs');
  }
  await finish(first[0], replies[first[0].team]);
  const last = (await expectCalls(6)).at(-1);
  assert.equal(last.team, '제품개발팀');
  const sent = await calls();
  for (const [i, name] of ['디자인팀', 'SEO팀', '마케팅팀', '자동화팀', '제품개발팀'].entries()) {
    const m = sent.find((m) => m.team === name);
    const step = plan.steps[i];
    assert.deepEqual([m.model, m.effort], [models[step.model], step.effort]);
    assert.ok(await page.locator('.ceoLog').getByText(step.why, { exact: true }).isVisible());
  }
  assert.match(await page.locator('.ceoLog').innerText(), /추론 높음/);
  for (const value of Object.values(replies))
    assert.ok(last.prompt.includes(value), 'missing department output ' + value);
  const html = '<!doctype html><html lang="ko"><body><h1>바람 도서관 좌석 예약</h1></body></html>';
  await finish(last, html);
  await idle();
  assert.equal(await page.evaluate(() => fakeOffice.peak), 3);
  assert.equal((await calls()).length, 6);
  const saved = () =>
    page.evaluate(() => {
      const r = historyRow();
      return { mode: r.mode, first: r.steps[0].team, doc: r.doc };
    });
  const expected = { mode: 'ceo', first: 'ceo', doc: html };
  assert.deepEqual(await saved(), expected);
  await page.locator('#briefButton').click();
  const summary = page.locator('#brief');
  assert.equal(await summary.locator('[data-brief^="step:"]').count(), 6);
  assert.match(await summary.innerText(), /웹사이트 미리보기/);
  assert.doesNotMatch(await summary.innerText(), /프로젝트 기록|풀 리퀘스트|변경 사항|전체 채팅방/);
  await summary.locator('[data-brief="step:1"]').click();
  const design = await page.locator('#readText').inputValue();
  assert.ok(design.includes(plan.steps[0].why) && design.includes(replies['디자인팀']));
  await page.keyboard.press('Escape');
  await summary.locator('[data-brief="result:0"]').click();
  assert.equal(await summary.isVisible(), false);
  assert.deepEqual(await saved(), expected);
  await page.reload();
  await ready();
  assert.deepEqual(await saved(), expected);
  assert.deepEqual(await calls(), []);
});

test('malformed CEO output cannot trigger employees or a local fallback', async (t) => {
  const { ceo, finish, calls, idle, page } = await openOffice(t);
  await finish(ceo, JSON.stringify(plan).slice(0, -2));
  await idle();
  assert.equal((await calls()).length, 1);
  assert.equal(await page.locator('#ask').isEnabled(), true);
  assert.equal(await page.evaluate(() => historyRow()?.doc || ''), '');
});

test('canceling while the CEO decides suppresses a late valid plan', async (t) => {
  const { ceo, finish, calls, idle, page } = await openOffice(t);
  await page.locator('[data-do="cancel"]:visible').first().click();
  await idle();
  assert.deepEqual(await page.evaluate(() => fakeOffice.cancel), [ceo.id]);
  await finish(ceo, JSON.stringify(plan));
  await idle();
  assert.equal((await calls()).length, 1);
  assert.equal(await page.locator('#ask').isEnabled(), true);
});
const mini = {
  ...plan,
  title: '도서관 안내',
  category: '사무',
  steps: [
    {
      skill: '문서 작성',
      model: 'luna',
      effort: 'low',
      why: '짧은 안내문',
      brief: '도서관의 예약 방법을 한 줄로 써 주세요.',
      needs: [],
    },
  ],
  review: true,
  reviewEffort: 'high',
};
test('CEO can request specialist help and hand the feedback back to the original author once', async (t) => {
  const { page, expectCalls, finish, idle, ceo } = await openOffice(t);
  await finish(ceo, JSON.stringify(mini));
  const worker = (await expectCalls(2))[1];
  await finish(worker, '초안 문장');
  const reviewer = (await expectCalls(3))[2];
  assert.equal(reviewer.team, 'CEO');
  assert.ok(reviewer.prompt.includes('초안 문장'));
  await finish(
    reviewer,
    JSON.stringify({
      pass: false,
      note: '표현을 점검해 주세요.',
      support: '화면 설계',
      supportPick: { model: 'sol', effort: 'low' },
      revision: { model: 'terra', effort: 'medium' },
    })
  );
  const helper = (await expectCalls(4))[3];
  assert.equal(helper.team, '디자인팀');
  assert.deepEqual([reviewer.model, reviewer.effort], [models.sol, 'high']);
  assert.deepEqual([helper.model, helper.effort], [models.sol, 'low']);
  await finish(helper, '지원 결과');
  const last = (await expectCalls(5))[4];
  assert.equal(last.team, worker.team);
  assert.deepEqual([last.model, last.effort], [models.terra, 'medium']);
  for (const text of ['지원 결과', '표현을 점검해 주세요.', '초안 문장'])
    assert.ok(last.prompt.includes(text));
  await finish(last, '최종본');
  await idle();
  assert.deepEqual(
    await page.evaluate(() => [
      historyRow().doc,
      historyRow().revised,
      original(historyRow()),
      fakeOffice.calls.length,
    ]),
    ['최종본', true, '최종본', 5]
  );
});
test('review note does not replace the answer, and a paused follow-up resumes in the same room after reload', async (t) => {
  const { page, ready, calls, expectCalls, finish, idle, ceo } = await openOffice(t);
  await finish(ceo, JSON.stringify(mini));
  await finish((await expectCalls(2))[1], '어서 오세요. 좌석표에서 빈자리를 선택하세요.');
  await finish(
    (await expectCalls(3))[2],
    JSON.stringify({ pass: true, note: '모든 조건을 충족해요.', support: '' })
  );
  await idle();
  const prior = await page.evaluate(() => {
    db.ceo = { pause: true };
    return [current().id, historyRow().doc, original(historyRow())];
  });
  assert.equal(prior[1], prior[2]);
  assert.match(prior[1], /좌석표/);
  await page.fill('#ask', '더 짧게 해줘');
  await page.locator('#ask').press('Enter');
  const second = (await expectCalls(4))[3];
  assert.equal(second.team, 'CEO');
  await finish(second, JSON.stringify({ ...mini, room: 1, context: true, review: false }));
  await idle();
  assert.equal((await calls()).length, 4);
  assert.deepEqual(await page.evaluate(() => [current().id, historyRow().awaiting, historyRow().parent]), [
    prior[0],
    true,
    0,
  ]);
  await page.selectOption('#version', '0');
  assert.equal(await page.isDisabled('#ask'), true);
  assert.equal(await page.isDisabled('#review'), true);
  await page.evaluate(() => {
    draft().ask = 'Blocked in this room';
    Executive.send();
    draft().ask = '';
  });
  assert.equal((await calls()).length, 4);
  await page.selectOption('#version', '1');
  await page.reload();
  await ready();
  assert.deepEqual(await calls(), []);
  await page.locator('[data-do=ceoApprove]:visible').first().click();
  const worker = (await expectCalls(1))[0];
  assert.equal(worker.team, '사무팀');
  assert.ok(worker.prompt.includes(prior[1]));
  await finish(worker, '빈자리를 선택하세요.');
  await idle();
  assert.deepEqual(await page.evaluate(() => [current().id, historyRow().doc]), [
    prior[0],
    '빈자리를 선택하세요.',
  ]);
});
test('invalid model on a future branch prevents all department calls', async (t) => {
  const { page, finish, idle, calls, ceo } = await openOffice(t);
  const bad = structuredClone(plan);
  bad.steps.at(-1).model = 'neon';
  await finish(ceo, JSON.stringify(bad));
  await idle();
  assert.equal((await calls()).length, 1);
  assert.match(await page.evaluate(() => historyRow().issue), /모델/);
});
test('CEO accepts a per-skill pin and still picks effort for this request', async (t) => {
  const { page, finish, idle, calls, ceo, expectCalls } = await openOffice(t);
  await finish(ceo, JSON.stringify({ ...mini, review: false }));
  await finish((await expectCalls(2))[1], '간단한 안내');
  await idle();
  await page.evaluate(() => {
    db.favorites = { 'office/문서 작성': 'terra' };
    db.prefs.office = 'astra';
  });
  await page.fill('#ask', '예약 안내를 새로 작성해 줘.');
  await page.locator('#ask').press('Enter');
  const second = (await expectCalls(3))[2];
  assert.ok(second.prompt.includes('["문서 작성","terra"]'));
  await finish(second, JSON.stringify({ ...mini, review: false }));
  const worker = (await expectCalls(4))[3];
  assert.deepEqual([worker.model, worker.effort], [models.terra, 'low']);
  await finish(worker, '마지막 결과');
  await idle();
  assert.equal((await calls()).length, 4);
  assert.equal(await page.evaluate(() => historyRow().steps[1].fixed), '업무 고정');
});
test('the visible turn meter includes CEO and departments once and opens the selected request', async (t) => {
  const { page, ceo, expectCalls, idle, ready } = await openOffice(t);
  const measured = (call, text) =>
    page.evaluate(
      ([id, text]) =>
        fakeOffice.done(id, text, {
          input_tokens: 1800,
          cached_input_tokens: 1100,
          output_tokens: 200,
          reasoning_output_tokens: 121,
        }),
      [call.id, text]
    );
  await measured(ceo, JSON.stringify({ ...mini, review: false }));
  await measured((await expectCalls(2))[1], '일반 안내');
  await idle();
  const meter = page.locator('[data-do=ceoUsage]');
  assert.match(await meter.innerText(), /2회 · 4.0K/);
  assert.match(await meter.getAttribute('title'), /입력 중 캐시 2,200/);
  await page.reload();
  await ready();
  await meter.click();
  assert.match(await page.locator('.u-room').innerText(), /이 요청/);
  assert.deepEqual(await page.evaluate(() => fakeOffice.calls), []);
});

test('Duplicate excludes prior conversation even after a follow-up and keeps only the explicit reference', async (t) => {
  const { page: p, ceo, finish, expectCalls, idle } = await openOffice(t);
  await finish(ceo, JSON.stringify({ ...mini, review: false }));
  await finish((await expectCalls(2))[1], 'Never-forward-marker');
  await idle();
  await p.click('#controls [data-do=attach]');
  await p.fill('#reference', 'User-supplied context');
  await p.click('[data-do=saveRef]');
  await p.fill('#ask', '앞 대화를 바탕으로 다시 써 주세요.');
  assert.ok(await p.locator('#include').isVisible());
  await p.press('#ask', 'Enter');
  await finish((await expectCalls(3))[2], JSON.stringify({ ...mini, review: false, room: 1, context: true }));
  const author = (await expectCalls(4))[3];
  assert.match(author.prompt, /Never-forward-marker/);
  await finish(author, 'Second result');
  await idle();
  await p.click('[data-do=more]');
  await p.click('[data-do=duplicate]');
  assert.deepEqual(
    await p.evaluate(() => [draft().source, draft().to, availableSteps().input.rooms.length]),
    ['User-supplied context', 'new', 0]
  );
  assert.doesNotMatch(
    await p.evaluate(() => getPrompt(availableSteps(), 0)),
    /Never-forward-marker|Second result/
  );
  await p.fill('#ask', 'One more note');
  await p.press('#ask', 'Enter');
  const prompt = (await expectCalls(5)).at(-1).prompt;
  assert.match(prompt, /User-supplied context/);
  assert.doesNotMatch(prompt, /Never-forward-marker|Second result/);
});
test('An older active room stays in the routing list and a large reference stops before any new charge', async (t) => {
  const { page: p, ceo, finish, expectCalls, idle, calls } = await openOffice(t);
  await finish(ceo, JSON.stringify({ ...mini, review: false }));
  await finish((await expectCalls(2))[1], 'O'.repeat(52000));
  await idle();
  await p.evaluate(() => {
    for (let i = 0; i < 35; i++) {
      const t = makeTask();
      Object.assign(t, { title: 'Other ' + i, named: true, separate: true });
      db.items.unshift(t);
    }
    render();
  });
  await p.fill('#ask', '이걸 줄여 줘.');
  assert.deepEqual(
    await p.evaluate(() => [availableSteps().input.current, availableSteps().input.rooms.length]),
    [1, 24]
  );
  assert.ok(await p.locator('#include').isVisible());
  assert.ok(await p.isDisabled('#review'));
  await p.press('#ask', 'Enter');
  assert.equal((await calls()).length, 2);
  await p.uncheck('#include');
  assert.equal(await p.evaluate(() => availableSteps().input.allowContext), false);
  assert.equal(await p.evaluate(() => availableSteps().input.rooms[0].last), '');
  assert.ok(await p.isEnabled('#review'));
  await p.fill('#ask', '');
  await p.click('[data-do=toSource]');
  await p.fill('#ask', 'Please summarize.');
  assert.ok(await p.isDisabled('#review'));
  assert.match(await p.innerText('#destination'), /45,000/);
  await p.press('#ask', 'Enter');
  assert.equal((await calls()).length, 2);
});

test('Reusing completed branches after a department failure never replays the CEO or an independent author', async (t) => {
  const { page, ceo, finish, expectCalls, calls, idle } = await openOffice(t);
  const compact = { ...plan, steps: [plan.steps[0], plan.steps[1], { ...plan.steps.at(-1), needs: [0, 1] }] };
  await finish(ceo, JSON.stringify(compact));
  const [, a, b] = await expectCalls(3);
  await finish(a, 'keep-marker-516');
  await finish(b, '');
  await idle();
  const id = await page.evaluate(() => historyRow().flowId);
  await page.click('[data-do=resumeRun]');
  assert.equal(await page.locator('#dialog details').count(), 2);
  assert.equal((await calls()).length, 3);
  await page.click('#confirmResume');
  const retry = (await expectCalls(4)).at(-1);
  assert.equal(retry.team, b.team);
  assert.doesNotMatch(retry.prompt, /keep-marker-516/);
  await finish(retry, 'new-marker-209');
  const author = (await expectCalls(5)).at(-1);
  assert.match(author.prompt, /keep-marker-516/);
  assert.match(author.prompt, /new-marker-209/);
  await finish(author, '<!doctype html><html><body>Verified</body></html>');
  await idle();
  assert.match(await page.evaluate(() => historyRow().doc), /Verified/);
  assert.deepEqual(await page.evaluate(() => [historyRow().flowId, historyRow().retries]), [id, 1]);
  assert.equal((await calls()).filter((c) => c.team === 'CEO').length, 1);
});
test('A different room with a pending draft cannot cost a planning call', async (t) => {
  const { page: p, ceo, finish, expectCalls, calls, idle } = await openOffice(t);
  await finish(ceo, JSON.stringify({ ...mini, review: false }));
  await finish((await expectCalls(2)).at(-1), 'First');
  await idle();
  await p.fill('#ask', 'Unsaved work in progress');
  const origin = await p.evaluate(() => current().id);
  await p.click('[data-do=new]');
  await p.fill('#ask', 'Please draft a reply.');
  assert.equal(await p.evaluate(() => availableSteps().input.rooms.length), 0);
  await p.locator('#destination [data-do=route]').click();
  await p.locator('[data-do="target:' + origin + '"]').click();
  assert.ok(await p.isDisabled('#review'));
  assert.match(await p.innerText('#destination'), /초안/);
  await p.press('#ask', 'Enter');
  assert.equal((await calls()).length, 2);
});
