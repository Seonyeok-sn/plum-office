// Offline only. No native process, model, or network access.
const test = require('node:test');
const assert = require('node:assert/strict');
const { connect, models } = require('./pipeline.js');
const route = [
  { team: '리서치', model: 'astra', effort: 'high' },
  { team: '마케팅', model: 'sol', effort: 'medium' },
  { team: '사무', model: 'luna', effort: 'low' },
];
const ticks = () => new Promise((resolve) => setImmediate(resolve));
const status = (results) => results.map((s) => s.status);

function mock(keys = Object.keys(models)) {
  const sent = [],
    updates = [],
    ready = [],
    usage = [];
  let receive;
  const reply = (data) => receive({ data });
  const bridge = {
    addEventListener(type, handler) {
      assert.equal(type, 'message');
      receive = handler;
    },
    postMessage(message) {
      if (message.op === 'ping')
        reply({ type: 'ready', available: true, models: [...keys.map((k) => models[k]), 'not-supported'] });
      else sent.push(message);
    },
  };
  const pipe = connect(
    bridge,
    (...args) => ready.push(args),
    (e) => usage.push(e)
  );
  const start = (opts) =>
    pipe.start({
      steps: route,
      makePrompt: (i, previous) => '요청 ' + i + '\n' + previous,
      onUpdate: (i, state) => updates.push([i, state]),
      ...opts,
    });
  return { pipe, start, bridge, sent, ready, updates, reply, usage };
}

test('bridge handshake, strict request fields and sequential passing of earlier results', async () => {
  const { start, ready, sent, reply, updates } = mock();
  await ticks();
  assert.deepEqual(ready, [[true, Object.keys(models)]]);
  const work = start();
  assert.equal(sent.length, 1);
  const { id } = sent[0];
  assert.match(id, /^[0-9a-z-]{1,100}$/);
  assert.deepEqual(sent[0], {
    op: 'start',
    id,
    team: '리서치',
    model: 'gpt-6-astra',
    effort: 'high',
    prompt: '요청 0\n',
  });
  reply({ id: 'wrong-id', type: 'done', text: '다른 답' });
  reply({ id, type: 'started' });
  reply({ id, type: 'progress', message: '작성 중' });
  assert.equal(updates.at(-1)[1].message, '작성 중');
  reply({ id, type: 'done', text: '첫째' });
  reply({ id, type: 'done', text: '중복' });
  await ticks();
  assert.equal(sent[1].prompt, '요청 1\n첫째');
  reply({ id: sent[1].id, type: 'done', text: '둘째' });
  await ticks();
  assert.equal(sent[2].prompt, '요청 2\n첫째\n\n둘째');
  reply({ id: sent[2].id, type: 'done', text: '셋째' });
  const results = await work;
  assert.deepEqual(
    results.map((s) => s.text),
    ['첫째', '둘째', '셋째']
  );
  assert.deepEqual(
    updates.filter(([, s]) => s.status === 'done').map(([i]) => i),
    [0, 1, 2]
  );
});

test('parallel answers are independent and returned in plan order even if one fails', async () => {
  const { start, sent, reply } = mock();
  const work = start({ steps: route.slice(0, 2), parallel: true });
  assert.deepEqual(
    sent.map((m) => m.prompt),
    ['요청 0\n', '요청 1\n']
  );
  reply({ id: sent[1].id, type: 'done', text: 'B' });
  reply({ id: sent[0].id, type: 'error', message: '한도 초과' });
  assert.deepEqual(await work, [
    { status: 'error', error: '한도 초과' },
    { status: 'done', text: 'B' },
  ]);
});

test('cancel preserves earlier results, ignores late replies and skips subsequent calls', async () => {
  const { start, pipe, sent, reply } = mock();
  const work = start();
  assert.equal((await start())[0].status, 'error');
  reply({ id: sent[0].id, type: 'done', text: '완료' });
  await ticks();
  pipe.cancel();
  pipe.cancel();
  assert.deepEqual(sent.slice(2), [{ op: 'cancel', id: sent[1].id }]);
  reply({ id: sent[1].id, type: 'done', text: '늦은 응답' });
  assert.deepEqual(status(await work), ['done', 'canceled', 'skipped']);
  const next = start({ steps: route.slice(0, 2), parallel: true });
  pipe.cancel();
  assert.deepEqual(
    sent.slice(5).map((s) => s.id),
    sent.slice(3, 5).map((s) => s.id)
  );
  assert.deepEqual(status(await next), ['canceled', 'canceled']);
});

test('no execution when disconnected, model unavailable, invalid plan or malformed prompt', async () => {
  let connection;
  const absent = connect(undefined, (...args) => {
    connection = args;
  });
  assert.equal((await absent.start({ steps: route }))[0].status, 'error');
  assert.deepEqual(connection, [false, []]);
  const { start, sent, ready } = mock(['astra']);
  for (const steps of [
    route,
    [{ ...route[0], model: 'neon' }],
    [{ ...route[0], team: '잘못\n됨' }],
    [...route, route[0]],
  ]) {
    assert.equal((await start({ steps }))[0].status, 'error');
  }
  for (const text of ['', 'a'.repeat(48001), 'x\0', null]) {
    assert.equal((await start({ steps: [route[0]], makePrompt: () => text }))[0].status, 'error');
  }
  assert.deepEqual(ready, [[true, ['astra']]]);
  assert.equal(sent.length, 0);
});

test('empty reply, transport failure or prompt exception stops the handoff', async () => {
  const { start, sent, reply, bridge } = mock();
  const work = start();
  reply({ id: sent[0].id, type: 'done', text: '  ' });
  assert.deepEqual(status(await work), ['error', 'skipped', 'skipped']);
  bridge.postMessage = () => {
    throw Error('offline');
  };
  assert.deepEqual(status(await start()), ['error', 'skipped', 'skipped']);
  assert.deepEqual(
    status(
      await start({
        makePrompt() {
          throw Error('invalid');
        },
      })
    ),
    ['error', 'skipped', 'skipped']
  );
  assert.equal(sent.length, 1);
});

test('a failed cancel request reports uncertainty and prevents further stages', async () => {
  const { start, pipe, bridge } = mock();
  const work = start();
  bridge.postMessage = () => {
    throw Error('offline');
  };
  pipe.cancel();
  assert.deepEqual(status(await work), ['error', 'skipped', 'skipped']);
});

test('script exposes the same API on window without CommonJS', () => {
  const window = {};
  const src = require('node:fs').readFileSync(require.resolve('./pipeline.js'), 'utf8');
  require('node:vm').runInNewContext(src, { window });
  assert.equal(typeof window.Pipeline.connect, 'function');
  assert.deepEqual({ ...window.Pipeline.models }, models);
});

test('three distinct tasks run together, the fourth is rejected immediately and never queued', async () => {
  const { start, sent, reply, pipe } = mock();
  const steps = [route[0]];
  assert.equal(pipe.freeSlots, 3);
  const tasks = ['a', 'b', 'c'].map((key) => start({ key, steps }));
  assert.equal(pipe.freeSlots, 0);
  const [rejected] = await start({ key: 'd', steps });
  assert.equal(rejected.status, 'error');
  assert.match(rejected.error, /동시 실행 한도/);
  assert.equal(sent.length, 3);
  for (const i of [2, 0, 1]) reply({ id: sent[i].id, type: 'done', text: String(i) });
  assert.deepEqual(
    (await Promise.all(tasks)).map((r) => r[0].text),
    ['0', '1', '2']
  );
  assert.equal(sent.length, 3);
  assert.equal(pipe.freeSlots, 3);
});

test('a relay reserves one slot and a comparison reserves two until both candidates finish', async () => {
  const { start, sent, reply, pipe } = mock();
  const relay = start({ key: 'relay' });
  assert.equal(pipe.freeSlots, 2);
  const duo = start({ key: 'pair', parallel: true, steps: route.slice(0, 2) });
  assert.equal(pipe.freeSlots, 0);
  reply({ id: sent[1].id, type: 'done', text: 'A' });
  reply({ id: sent[0].id, type: 'done', text: '자료' });
  await ticks();
  assert.equal(pipe.freeSlots, 0);
  assert.equal(sent[3].prompt, '요청 1\n자료');
  pipe.cancel('relay');
  assert.deepEqual(sent.slice(4), [{ op: 'cancel', id: sent[3].id }]);
  assert.deepEqual(status(await relay), ['done', 'canceled', 'skipped']);
  assert.equal(pipe.freeSlots, 1);
  const failed = await start({ key: 'new-pair', parallel: true, steps: route.slice(0, 2) });
  assert.deepEqual(status(failed), ['error', 'error']);
  assert.match(failed[0].error, /2개가 필요/);
  reply({ id: sent[2].id, type: 'done', text: 'B' });
  assert.deepEqual(
    (await duo).map((s) => s.text),
    ['A', 'B']
  );
  assert.equal(sent.length, 5);
  assert.equal(pipe.freeSlots, 3);
});

test('cancel only affects the named task or the legacy key, and task keys can be reused', async () => {
  const { pipe, start, sent, reply } = mock();
  const named = start({ key: 'task', steps: route.slice(0, 2), parallel: true });
  assert.match((await start({ key: 'task' }))[0].error, /진행 중/);
  const legacy = start({ steps: [route[0]] });
  pipe.cancel('missing');
  pipe.cancel('task');
  assert.deepEqual(
    sent.slice(3),
    sent.slice(0, 2).map(({ id }) => ({ op: 'cancel', id }))
  );
  assert.deepEqual(status(await named), ['canceled', 'canceled']);
  const next = start({ key: 'task', steps: [route[1]] });
  pipe.cancel();
  assert.deepEqual(sent.at(-1), { op: 'cancel', id: sent[2].id });
  assert.deepEqual(status(await legacy), ['canceled']);
  reply({ id: sent[0].id, type: 'done', text: '이전 요청의 늦은 답변' });
  reply({ id: sent[5].id, type: 'done', text: '새 답변' });
  assert.equal((await next)[0].text, '새 답변');
  assert.equal(pipe.freeSlots, 3);
});

test('reported availability respects the host limit, including when disconnected', () => {
  const { pipe, reply } = mock();
  const message = { type: 'ready', available: true, models: [models.sol] };
  reply({ ...message, parallel: 1 });
  assert.equal(pipe.freeSlots, 1);
  reply({ ...message, parallel: 9 });
  assert.equal(pipe.freeSlots, 3);
  reply({ ...message, available: false });
  assert.equal(pipe.freeSlots, 0);
  assert.equal(connect(undefined).freeSlots, 0);
});

test('joint work starts two independent reviews then passes both to the final team in plan order', async () => {
  const { start, sent, reply, pipe } = mock();
  const work = start({ key: 'joint', join: true });
  assert.equal(pipe.freeSlots, 1);
  assert.deepEqual(
    sent.map((s) => s.prompt),
    ['요청 0\n', '요청 1\n']
  );
  reply({ id: sent[1].id, type: 'done', text: '두 번째 검토' });
  await ticks();
  assert.equal(sent.length, 2);
  reply({ id: sent[0].id, type: 'done', text: '첫 번째 검토' });
  await ticks();
  assert.equal(sent.length, 3);
  assert.equal(sent[2].prompt, '요청 2\n첫 번째 검토\n\n두 번째 검토');
  assert.equal(pipe.freeSlots, 1);
  reply({ id: sent[2].id, type: 'done', text: '통합 원고' });
  assert.deepEqual(
    (await work).map((s) => s.text),
    ['첫 번째 검토', '두 번째 검토', '통합 원고']
  );
  assert.equal(pipe.freeSlots, 3);
});

test('failed or canceled review skips final generation without losing the other review', async () => {
  for (const type of ['error', 'canceled']) {
    const { start, sent, reply, updates, pipe } = mock();
    const work = start({ key: 'joint', join: true });
    reply({ id: sent[0].id, type });
    reply({ id: sent[1].id, type: 'done', text: '보존할 검토' });
    const results = await work;
    assert.deepEqual(status(results), [type, 'done', 'skipped']);
    assert.equal(results[1].text, '보존할 검토');
    assert.deepEqual(updates.at(-1), [2, results[2]]);
    assert.equal(sent.length, 2);
    assert.equal(pipe.freeSlots, 3);
  }
});

test('joint work cancellation covers both reviewers or the active final team without affecting other tasks', async () => {
  const { start, pipe, sent, reply } = mock();
  const other = start({ key: 'other', steps: route.slice(0, 1) });
  const first = start({ key: 'joint', join: true });
  assert.equal(pipe.freeSlots, 0);
  pipe.cancel('joint');
  assert.deepEqual(
    sent.slice(3),
    sent.slice(1, 3).map(({ id }) => ({ op: 'cancel', id }))
  );
  assert.deepEqual(status(await first), ['canceled', 'canceled', 'skipped']);
  assert.equal(pipe.freeSlots, 2);
  const second = start({ key: 'joint', join: true });
  for (const { id } of sent.slice(5, 7)) reply({ id, type: 'done', text: '검토 완료' });
  await ticks();
  pipe.cancel('joint');
  assert.deepEqual(sent.at(-1), { op: 'cancel', id: sent[7].id });
  assert.deepEqual(status(await second), ['done', 'done', 'canceled']);
  reply({ id: sent[0].id, type: 'done', text: '다른 업무' });
  assert.deepEqual(status(await other), ['done']);
  assert.equal(pipe.freeSlots, 3);
});

test('joint work requires three steps and two free slots before the first call', async () => {
  const { start, pipe, sent } = mock();
  const pair = route.slice(0, 2);
  assert.deepEqual(status(await start({ key: 'joint', join: true, steps: pair })), ['error', 'error']);
  const other = start({ key: 'other', parallel: true, steps: pair });
  const denied = await start({ key: 'joint', join: true });
  assert.deepEqual(status(denied), ['error', 'error', 'error']);
  assert.match(denied[0].error, /2개가 필요/);
  assert.equal(sent.length, 2);
  pipe.cancel('other');
  await other;
  assert.equal(pipe.freeSlots, 3);
});

function graphSteps(...parents) {
  return parents.map((needs, i) => ({ ...route[i % 3], team: '부서 ' + i, needs }));
}
const department = (i) => '지시문 ' + i;

test('eleven departments fan out as soon as their own inputs finish and join in plan order', async () => {
  const { pipe, start, sent, reply, usage } = mock();
  const task = { key: 'work', room: 'workspace', turn: 'shared-turn' };
  const ceo = start({ ...task, steps: [route[0]] });
  reply({ type: 'done', id: sent[0].id, text: '계획' });
  await ceo;
  const steps = graphSteps([], [], [], [1], [1, 3], [0], [2], [4, 5], [3], [7, 8], [6, 9]);
  const answers = [],
    faults = [],
    calls = [];
  const work = pipe.graph({
    ...task,
    steps,
    makePrompt(...args) {
      const [i] = args;
      if (args.length !== 1 || steps[i].needs.some((j) => answers[j]?.status !== 'done')) faults.push(i);
      calls.push(i);
      return department(i);
    },
    onUpdate: (i, state) => (answers[i] = state),
  });
  assert.deepEqual(calls, [0, 1, 2]);
  assert.equal(pipe.freeSlots, 0);
  for (const i of [1, 3, 4, 0, 2, 5, 8, 7, 9, 6, 10]) {
    const msg = sent.find((m) => m.prompt === department(i));
    assert.ok(msg, 'expected stage ' + i + ' to be ready, started ' + calls);
    assert.ok(answers.filter((a) => a?.status === 'running').length <= 3);
    reply({ type: 'done', id: msg.id, text: String(i), usage: { input_tokens: 1 } });
    reply({ type: 'done', id: msg.id, text: '중복' });
    await ticks();
  }
  assert.deepEqual(
    (await work).map((s) => s.text),
    steps.map((_, i) => String(i))
  );
  assert.deepEqual(faults, []);
  assert.equal(new Set(calls).size, 11);
  assert.equal(sent.length, 12);
  assert.equal(usage.length, 24);
  assert.equal(usage.filter((e) => e.status === 'done').length, 12);
  assert.ok(
    usage.every((e) => e.room === task.room && e.turn === task.turn && !('prompt' in e) && !('text' in e))
  );
  assert.equal(pipe.freeSlots, 3);
});

test('graph errors affect descendants only and an invalid prompt never reaches the host', async () => {
  const { pipe, sent, reply } = mock();
  const steps = graphSteps([], [], [0], [1], [2], [3], [3, 4], []);
  const work = pipe.graph({ steps, makePrompt: (i) => (i === 7 ? 'a'.repeat(48001) : department(i)) });
  reply({ id: sent[0].id, type: 'error', message: '오류' });
  reply({ id: sent[1].id, type: 'done', text: '정상' });
  await ticks();
  reply({ id: sent[2].id, type: 'done', text: '정상' });
  await ticks();
  reply({ id: sent[3].id, type: 'done', text: '정상' });
  assert.deepEqual(status(await work), [
    'error',
    'done',
    'skipped',
    'done',
    'skipped',
    'done',
    'skipped',
    'error',
  ]);
  assert.deepEqual(
    sent.map((m) => m.prompt),
    [0, 1, 3, 5].map(department)
  );
  assert.equal(pipe.freeSlots, 3);
});

test('waiting graphs share host slots with legacy runs and each other, and can be canceled before dispatch', async () => {
  const { pipe, sent, reply, start } = mock();
  const legacy = start({ key: 'pair', parallel: true, steps: route.slice(0, 2) });
  const work = pipe.graph({ key: 'go', steps: graphSteps([], [], []), makePrompt: department });
  const queued = pipe.graph({ key: 'later', steps: graphSteps([]), makePrompt: () => '추가' });
  assert.equal(sent.length, 3);
  assert.equal(pipe.freeSlots, 0);
  assert.equal((await start({ key: 'later' }))[0].status, 'error');
  assert.equal(
    (await pipe.graph({ key: 'go', steps: graphSteps([]), makePrompt: department }))[0].status,
    'error'
  );
  pipe.cancel('later');
  assert.deepEqual(status(await queued), ['skipped']);
  assert.equal(sent.length, 3);
  for (const { id } of sent.slice(0, 2)) reply({ id, type: 'done', text: '성공' });
  await legacy;
  await ticks();
  assert.equal(sent.length, 5);
  assert.equal(pipe.freeSlots, 0);
  const follow = pipe.graph({ key: 'later', steps: graphSteps([]), makePrompt: () => '다른 업무' });
  reply({ id: sent[3].id, type: 'done', text: '완료' });
  await ticks();
  assert.equal(sent[5].prompt, '다른 업무');
  pipe.cancel('go');
  assert.deepEqual(status(await work), ['canceled', 'done', 'canceled']);
  assert.equal(pipe.freeSlots, 2);
  assert.deepEqual(
    sent.slice(6).map((m) => m.id),
    [sent[2].id, sent[4].id]
  );
  reply({ id: sent[5].id, type: 'done', text: '종료' });
  assert.deepEqual(status(await follow), ['done']);
  assert.equal(pipe.freeSlots, 3);
});

test('abort stops the active graph, leaves other rooms intact and never replays pending work', async () => {
  const { pipe, sent, reply } = mock();
  const s = new AbortController();
  const opts = { key: 'x', signal: s.signal, steps: graphSteps([], [], [], [], [0]), makePrompt: department };
  const work = pipe.graph(opts);
  s.abort();
  pipe.cancel('x');
  assert.deepEqual(status(await work), ['canceled', 'canceled', 'canceled', 'skipped', 'skipped']);
  assert.deepEqual(
    sent.slice(3),
    sent.slice(0, 3).map(({ id }) => ({ id, op: 'cancel' }))
  );
  assert.deepEqual(status(await pipe.graph(opts)), Array(5).fill('skipped'));
  assert.equal(sent.length, 6);
  reply({ id: sent[0].id, type: 'done', text: '중단 후 응답' });
  assert.equal(pipe.freeSlots, 3);
});

test('graph rejects forward, duplicate or invalid edges, unsupported models and excessive length atomically', async () => {
  const { pipe, sent } = mock();
  for (const parents of [null, '0', 0, [0, 0], [1], [2], [-1], [0.1], ['0'], [NaN]]) {
    const steps = graphSteps([], parents);
    assert.deepEqual(status(await pipe.graph({ steps, makePrompt: department })), ['error', 'error']);
  }
  const steps = graphSteps(...Array(12).fill([]));
  assert.deepEqual(status(await pipe.graph({ steps, makePrompt: department })), Array(12).fill('error'));
  assert.equal((await pipe.graph({ steps: [{ ...route[0], model: 'neon' }] }))[0].status, 'error');
  assert.equal(sent.length, 0);
});
