'use strict';

// Exercise both renderer locales offline. No desktop app, storage or model connection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createContext, runInContext } = require('node:vm');
const crypto = require('node:crypto');

function runtime(lang) {
  const ctx = createContext({
    window: {},
    crypto,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    console,
    L: (ko, en) => (lang === 'en' ? en : ko),
    LANG: lang,
  });
  for (const file of ['planner', 'pipeline', 'director', 'dispatch', 'rooms']) {
    runInContext(readFileSync(require.resolve('./' + file + '.js'), 'utf8'), ctx, { filename: file + '.js' });
  }
  return ctx.window;
}
const { Planner, Pipeline, Director, Dispatch, Rooms } = runtime('en');
const ko = runtime('ko');
const plain = (value) => JSON.parse(JSON.stringify(value));
const auto = (ask, options = {}) => Dispatch.plan({ ask, mode: 'auto', ...options });
const teams = (steps) => Array.from(steps, (s) => s.team);
const english = (value) => assert.doesNotMatch(value, /[가-힣]/);
const step = (skill, needs = [], model = 'sol') => ({
  skill,
  needs,
  model,
  effort: 'medium',
  brief: 'Complete this task.',
});
const plan = (extra = {}) =>
  JSON.stringify({
    title: 'Orbit',
    room: 0,
    context: false,
    category: 'Web',
    reason: 'Combine design and copy.',
    goal: 'A website for Orbit.',
    review: true,
    reviewEffort: 'high',
    steps: [step('Interface design'), step('Landing page copy'), step('Build a website', [0, 1], 'terra')],
    ...extra,
  });
const rooms = [
  { title: 'Orbit', category: '웹', last: 'Current request', doc: 'private-draft' },
  { title: 'Vega', category: 'Web', last: 'private-question', id: 'private-id' },
];

test('all teams and guides localize while saved skill and category IDs survive round trips', () => {
  const menu = Director.prompt({ ask: 'Prepare an outline.' });
  english(menu);
  assert.equal(Planner.teams.length, 11);
  const labels = new Set();
  for (const [i, t] of Planner.teams.entries()) {
    assert.equal(t.name, t.nameEn);
    assert.equal(ko.Planner.teams[i].name, t.nameKo);
    english([t.name, t.owner, t.role].join(' '));
    for (const { name, guide } of t.skills) {
      const label = Planner.skillLabel(name);
      english(label + ' ' + guide);
      labels.add(label);
      assert.ok(menu.includes(label), label);
      assert.equal(ko.Planner.skillLabel(label), name);
      assert.equal(Planner.skillKey(label.toUpperCase()), name);
      const route = Planner.plan('Work on this.', { mode: 'single', team: t.id, skill: label });
      assert.equal(route[0].skill, name);
      english(Planner.prompt('Work on this.', '', route, 0));
    }
  }
  assert.equal(labels.size, 58);
  for (const key of Planner.categories)
    assert.equal(ko.Planner.categoryLabel(Planner.categoryLabel(key)), key);
  assert.equal(Planner.skillLabel('Custom name'), 'Custom name');
  assert.equal(Planner.categoryKey('toString'), 'toString');
});

test('English requests route to every department even with a Korean interface', () => {
  const examples = [
    ['Review our website for accessibility.', 'design'],
    ['Analyze customer feedback.', 'research'],
    ['Draft an email about office hours.', 'office'],
    ['Group these SEO keywords.', 'seo'],
    ['Write a newsletter.', 'marketing'],
    ['Set a Google Ads budget.', 'ads'],
    ['Draft an Instagram post.', 'social'],
    ['Generate unit tests for this code.', 'auto'],
    ['Analyze our pricing.', 'growth'],
    ['Compare three versions.', 'expert'],
    ['Build a website for Orbit.', 'product'],
  ];
  for (const [ask, id] of examples) {
    const [result] = Planner.plan(ask, { mode: 'single' });
    const [other] = ko.Planner.plan(ask, { mode: 'single' });
    assert.equal(result.team, id, ask);
    assert.equal(result.skill, other.skill);
    english(result.reason);
  }
  const [quick] = auto('What is SEO?', { prefs: { office: 'astra' } });
  assert.deepEqual([quick.quick, quick.model, quick.effort], [true, 'luna', 'low']);
  assert.equal(auto('브랜드 소개 홈페이지를 만들어줘').at(-1).skill, '웹 구현');
  assert.equal(auto('Translate "감사합니다" into English.')[0].skill, '번역·교정');
  assert.equal(Planner.skillLabel(auto('Help me study French.')[0].skill), 'Explain a concept');
  assert.equal(Planner.skillLabel(auto('Create a migration plan for a website.')[0].skill), 'Scheduling');
  assert.equal(Rooms.category('Make a study plan.', auto('Make a study plan.')), '공부');
});

test('deliverables, website edits and simple questions stay distinct', () => {
  const ask = 'Build an SEO-friendly website for Orbit.';
  const steps = auto(ask);
  assert.deepEqual(teams(steps), ['design', 'seo', 'product']);
  assert.deepEqual(teams(auto('Build a booking website.')), ['design', 'auto', 'product']);
  assert.deepEqual(teams(auto('Create a game.')), ['design', 'auto', 'product']);
  assert.deepEqual(teams(auto('Create a website with copy for our bakery.')), [
    'design',
    'marketing',
    'product',
  ]);
  assert.deepEqual(teams(auto('Review the website design.')), ['design']);
  assert.deepEqual(teams(auto('Draft a report on our website design.')), ['office']);
  for (const q of [
    'How can I build a website?',
    'Write website copy only.',
    'Create a logo for a website.',
    'Explain how to build a website.',
    'Translate "Build a website".',
    'Design an app icon.',
  ]) {
    assert.equal(auto(q).length, 1, q);
    assert.ok(!auto(q)[0].web, q);
  }
  const row = { ask, steps, answers: [{ text: 'design-outline' }, { text: 'seo-outline' }] };
  const prompts = steps.map((s, i) => Dispatch.prompt(row, i));
  english(prompts.join('\n'));
  assert.doesNotMatch(prompts[1], /design-outline/);
  assert.match(prompts[2], /design-outline[\s\S]*seo-outline/);
  assert.match(prompts[2], /<!doctype html>/);
  assert.ok(auto('Add a button.', { webContext: true }).at(-1).web);
  assert.ok(!auto('Write an email.', { webContext: true }).at(-1).web);
});

test('instructions inside a translation or summary never trigger a second team or higher effort', () => {
  for (const ask of [
    'Translate "Analyze customer data" into German.',
    'Translate: Write a newsletter and then verify it.',
    'Translate “Write a report and then fact check it” into French.',
    'Summarize this report on marketing strategy.',
  ]) {
    const steps = auto(ask);
    assert.deepEqual(teams(steps), ['office'], ask);
    assert.equal(steps[0].effort, 'low', ask);
    assert.ok(Dispatch.prompt({ ask, steps }, 0).includes(ask));
  }
});

test('English handoffs preserve quoted text, table and safety prompts, and independent drafts', () => {
  const ask = 'Analyze customer interviews, then write a newsletter and fact check it.';
  const steps = auto(ask);
  assert.deepEqual(teams(steps), ['research', 'marketing', 'expert']);
  const prompt = Planner.prompt(ask, 'A supplied source.', steps, 2, 'The draft.');
  english(prompt);
  assert.match(prompt, /complete final version/);
  assert.match(prompt, /The draft\./);
  assert.match(Planner.prompt('Is it safe to eat?', '', auto('Is it safe to eat?'), 0), /storage conditions/);
  assert.match(Planner.prompt('Turn this into a table.', '', auto('Turn this into a table.'), 0), /Markdown/);
  const pair = auto('Write a letter.', { mode: 'compare' });
  assert.notEqual(pair[0].model, pair[1].model);
  const text = 'Translate "바람책방" into English.';
  const separate = Dispatch.prompt(
    { ask: text, source: '한글', steps: pair, mode: 'compare', answers: [{ text: 'other-draft' }] },
    1
  );
  assert.ok(separate.includes(text) && separate.includes('한글'));
  assert.doesNotMatch(separate, /other-draft/);
  const decide = (roles) => Dispatch.fromRoles({ ask, mode: 'auto', decision: { ask, roles } });
  assert.deepEqual(teams(decide(['Interface design', '첫 화면 카피', 'Build a website'])), [
    'design',
    'marketing',
    'product',
  ]);
  assert.equal(decide(['Interface design', '화면 설계']), undefined);
  assert.equal(decide(['Invalid skill']), undefined);
});

test('only explicit local room commands create a room, including an optional first task', () => {
  assert.deepEqual(plain(Rooms.creation('Create a room called "Reading Club" and write a welcome email.')), {
    title: 'Reading Club',
    work: 'write a welcome email.',
    starter: false,
  });
  assert.deepEqual(plain(Rooms.creation('Start a new chat named Travel.')), {
    title: 'Travel',
    work: '',
    starter: false,
  });
  assert.deepEqual(plain(Rooms.creation('Create a room called Research and Development.')), {
    title: 'Research and Development',
    work: '',
    starter: false,
  });
  assert.equal(
    Rooms.creation('Create a room named Travel and write a welcome note.').work,
    'write a welcome note.'
  );
  const starter = Rooms.creation('Create a test chat room and run a simple task.');
  assert.equal(starter.title, 'Test');
  assert.equal(starter.starter, true);
  assert.match(starter.work, /welcome line/);
  for (const text of [
    '',
    '"Create a room"',
    'How do I create a room?',
    'Translate: Create a room',
    'Open a chat',
    'Create a room on Discord',
    'Create a room named Travel in Slack',
    'Create a room and invite a friend',
    'Create a room named Alpha and please upload a file',
  ]) {
    assert.equal(Rooms.creation(text), null, text);
  }
});

test('room routing reuses current work by name and keeps separate projects and quick replies apart', () => {
  const make = (id, title, ask, doc = '') => ({ id, title, turns: [{ ask, steps: auto(ask), doc }] });
  const orbit = make(
    'o',
    '웹 · Orbit',
    'Build a website for Orbit.',
    '<html><title>Orbit</title><script>const tag="<h1>HiddenProject</h1>"</script></html>'
  );
  const quick = make('q', '잔업', 'What is SEO?');
  const items = [orbit, quick, make('p', 'Web · Plum Relay', 'Build a website for Plum Relay.')];
  const route = (ask, origin = 'o') => Rooms.suggest(ask, auto(ask), items, origin);
  for (const ask of [
    'The menu is broken on my phone.',
    'Make it shorter.',
    'Add a button.',
    'Continue.',
    'Translate it into English.',
  ]) {
    const choice = route(ask);
    assert.equal(choice.target, 'o', ask);
    assert.ok(choice.useContext, ask);
    english(choice.reason);
  }
  assert.equal(route('Update the Orbit header.', 'q').target, 'o');
  for (const ask of [
    'Build a website for Plum Steps.',
    'Start over with Orbit.',
    'Update Vega site header.',
    'Fix the HiddenProject header.',
    'What is GDP?',
    'Translate "Orbit" into Spanish.',
    'Summarize this: Orbit is a spacecraft.',
    'Translate this: Bonjour.',
    '',
  ]) {
    assert.equal(route(ask).useContext, false, ask);
  }
  assert.equal(route('What is GDP?').target, 'q');
  assert.equal(route('Build a website for Vega.').title, 'Web · Vega');
});

test('the CEO receives only bounded routing details and the explicitly selected excerpt', () => {
  const input = {
    ask: 'Build a website.',
    rooms,
    current: 1,
    live: ['sol', 'terra'],
    pins: [['웹 구현', 'terra']],
    source: 'x'.repeat(1600) + 'private-tail',
  };
  const prompt = Director.prompt(input);
  english(prompt);
  assert.doesNotMatch(prompt, /private-|luna|astra/);
  assert.match(prompt, /Current request/);
  assert.match(prompt, /\["Build a website","terra"\]/);
  assert.doesNotMatch(Director.prompt({ ...input, allowContext: false }), /Current request/);
  assert.doesNotMatch(Director.prompt({ ...input, forceNew: true }), /Current request|Orbit|Vega/);
  const data = JSON.parse(prompt.split('\n').at(-1));
  assert.equal(data.rooms[0].category, 'Web');
  assert.equal(data.rooms[1].lastRequest, '');
  assert.equal(data.excerpt.length, 1600);
  assert.throws(() => Director.prompt({ ask: '  ' }), /request/);
  assert.throws(() => Director.prompt({ ask: 'Read', live: [] }), /models/);
});

test('English plans canonicalize skill IDs and cannot expand room, team or model permissions', () => {
  const input = { rooms, current: 1, live: ['sol', 'terra'] };
  const result = Director.parse(plan({ room: 1, context: true }), input);
  assert.deepEqual(teams(result.steps), ['design', 'marketing', 'product']);
  assert.equal(result.steps.at(-1).skill, '웹 구현');
  assert.equal(result.category, '웹');
  assert.equal(ko.Director.parse(plan(), input).category, '웹');
  assert.equal(Director.parse(plan({ room: 2, context: false }), input).room, 2);
  const quick = Director.parse(plan({ category: 'Quick', steps: [step('Quick answer', [], 'astra')] }), {
    live: ['astra', 'helium'],
  });
  assert.deepEqual([quick.review, quick.steps[0].model, quick.steps[0].effort], [false, 'helium', 'low']);
  for (const bad of [
    { room: 1, context: 'false' },
    { room: 2, context: true },
    { room: '1' },
    { room: 0.1 },
    { room: 3 },
    { room: -1 },
    { title: 'Orbit\nVega' },
    { reviewEffort: 'extreme', review: false },
    { category: 'unknown' },
    { steps: [step('Unsupported')] },
    { steps: [step('Interface design'), step('화면 설계', [0])] },
    { steps: [step('Document writing', [], 'astra')] },
  ]) {
    assert.throws(() => Director.parse(plan(bad), input), /CEO|team|model|reasoning/i);
  }
  const current = plan({ room: 1, context: true });
  for (const change of [{ current: 0 }, { current: '1' }, { allowContext: false }, { forceNew: true }]) {
    assert.throws(() => Director.parse(current, { ...input, ...change }), /room|context/);
  }
  assert.throws(() => Director.parse(plan({ room: 25 }), { rooms: Array(25).fill(rooms[0]) }), /room/);
  assert.throws(() => Director.parse(plan({ room: 1 }), { rooms: Array(2) }), /room/);
});

test('busy state covers concurrent rooms, failed requests, cancellation and retry', async (t) => {
  let receive;
  const sent = [],
    usage = [];
  const pipe = Pipeline.connect(
    {
      addEventListener(_, fn) {
        receive = (data) => fn({ data });
      },
      postMessage(m) {
        if (m.op !== 'ping') sent.push(m);
      },
    },
    undefined,
    (event) => usage.push(event)
  );
  receive({ type: 'ready', available: true, models: [Pipeline.models.luna] });
  t.after(() => {
    pipe.cancel('a');
    pipe.cancel('b');
  });
  const send = (key, text = 'Private question') =>
    pipe.start({ key, steps: [{ team: 'Office', model: 'luna', effort: 'low' }], makePrompt: () => text });
  assert.equal(pipe.busy, false);
  assert.match((await send('a', ' '))[0].error, /empty/);
  assert.equal(sent.length, 0);
  const a = send('a'),
    b = send('b');
  assert.ok(pipe.busy);
  assert.match((await send('a'))[0].error, /already running/);
  receive({ type: 'done', id: sent[0].id, text: ' ' });
  assert.match((await a)[0].error, /empty reply/);
  assert.ok(pipe.busy);
  pipe.cancel('b');
  assert.equal((await b)[0].status, 'canceled');
  assert.equal(pipe.busy, false);
  const retry = send('a');
  receive({ type: 'done', id: sent.at(-1).id, text: 'Private reply' });
  assert.equal((await retry)[0].status, 'done');
  assert.equal(pipe.busy, false);
  assert.doesNotMatch(JSON.stringify(usage), /Private/);
  const failed = send('a');
  receive({ type: 'error', id: sent.at(-1).id, message: { unexpected: 'value' } });
  assert.equal((await failed)[0].error, 'The task failed.');
  receive({ type: 'ready', available: true, models: [Pipeline.models.luna], parallel: -1 });
  assert.equal(pipe.freeSlots, 0);
  assert.match((await send('a'))[0].error, /connections/);
  assert.equal(pipe.busy, false);
});
