'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Rooms = require('./rooms.js');
const Dispatch = require('./dispatch.js');

// Local planning only. Neither the app bridge nor any model is invoked.
const steps = (ask) => Dispatch.plan({ ask, mode: 'auto' });
const turn = (ask, doc = '') => ({ ask, doc, steps: steps(ask), answers: [{ status: 'done', text: doc }] });
const task = (id, title, ask, doc = '') => ({ id, title, turns: [turn(ask, doc)], draft: {} });
const orbit = task('orbit', '웹 · 궤도', '궤도 전시 사이트 만들어줘', '<html><title>궤도</title></html>');
const quick = task('quick', '잔업', '미분이 뭐야?', '순간 변화율이에요.');
const route = (ask, items = [orbit, quick], origin = '') => Rooms.suggest(ask, steps(ask), items, origin);
test('Explicit creation separates the local name from the first assignment', () => {
  const testRoom = Rooms.creation('테스트용 채팅방을 생성하고 간단한 작업을 실행해라');
  assert.equal(testRoom.title, '테스트용');
  assert.match(testRoom.work, /환영/);
  assert.equal(Rooms.creation('‘독서 모임’이라는 이름으로 새 채팅방을 생성해 줘').title, '독서 모임');
  assert.equal(Rooms.creation('새 방 만들어 줘').work, '');
  assert.deepEqual(Rooms.creation('새 채팅방을 만들고 3+7을 계산해 줘'), {
    title: '',
    work: '3+7을 계산해 줘',
    starter: false,
  });
  assert.deepEqual(Rooms.creation('바람 대화방 하나 열고 거기에서 전시 페이지 만들어줘'), {
    title: '바람',
    work: '전시 페이지 만들어줘',
    starter: false,
  });
});
test('Questions, quoted commands, third-party actions and negations stay ordinary requests', () => {
  for (const s of [
    '새 채팅방을 만드는 방법을 알려 줘',
    '채팅방을 생성하고 싶어',
    '카카오톡에서 채팅방 만들어줘',
    '슬랙 채팅방을 만들고 초대해 줘',
    '채팅방 만들지 마',
    '“채팅방 만들어 줘”를 영어로 번역해',
    '새 채팅방을 만들고 싶으면 어떻게 해야 해?',
    '글을 번역해 줘.\n테스트용 채팅방을 만들고 요약해 줘',
    '채팅방 생성 버튼을 만들어 줘',
    '새 채팅방을 만들고 작업하라는 문장을 고쳐 줘',
  ])
    assert.equal(Rooms.creation(s), null, s);
});
function expect(r, category, target, useContext) {
  assert.equal(r.target, target, JSON.stringify(r));
  assert.equal(r.category, category);
  assert.equal(r.useContext, useContext);
  assert.ok(r.title && r.reason);
  assert.ok(['high', 'medium', 'low'].includes(r.confidence));
  assert.ok(r.candidates.length <= 3);
  if (target) assert.equal(r.candidates[0].id, target);
  for (const c of r.candidates) assert.ok(c.title && c.id && c.score > 0 && c.score <= 100);
}

test('browser API and category labels match local team assignments', () => {
  const env = { window: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('./rooms'), 'utf8'), env);
  for (const [ask, category] of [
    ['유통기한이랑 소비기한이 뭐가 달라?', '잔업'],
    ['궤도 전시 사이트 만들어줘', '웹'],
    ['앱을 만들어줘', '개발'],
    ['월별 매출 수치를 분석해 줘', '분석'],
    ['독서 모임 아이디어 3개 추천해 줘', '기획'],
    ['미분 원리를 중학생 눈높이로 설명해줘', '공부'],
    ['신제품 소개 뉴스레터를 써줘', '콘텐츠'],
  ]) {
    assert.equal(env.window.Rooms.category(ask, steps(ask)), category);
    expect(route(ask, []), category, '', false);
  }
  assert.equal(route('궤도 전시 사이트 만들어줘', []).title, '웹 · 궤도');
  const titled = '신진 작가 포스터 전시 ‘궤도’의 소개 사이트를 만들어 줘. 모바일 메뉴도 넣어 줘.';
  assert.equal(route(titled, []).title, '웹 · 궤도');
  expect(
    route('궤도 모바일 메뉴도 고쳐줘', [task('named', route(titled, []).title, titled)]),
    '웹',
    'named',
    true
  );
});

test('a project name wins over a reference to this room, isolated questions stay separate', () => {
  expect(route('아까 궤도 사이트 모바일 버튼 하나 넣어 줘', [quick, orbit], 'quick'), '웹', 'orbit', true);
  expect(route('폰에서 메뉴가 가려져', [orbit], 'orbit'), '웹', 'orbit', true);
  expect(route('배경을 검은색으로 바꿔줘', [orbit], 'orbit'), '웹', 'orbit', true);
  const detached = { ...quick, separate: true, id: 'only' };
  expect(route('우주에서 가장 큰 행성이 뭐야?', [detached, quick], 'only'), '잔업', 'quick', false);
});

test('project clues route across rooms and changes of department', () => {
  for (const q of [
    '궤도 모바일 메뉴도 고쳐줘',
    '궤도의 메뉴를 바꿔줘',
    '궤도전시사이트 수정해줘',
    '궤도 뉴스레터 써줘',
  ]) {
    expect(route(q, [quick, orbit], 'quick'), '웹', 'orbit', true);
  }
  expect(route('달빛 카페 홈페이지를 만들어줘', [orbit], 'orbit'), '웹', '', false);
  expect(route('다른 새 사이트 만들어줘', [orbit], 'orbit'), '웹', '', false);
  expect(route('궤도와 별개의 새 프로젝트로 홈페이지 만들어줘', [orbit], 'orbit'), '웹', '', false);
  expect(route('궤도에 새 메뉴를 추가해줘', [orbit]), '웹', 'orbit', true);
  expect(route('모바일 메뉴도 고쳐줘', [orbit], 'orbit'), '웹', 'orbit', true);
  expect(route('고객 피드백을 분석해줘', [orbit], 'orbit'), '분석', '', false);
});

test('current-room reference, empty drafts and sample material', () => {
  expect(route('그거 더 짧게', [quick, orbit], 'orbit'), '웹', 'orbit', true);
  expect(route('그거 더 짧게', [quick, orbit], 'quick'), '잔업', 'quick', true);
  expect(route('이 글의 오타만 고쳐 줘.', [quick, orbit], 'orbit'), '웹', 'orbit', true);
  const newsletter = task(
    'letter',
    '갈피 뉴스레터',
    '고객 피드백을 분석하고 새 기능을 소개하는 뉴스레터를 써 줘.',
    '갈피 소식입니다.'
  );
  expect(route('요점을 세 줄로 요약해 줘.', [newsletter], 'letter'), '콘텐츠', 'letter', true);
  expect(route('이 원고를 교정해 줘.', [newsletter], 'letter'), '콘텐츠', 'letter', true);
  const ignore = [
    { ...orbit, sample: true },
    { ...orbit, id: 'sample2', turns: [{ ...orbit.turns[0], sample: true }] },
    { ...orbit, id: 'empty', turns: [] },
    { id: 'draft', title: '새 업무', draft: { ask: '궤도' }, turns: [] },
    { ...quick, draft: { ask: '궤도 모바일 메뉴 고쳐줘', source: '궤도' } },
  ];
  const r = route('궤도 전시 사이트 만들어줘', ignore, 'orbit');
  expect(r, '웹', '', false);
  assert.deepEqual(r.candidates, []);
});

test('one room for unrelated short questions without sending earlier answers', () => {
  for (const q of ['1마일은 몇 km야?', '내일 뭐 먹을까?', '개봉한 우유 유통기한 얼마나 돼?']) {
    expect(route(q, [orbit, quick], 'orbit'), '잔업', 'quick', false);
  }
  const recent = { ...quick, turns: [...quick.turns, turn('1마일은 몇 km야?', '1.609 km')] };
  expect(route('미분이 뭐야?', [recent]), '잔업', 'quick', false);
  recent.version = 0;
  expect(route('미분이 뭐야?', [recent], 'quick'), '잔업', 'quick', true);
  expect(route('미분이 뭐야?', [recent], 'other'), '잔업', 'quick', false);
});

test('a common project prefix, ambiguous matches or generic work type do not combine projects', () => {
  const samePrefix = task('one', '웹 · Plum Relay', 'Plum Relay 홈페이지 만들어줘');
  expect(route('Plum Steps 사이트 만들어줘', [samePrefix]), '웹', '', false);
  expect(route('PLUM RELAY의 모바일 메뉴 고쳐줘', [samePrefix]), '웹', 'one', true);
  const twins = Array.from({ length: 5 }, (_, i) => ({ ...orbit, id: String(i) }));
  const tied = route('궤도 모바일 메뉴도 고쳐줘', twins);
  expect(tied, '웹', '', false);
  assert.equal(tied.confidence, 'low');
  assert.equal(tied.candidates.length, 3);
  expect(
    route('은하 카페 홈페이지 만들어줘', [task('old', '웹 · 달빛 카페', '달빛 카페 홈페이지 만들어줘')]),
    '웹',
    '',
    false
  );
});

test('renamed rooms, visible headings and recent requests contribute, never attachments or hidden code', () => {
  const cafe = task(
    'cafe',
    '웹 · 카페',
    '카페 홈페이지 만들어줘',
    '<html><title>바다빛 카페</title><script>별하늘</script></html>'
  );
  const other = route('별하늘 사이트 만들어줘', [cafe]);
  assert.deepEqual(other.candidates, []);
  expect(route('바다빛 모바일 메뉴 고쳐줘', [cafe]), '웹', 'cafe', true);
  cafe.turns.push(turn('단풍빛 모바일 메뉴도 수정해 줘'));
  expect(route('단풍빛 웹사이트 수정해줘', [cafe]), '웹', 'cafe', true);
  cafe.title = '빛가람';
  expect(route('빛가람 웹사이트 수정해줘', [cafe]), '웹', 'cafe', true);
});
