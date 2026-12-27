'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const { create } = require('./skill-store.js');
const community = require('./community.js');

function planner(locale) {
  const env = { window: {}, L: (ko, en) => (locale === 'en' ? en : ko) };
  vm.runInNewContext(fs.readFileSync(require.resolve('./planner.js'), 'utf8'), env);
  return structuredClone(env.window.Planner.teams);
}
const base = { ko: planner('ko'), en: planner('en') };
const saved = (store) => JSON.parse(JSON.stringify(store.state));
const open = (state = null, locale = 'ko') => create(base[locale], community, state, locale);
const team = (store, id) => store.teams.find((t) => t.id === id);
const skill = (store, id, name) => team(store, id).skills.find((s) => s.name === name);
const toggle = (store, team, skill, enabled) => store.change({ type: 'skill', team, skill, enabled });
const extra = (store, id, enabled) => store.change({ type: 'community', id, enabled });
const add = { type: 'add', name: '영상 R&D', role: '영상 기획', guide: '장면과 대사를 구분해.' };
const fails = (store, action, message) => assert.throws(() => store.change(action), { message });

test('browser and CommonJS expose the same pure API and leave both catalogs untouched', () => {
  assert.equal(globalThis.PlumSkillStore.create, create);
  const env = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('./skill-store.js'), 'utf8'), env);
  const before = structuredClone(base.ko);
  const browser = env.PlumSkillStore.create(base.ko, community, null, 'ko');
  assert.deepEqual(structuredClone(browser.teams), open().teams);
  browser.change(add);
  assert.deepEqual(base.ko, before);
  assert(!community.some((g) => Object.hasOwn(g, 'enabled')));
});

test('58 base skills and only recommended community guides start enabled in both languages', () => {
  for (const locale of ['ko', 'en']) {
    const store = open(null, locale);
    assert.equal(store.teams.length, 11);
    assert.equal(store.teams.flatMap((t) => t.skills).length, 58);
    assert.equal(store.community.length, 20);
    assert.equal(store.community.filter((g) => g.enabled).length, 11);
    assert.deepEqual(store.state, { v: 1, teams: {}, off: [], community: {}, custom: [] });
    for (const t of base[locale]) {
      assert.equal(team(store, t.id).archived, false);
      assert.equal(team(store, t.id).custom, false);
      for (const s of t.skills) {
        const effective = skill(store, t.id, s.name);
        const additions = community.filter((g) => g.team === t.id && g.skill === s.name && g.recommended);
        assert.equal(effective.baseGuide, s.guide);
        assert.equal(effective.enabled, true);
        assert.equal(effective.guide, [s.guide, ...additions.map((g) => g[locale])].join('\n'));
      }
    }
  }
});

test('every skill can be turned off, including the last skill of a department', () => {
  const initial = open();
  let current = initial;
  for (const t of initial.teams) {
    for (const s of t.skills) {
      current = toggle(current, t.id, s.name, false);
      assert.deepEqual(skill(current, t.id, s.name), { ...s, selected: false, enabled: false, guide: '' });
      assert(s.enabled && s.guide);
    }
  }
  current = open(saved(current), 'en');
  assert.equal(current.state.off.length, 58);
  assert(current.teams.every((t) => t.skills.every((s) => !s.enabled && !s.guide && s.baseGuide)));
  for (const t of current.teams) current = current.change({ type: 'reset', id: t.id });
  assert.deepEqual(current.teams, open(null, 'en').teams);
  assert.deepEqual(initial.state, current.state);
});

test('community text follows its exact target, switch and locale without duplication', () => {
  const initial = open();
  for (const g of community) {
    const enabled = extra(extra(initial, g.id, true), g.id, true);
    const text = skill(enabled, g.team, g.skill).guide;
    assert.equal(text.split(g.ko).length, 2);
    assert(!text.includes(g.source));
    const off = toggle(enabled, g.team, g.skill, false);
    assert.equal(skill(off, g.team, g.skill).guide, '');
    const back = toggle(open(saved(off), 'en'), g.team, g.skill, true);
    const en = skill(back, g.team, g.skill).guide;
    assert(!en.includes(g.ko) && en.includes(g.en));
    const removed = extra(back, g.id, false);
    assert(!skill(removed, g.team, g.skill).guide.includes(g.en));
    assert(!JSON.stringify(removed.state).includes(g.en));
    assert.deepEqual(extra(removed, g.id, g.recommended).state, initial.state);
  }
});

test('built-in edits retain identifiers, survive language changes and reset per team', () => {
  const initial = open();
  const g = community[0];
  const other = community.find((entry) => entry.team !== g.team);
  const edited = initial.change({ type: 'team', id: g.team, name: '출판·편집', role: '책의 편집 방향 결정' });
  assert.deepEqual(team(edited, g.team), {
    ...team(initial, g.team),
    name: '출판·편집',
    role: '책의 편집 방향 결정',
  });
  const otherOff = extra(initial, other.id, false);
  const current = toggle(extra(extra(edited, other.id, false), g.id, false), g.team, g.skill, false);
  const en = open(saved(current), 'en');
  assert.equal(team(en, g.team).name, '출판·편집');
  assert.equal(team(en, g.team).role, '책의 편집 방향 결정');
  assert(!skill(en, g.team, g.skill).enabled);
  const reset = en.change({ type: 'reset', id: g.team });
  assert.deepEqual(reset.state, otherOff.state);
  assert.equal(team(reset, g.team).name, team(initial, g.team).nameEn);
  assert.equal(team(reset, g.team).role, team(open(null, 'en'), g.team).role);
  // Choosing the English name in Korean should remain an explicit edit
  // after switching languages and changing just the role.
  const named = initial.change({
    type: 'team',
    id: 'design',
    name: 'Design',
    role: team(initial, 'design').role,
  });
  const reworded = open(saved(named), 'en').change({
    type: 'team',
    id: 'design',
    name: 'Design',
    role: 'Illustrations',
  });
  assert.equal(team(open(saved(reworded)), 'design').name, 'Design');
});

test('custom IDs stay fixed across rename, locale, archive and restore', () => {
  const created = open().change(add);
  let t = team(created, 'custom1');
  assert(t.custom && !t.archived);
  assert.equal(t.skills.length, 1);
  assert.equal(t.skills[0].name, t.id);
  assert.equal(t.skills[0].guide, add.guide);
  const off = toggle(created, t.id, t.id, false);
  const edited = off.change({
    type: 'team',
    id: t.id,
    name: 'Studio 7',
    role: '기획과 검토',
    guide: '개요\r\n컷 구성',
  });
  const archived = edited.change({ type: 'archive', id: t.id, archived: true });
  const en = open(saved(archived), 'en');
  t = team(en, 'custom1');
  assert(t.archived && !t.skills[0].enabled);
  assert.equal(t.name, 'Studio 7');
  assert.equal(t.nameKo, t.nameEn);
  assert.equal(t.role, '기획과 검토');
  assert.equal(t.skills[0].baseGuide, '개요\n컷 구성');
  assert.equal(t.skills[0].guide, '');
  const second = en.change({ ...add, name: 'Studio 8' });
  assert.equal(team(second, 'custom2').name, 'Studio 8');
  const restored = second.change({ type: 'archive', id: t.id, archived: false });
  assert(!team(restored, t.id).archived && !skill(restored, t.id, t.id).enabled);
  const reset = restored.change({ type: 'reset', id: t.id });
  assert.equal(skill(reset, t.id, t.id).guide, '개요\n컷 구성');
  const hidden = reset.change({ type: 'archive', id: t.id, archived: true });
  assert.equal(skill(hidden, t.id, t.id).guide, '');
  assert.equal(
    skill(hidden.change({ type: 'archive', id: t.id, archived: false }), t.id, t.id).guide,
    '개요\n컷 구성'
  );
  assert.equal(team(created, t.id).name, add.name);
});

test('six current desks include archived departments and reject accidental replacements', () => {
  let store = open();
  for (let n = 1; n <= 6; n++) {
    store = store.change({ ...add, name: '연구 ' + n });
    assert.equal(store.teams.at(-1).id, 'custom' + n);
    store = store.change({ type: 'archive', id: 'custom' + n, archived: true });
  }
  assert.equal(open(saved(store)).teams.length, 17);
  fails(store, add, 'limit');
  fails(store, { type: 'archive', id: 'design', archived: true }, 'invalid');
});

test('v1 team power preserves skill choices and personal instructions across languages and archive', () => {
  const g = community[0];
  const other = team(open(), g.team).skills.find((s) => s.name !== g.skill);
  const legacy = {
    v: 1,
    teams: { [g.team]: { role: '언어별 교정' } },
    community: { [g.id]: !g.recommended },
    off: [[g.team, other.name]],
    personal: [{ team: g.team, skill: g.skill, guide: 'CHECK-22', enabled: true }],
    custom: [{ id: 'custom6', name: add.name, role: add.role, guide: add.guide, archived: false }],
  };
  const power = (store, id, enabled) => store.change({ type: 'power', id, enabled });
  const before = open(legacy);
  assert.deepEqual(saved(before), legacy);
  let current = before;
  for (const t of before.teams) {
    assert(t.powered && !t.removed);
    current = power(current, t.id, false);
    const off = team(current, t.id);
    assert(!off.powered && !off.removed && !off.archived);
    assert(off.skills.every((s) => !s.enabled && !s.guide));
    assert.deepEqual(
      off.skills.map((s) => s.selected),
      t.skills.map((s) => s.enabled)
    );
  }
  assert.deepEqual(saved(before), legacy);
  const paused = open(saved(current), 'en');
  assert(paused.teams.every((t) => !t.powered));
  assert.equal(skill(paused, g.team, g.skill).personal.guide, 'CHECK-22');
  const hidden = paused.change({ type: 'archive', id: 'custom6', archived: true });
  const on = power(hidden, 'custom6', true);
  const custom = team(on, 'custom6');
  assert(custom.powered && custom.archived && !custom.skills[0].enabled && custom.skills[0].selected);
  current = on.change({ type: 'archive', id: 'custom6', archived: false });
  for (const t of current.teams) current = power(current, t.id, true);
  assert.deepEqual(current.state, legacy);
  assert.deepEqual(current.teams, open(legacy, 'en').teams);
  const changed = toggle(paused, g.team, other.name, true);
  assert(skill(changed, g.team, other.name).selected);
  assert(!skill(changed, g.team, other.name).enabled);
  assert(skill(power(changed, g.team, true), g.team, other.name).enabled);
  assert.equal(team(paused.change({ type: 'reset', id: g.team }), g.team).powered, false);
  assert.equal(
    open(legacy)
      .change({ ...add, name: 'Studio' })
      .state.custom.at(-1).id,
    'custom7'
  );
});

test('removing a built-in clears only that team, rejects stale edits and restores localized defaults', () => {
  const g = community[0];
  const id = g.team;
  const other = community.find((item) => item.team !== id);
  const start = extra(open().change(add), other.id, !other.recommended);
  const note = { type: 'personal', team: id, skill: g.skill, enabled: true, guide: 'private-note' };
  const edited = start.change({ type: 'team', id, name: 'Studio', role: 'private-role' }).change(note);
  const paused = toggle(extra(edited, g.id, !g.recommended), id, g.skill, false).change({
    type: 'power',
    id,
    enabled: false,
  });
  const removed = open(saved(paused.change({ type: 'remove', id })), 'en');
  const t = team(removed, id);
  assert(t.removed && !t.custom && !t.archived && !t.powered);
  assert(t.skills.every((s) => !s.selected && !s.enabled && !s.guide && !s.personal));
  assert.deepEqual(
    t.skills.map((s) => s.name),
    team(start, id).skills.map((s) => s.name)
  );
  assert(!JSON.stringify(removed).includes('private-'));
  assert.deepEqual(removed.state, { ...start.state, removed: [id] });
  for (const action of [
    note,
    { type: 'skill', team: id, skill: g.skill, enabled: true },
    { type: 'community', id: g.id, enabled: true },
    { type: 'power', id, enabled: true },
    { type: 'team', id, name: 'Studio', role: 'Copy' },
    { type: 'reset', id },
    { type: 'remove', id },
  ])
    fails(removed, action, 'invalid');
  const restored = removed.change({ type: 'restore', id });
  assert.deepEqual(restored.state, start.state);
  assert.deepEqual(restored.teams, open(saved(start), 'en').teams);
  assert.deepEqual(open(saved(restored)).teams, start.teams);
  fails(restored, { type: 'restore', id }, 'invalid');
});

test('custom removal frees a desk without reusing an ID, guide, paused state or history', () => {
  let current = open();
  for (let i = 1; i <= 6; i++) current = current.change({ ...add, name: 'Desk ' + i, guide: 'secret-' + i });
  for (const n of [1, 7, 8, 9, 10, 11, 12]) {
    const id = 'custom' + n;
    const archived = toggle(current, id, id, false)
      .change({ type: 'archive', id, archived: true })
      .change({ type: 'power', id, enabled: false });
    fails(archived, add, 'limit');
    const deleted = open(saved(archived.change({ type: 'remove', id })), n % 2 ? 'en' : 'ko');
    assert.equal(deleted.state.custom.length, 5);
    assert.deepEqual(deleted.state.retired.at(-1), { id, name: 'Desk 1' });
    assert(!deleted.state.off.some(([key]) => key === id));
    assert(!deleted.state.paused);
    const old = team(deleted, id);
    assert(old.custom && old.removed && !old.archived && !old.powered);
    assert.equal(old.name, 'Desk 1');
    assert.equal(old.role, '');
    assert.equal(old.skills[0].name, id);
    assert(
      !old.skills[0].selected && !old.skills[0].enabled && !old.skills[0].guide && !old.skills[0].baseGuide
    );
    assert(!JSON.stringify(deleted).includes('secret-' + n + '"'));
    for (const action of [
      { type: 'power', id, enabled: true },
      { type: 'skill', team: id, skill: id, enabled: true },
      { type: 'archive', id, archived: false },
      { type: 'restore', id },
      { type: 'remove', id },
      { type: 'reset', id },
    ])
      fails(deleted, action, 'invalid');
    const nextId = Math.max(6, n) + 1;
    current = deleted.change({ ...add, name: 'Desk 1', guide: 'secret-' + nextId });
    assert.equal(current.state.custom.length, 6);
    assert.equal(current.state.custom.at(-1).id, 'custom' + nextId);
    assert.equal(new Set(current.teams.map((t) => t.id)).size, current.teams.length);
    assert.equal(team(current, 'custom' + nextId).skills[0].guide, 'secret-' + nextId);
  }
});

test('untrusted team lifecycle fields cannot hide system roles, alias IDs or resurrect removed notes', () => {
  const g = community[0];
  const raw = {
    v: 1,
    paused: ['ceo', null, {}, 'custom2', g.team, 'custom2'],
    removed: ['constructor', 'custom2', 'ceo', g.team, g.team],
    retired: [
      { id: 'custom2', name: 'Previous', role: 'private', guide: 'private' },
      { id: 'custom2', name: 'Duplicate' },
      { id: 'custom001', name: 'Invalid' },
      { id: 'custom1234567890', name: 'Invalid' },
      { id: 'custom1', name: '<img>' },
      { id: 'design', name: 'Invalid' },
      null,
    ],
    custom: [{ ...add, id: 'custom2' }],
    personal: [{ team: g.team, skill: g.skill, guide: 'private', enabled: true }],
  };
  const store = open(raw);
  assert.deepEqual(store.state, {
    ...open().state,
    removed: [g.team],
    retired: [{ id: 'custom2', name: 'Previous' }],
  });
  assert.equal(team(store, 'custom2').name, 'Previous');
  assert(!JSON.stringify(store).includes('private'));
  for (const action of [
    { type: 'power', id: 'ceo', enabled: false },
    { type: 'power', id: 'office', enabled: 'false' },
    { type: 'power', id: '', enabled: true },
    { type: 'remove', id: 'custom200' },
    { type: 'restore', id: 'ceo' },
  ])
    fails(store, action, 'invalid');
  assert.equal(store.change(add).state.custom[0].id, 'custom3');
});

test('validation errors are actionable and do not mutate earlier snapshots', () => {
  const store = open().change(add);
  const before = saved(store);
  for (const name of [
    null,
    1,
    {},
    '',
    ' ',
    '-&·',
    '가'.repeat(21),
    'QA/PM',
    'R:D',
    "Joe's",
    'A"B',
    '<i>Test</i>',
    '👽',
    'A\u202eB',
    '\u3164',
    'A\nB',
    'A\\B',
  ]) {
    fails(store, { ...add, name }, 'name');
  }
  for (const name of ['CEO', 'Design', '디자인', '디자인팀', 'ＤＥＳＩＧＮ', '영상 r&d'])
    fails(store, { ...add, name }, 'duplicate');
  for (const role of [false, '\n', '기획\n정리', '나'.repeat(121)])
    fails(store, { ...add, name: '새 부서', role }, 'role');
  for (const guide of [null, '', '  ', '안녕\0', '다'.repeat(801)])
    fails(store, { ...add, name: '새 부서', guide }, 'guide');
  for (const action of [
    null,
    {},
    { type: 'del' },
    { type: 'reset', id: 'ceo' },
    { type: 'team', id: '__proto__' },
    { type: 'skill', team: 'office', skill: '화면 설계', enabled: false },
    { type: 'skill', team: 'design', skill: '화면 설계', enabled: 'true' },
    { type: 'community', id: 'constructor', enabled: true },
    { type: 'community', id: community[0].id, enabled: 0 },
    { type: 'archive', id: 'custom1', archived: null },
  ])
    fails(store, action, 'invalid');
  assert.deepEqual(store.state, before);
  const retry = store.change({
    ...add,
    name: '가'.repeat(20),
    role: '나'.repeat(120),
    guide: '다'.repeat(800),
  });
  assert.equal(team(retry, 'custom2').skills[0].guide.length, 800);
});

test('untrusted saved fields cannot replace bundled guide text or inject teams and keys', () => {
  const initial = open();
  const g = community[0];
  const raw = JSON.parse('{"v":1,"teams":{"__proto__":{"hijack":true}},"community":{"constructor":true}}');
  raw.teams[g.team] = { name: '<video>', role: '기능 검토', skills: [{ name: g.skill, guide: 'invalid' }] };
  raw.community[g.id] = 'false';
  raw.off = [false, [g.team], [g.team, 'missing'], ['unknown', g.skill]];
  raw.custom = [
    null,
    { ...add, id: 'prototype' },
    { ...add, id: 'custom1', name: 'Design' },
    { ...add, id: 'custom2', guide: null },
  ];
  const restored = open(raw);
  assert.equal(restored.teams.length, 11);
  assert.deepEqual(skill(restored, g.team, g.skill), skill(initial, g.team, g.skill));
  assert.deepEqual(restored.state.teams, { [g.team]: { role: '기능 검토' } });
  assert.equal({}.hijack, undefined);
  assert.deepEqual(open(saved(restored)).state, restored.state);
  for (const corrupt of [
    false,
    [],
    { v: 2, custom: [add] },
    { v: 1, custom: 'text', off: {}, community: 1 },
  ]) {
    assert.deepEqual(open(corrupt).state, initial.state);
  }
});

test('personal instructions can be edited, paused, deleted and reset per team', () => {
  const start = open();
  const g = community[0];
  const item = (store) => skill(store, g.team, g.skill);
  const action = {
    type: 'personal',
    team: g.team,
    skill: g.skill,
    guide: '요약을 먼저 써.\r\n세 문장 이내로.',
    enabled: true,
  };
  const custom = start.change(action);
  const normalized = '요약을 먼저 써.\n세 문장 이내로.';
  assert.equal(item(start).personal, undefined);
  assert.deepEqual(item(custom).personal, { guide: normalized, enabled: true });
  assert.equal(item(custom).guide, [item(start).baseGuide, g.ko, normalized].join('\n'));
  assert.deepEqual(custom.state.personal, [
    { team: g.team, skill: g.skill, guide: normalized, enabled: true },
  ]);
  const changed = custom.change({ ...action, guide: '기준을 두 가지 제시해.' });
  assert.equal(changed.state.personal.length, 1);
  assert.equal(item(changed).guide, item(start).guide + '\n기준을 두 가지 제시해.');
  const en = open(saved(changed), 'en');
  assert.equal(item(en).guide, [item(en).baseGuide, g.en, '기준을 두 가지 제시해.'].join('\n'));
  const paused = custom.change({ ...action, enabled: false });
  assert.equal(item(paused).guide, item(start).guide);
  assert.deepEqual(item(open(saved(paused))).personal, { guide: normalized, enabled: false });
  const noCommunity = extra(paused.change(action), g.id, false);
  assert.equal(item(noCommunity).guide, item(start).baseGuide + '\n' + normalized);
  const muted = toggle(noCommunity, g.team, g.skill, false);
  assert.equal(item(muted).guide, '');
  assert.equal(item(muted).personal.enabled, true);
  assert.equal(item(toggle(open(saved(muted)), g.team, g.skill, true)).guide, item(noCommunity).guide);
  const cleared = custom.change({ ...action, guide: '' });
  assert(!Object.hasOwn(cleared.state, 'personal'));
  assert.deepEqual(cleared.state, start.state);
  assert.deepEqual(item(cleared), item(start));
  const other = community.find((entry) => entry.team !== g.team);
  const both = custom.change({ ...action, team: other.team, skill: other.skill });
  const reset = both.change({ type: 'reset', id: g.team });
  assert.deepEqual(item(reset), item(start));
  assert.equal(reset.state.personal.length, 1);
  assert.equal(reset.state.personal[0].team, other.team);
  assert.equal(skill(reset, other.team, other.skill).personal.guide, normalized);
});

test('personal settings are scoped to known built-in skills, bounded and validated on reload', () => {
  const store = open().change(add);
  const g = community[0];
  const action = { type: 'personal', team: g.team, skill: g.skill, guide: '가'.repeat(800), enabled: true };
  const savedNote = store.change(action);
  assert.equal(skill(savedNote, g.team, g.skill).personal.guide.length, 800);
  for (const guide of [null, 123, ' ', '\u202e', '가'.repeat(801)])
    fails(savedNote, { ...action, guide }, 'guide');
  for (const overrides of [
    { team: 'custom1', skill: 'custom1' },
    { team: 'ceo' },
    { skill: 'unknown' },
    { enabled: 1 },
  ]) {
    fails(savedNote, { ...action, ...overrides }, 'invalid');
  }
  const raw = saved(savedNote);
  raw.personal.push(
    null,
    { ...action, team: 'custom1', skill: 'custom1' },
    { ...action, guide: 'broken', enabled: 0 },
    { ...action, guide: 'x'.repeat(801) }
  );
  assert.deepEqual(open(raw).state, savedNote.state);
  assert(!JSON.stringify(raw).includes(g.ko));
});

test('planner rebuilds localized prompts after an edit without changing saved skill keys', () => {
  for (const locale of ['ko', 'en']) {
    const env = vm.createContext({ window: {}, L: (ko, en) => (locale === 'ko' ? ko : en) });
    for (const component of ['skill-store', 'community', 'planner']) {
      vm.runInContext(fs.readFileSync(require.resolve('./' + component + '.js'), 'utf8'), env);
    }
    const planner = env.window.Planner;
    const g = community[0];
    const note = { type: 'personal', team: g.team, skill: g.skill, guide: 'CHECKPOINT-902', enabled: true };
    const assignment = { team: g.team, skill: g.skill };
    const prompt = () => planner.prompt('Request', '', [assignment], 0);
    const first = planner.store.change(note).change(add);
    planner.configure(saved(first));
    assert.equal(prompt().split(note.guide).length, 2);
    assert.equal(prompt().split(g[locale]).length, 2);
    const custom = planner.plan('Request', { mode: 'single', team: 'custom1', skill: 'custom1' });
    assert.equal(custom[0].team, 'custom1');
    assert.equal(custom[0].skill, 'custom1');
    assert(planner.prompt('Request', '', custom, 0).includes(add.guide));
    planner.configure(saved(planner.store.change({ ...note, enabled: false })));
    assert(!prompt().includes(note.guide));
    assert(prompt().includes(g[locale]));
    planner.configure(saved(planner.store.change({ type: 'archive', id: 'custom1', archived: true })));
    assert(!planner.activeTeams().some((t) => t.id === 'custom1'));
    assert(planner.blocked(custom));
    const replacement = planner.store
      .change({ type: 'remove', id: 'custom1' })
      .change({ ...add, guide: 'Different assignment' });
    planner.configure(saved(replacement));
    assert(planner.blocked(custom));
    assert.equal(planner.skillKey('custom1'), 'custom1');
    assert(planner.skillLabel('custom1').includes(add.name));
    assert.deepEqual(
      [...planner.activeTeams()].filter((t) => t.custom).map((t) => t.id),
      ['custom2']
    );
    planner.configure(saved(planner.store.change({ type: 'power', id: g.team, enabled: false })));
    assert(planner.blocked([assignment]));
    planner.configure(saved(planner.store.change({ type: 'power', id: g.team, enabled: true })));
    assert(!planner.blocked([assignment]));
    planner.configure(saved(toggle(planner.store, g.team, g.skill, false)));
    assert(planner.blocked([assignment]));
    planner.configure(null);
    assert(!planner.blocked([assignment]));
    assert(!prompt().includes(note.guide));
  }
});

test('a full profile round-trips in both languages without copying the catalogs', () => {
  let store = open();
  for (const t of store.teams) {
    for (const s of t.skills) {
      store = store.change({
        type: 'personal',
        team: t.id,
        skill: s.name,
        guide: '기'.repeat(800),
        enabled: true,
      });
    }
  }
  for (let i = 0; i < 6; i++) store = store.change({ ...add, name: '부서 ' + i, guide: '문'.repeat(800) });
  for (const t of store.teams) for (const s of t.skills) store = toggle(store, t.id, s.name, false);
  const raw = saved(store);
  assert.equal(raw.off.length, 64);
  assert.equal(raw.personal.length, 58);
  assert.equal(raw.custom.length, 6);
  assert.deepEqual(open(raw, 'en').state, raw);
  assert.deepEqual(open(raw).teams, store.teams);
  const json = JSON.stringify(raw);
  assert(!community.some((g) => json.includes(g.en) || json.includes(g.ko) || json.includes(g.digest)));
  assert(!base.ko.some((t) => t.skills.some((s) => json.includes(s.guide))));
});
