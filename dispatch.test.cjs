'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const D = require('./dispatch.js');
const plan = (ask, extra = {}) => D.plan({ ask, mode: 'auto', ...extra });
test('everyday questions get one low-effort answer, even with a heavy default for office work', () => {
  for (const q of [
    '유통기한과 소비기한이 뭐가 달라?',
    '1마일은 몇 km야?',
    '웹사이트란 뭐야?',
    '계란 유통기한 지났는데 먹어도 돼?',
  ]) {
    const s = plan(q, { prefs: { office: 'astra' } });
    assert.equal(s.length, 1);
    assert.equal(s[0].model, 'luna');
    assert.ok(s[0].quick && s[0].effort === 'low');
  }
});
test('teams depend on the deliverable, not just the project name', () => {
  for (const [q, ids] of [
    ['호텔 객실 예약 웹앱 만들어줘', 'design auto product'],
    ['동아리 홈페이지를 만들어 줘', 'design marketing product'],
    ['SEO를 고려해서 홈페이지를 만들어줘', 'design seo product'],
    ['창업 아이디어의 사업성 평가해 줘', 'research growth expert'],
    ['동아리 모집 캠페인 기획해줘', 'research social marketing'],
  ]) {
    const s = plan(q);
    assert.equal(s.map((x) => x.team).join(' '), ids, q);
    assert.ok(s.every((x) => x.join));
    const r = { steps: s, ask: q, source: '', answers: [{ text: '첫검토' }, { text: '둘째검토' }] };
    assert.doesNotMatch(D.prompt(r, 1), /첫검토/);
    assert.match(D.prompt(r, 2), /첫검토[\s\S]+둘째검토/);
  }
  assert.equal(plan('모바일에서 버튼이 가려져', { webContext: true }).at(-1).skill, '웹 구현');
  assert.equal(plan('그 내용을 뉴스레터로 써 줘', { webContext: true }).at(-1).team, 'marketing');
});
test('optional AI role recommendations must reference known skills for this exact automatic request', () => {
  const ask = '구독 앱의 장단점을 정리해 줘';
  const decision = { ask, roles: ['수치 분석', '위험 점검', '의사결정'] };
  assert.deepEqual(
    plan(ask, { decision }).map((x) => x.team),
    ['research', 'expert', 'expert']
  );
  assert.equal(D.fromRoles({ mode: 'auto', ask: ask + ' 다음 질문', decision }), undefined);
  assert.equal(D.fromRoles({ mode: 'auto', ask, team: 'design', decision }), undefined);
  for (const roles of [
    ['알 수 없는 역할'],
    ['웹 구현'],
    ['일반 질문', '의사결정'],
    ['문서 작성', '문서 작성'],
  ]) {
    assert.equal(D.fromRoles({ ask, mode: 'auto', decision: { ask, roles } }), undefined);
  }
});
