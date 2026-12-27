'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const office = require('./office-plan.js');
const { launch, entry } = require('./tests/browser.cjs');

test('Any subset of the six extra desks has paths to the main office and leaves the public plan unchanged', () => {
  const main = office.draw('release', '');
  assert.match(main, /viewBox="0 0 1200 620"/);
  assert.equal(office.ids.length, 12);
  for (let mask = 1; mask < 64; mask++) {
    const ids = Array.from({ length: 6 }, (_, n) => n)
      .filter((i) => mask & (1 << i))
      .map((i) => 'custom' + (i + 1));
    const teams = [...ids, ids[0], 'custom07', 'custom1"', '__proto__'].reverse().map((id) => ({ id }));
    const plan = office.layout(teams);
    assert.deepEqual(plan.ids, [...office.ids, ...ids]);
    const rooms = Object.fromEntries(plan.ids.map((id) => [id, {}]));
    for (const id of ids) {
      const steps = ['ceo', id, 'product'].map((team, i) => ({ team, needs: i ? [i - 1] : [] }));
      const r = { mode: 'ceo', steps, answers: steps.map(() => ({ status: 'running' })) };
      const overlay = office.overlay(rooms, [{ r }], plan);
      assert.ok(overlay.includes('data-from="ceo" data-to="' + id + '"'));
      assert.ok(overlay.includes('data-from="' + id + '" data-to="product"'));
      assert.doesNotMatch(overlay + office.style(id, plan), /undefined|NaN|Infinity/);
    }
  }
  assert.equal(office.draw('release', ''), main);
  assert.equal(office.layout([]).ids.length, 12);
});

test('Current work and old participants share six stable seats without changing public architecture', () => {
  const main = office.draw('release', '');
  const base = [
    { id: 'ceo', powered: false },
    { id: 'design', removed: true },
    { id: 'research', powered: false },
  ];
  const hidden = office.layout(base);
  assert.equal(hidden.key, '');
  assert(!hidden.ids.includes('design') && !hidden.ids.includes('research') && hidden.ids.includes('ceo'));
  assert.equal(office.draw('release', '', hidden), main);
  const history = Array.from({ length: 7 }, (_, i) => ({ id: 'custom' + (i + 1), removed: true }));
  const current = Array.from({ length: 6 }, (_, i) => ({ id: 'custom' + (i + 8) })).reverse();
  const teams = [...base, ...history, ...current];
  const idle = office.layout(teams);
  assert.deepEqual(idle.ids.slice(-6), [
    'custom8',
    'custom9',
    'custom10',
    'custom11',
    'custom12',
    'custom13',
  ]);
  const old = office.layout(teams, ['design', 'custom1', 'custom2']);
  assert(old.ids.includes('design') && !old.ids.includes('research'));
  assert.deepEqual(old.ids.slice(-6), ['custom1', 'custom2', 'custom8', 'custom9', 'custom10', 'custom11']);
  const ids = [
    'custom13',
    'custom13',
    'custom6',
    'custom2',
    'custom1',
    'custom3',
    'custom4',
    'custom12',
    'custom7',
  ];
  const full = office.layout(teams, ids);
  assert.deepEqual(full.ids.slice(-6), ['custom1', 'custom2', 'custom3', 'custom4', 'custom6', 'custom13']);
  assert.equal(new Set(full.ids.map((id) => full.places[id].pin.join(','))).size, full.ids.length);
  assert.equal(new Set(full.ids.slice(-6).map((id) => full.entries[id])).size, 6);
  const rooms = Object.fromEntries(full.ids.map((id) => [id, { active: 'running' }]));
  const steps = ['ceo', 'custom13', 'custom6', 'custom7'].map((team, i) => ({
    team,
    needs: i ? [i - 1] : [],
  }));
  const r = { mode: 'ceo', steps, answers: steps.map(() => ({ status: 'running' })) };
  const layer = office.overlay(rooms, [{ r }], full);
  assert.match(layer, /data-from="custom13" data-to="custom6"/);
  assert.doesNotMatch(layer + office.draw('test', '', full), /custom7|undefined|NaN|Infinity/);
  assert.equal(office.draw('release', ''), main);
  assert.deepEqual(office.layout([]).ids, office.ids);
  assert(office.ids.includes('design') && office.ids.includes('research'));
});

async function open(t, lang = 'ko') {
  const b =
    process.env.PLUM_TEST_WEBKIT === '1'
      ? await require('playwright').webkit.launch({ headless: true })
      : await launch(lang);
  t.after(() => b.close());
  const p = await b.newPage({
    offline: true,
    serviceWorkers: 'block',
    locale: lang === 'ko' ? 'ko-KR' : 'en-US',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  p.setDefaultTimeout(6500);
  await p.goto(entry);
  await p.locator('.floor-home').waitFor();
  await p.evaluate(() => document.fonts.ready);
  return p;
}
function addTeams(ids) {
  for (const n of ids) {
    const id = 'custom' + n;
    Planner.teams.push({
      id,
      name: 'Studio ' + n,
      owner: 'expert',
      role: 'Review draft ' + n,
      custom: true,
      skills: [{ name: id, guide: 'Review the supplied draft', enabled: true }],
    });
  }
  FloorView.update();
}

test('Live edits update names, preserve focus and escape team text without redrawing unchanged geometry', async (t) => {
  const p = await open(t);
  await p.setViewportSize({ width: 1024, height: 640 });
  const home = p.locator('.floor-home');
  await p.evaluate(addTeams, [6, 2]);
  assert.equal(await home.locator('.bay').count(), 14);
  await p.evaluate(() => {
    const design = team('design');
    Planner.teams[Planner.teams.indexOf(design)] = { ...design, name: '<em>시각</em>' };
    team('custom6').name = '공간 "<img>"';
    team('custom6').role = '<i>설계</i> & 지원';
    window.originalDrawing = document.querySelector('.floor-home .plan-art');
    FloorView.update();
  });
  await home.locator('[data-bay=design]').click();
  assert.match(await home.locator('.floor-info strong').innerText(), /<em>시각<\/em>/);
  const extra = home.locator('[data-bay=custom6]');
  await extra.press('Enter');
  assert.match(await extra.innerText(), /공간 "<img>"/);
  assert.equal(await home.locator('.floor-info span').innerText(), '<i>설계</i> & 지원');
  assert.ok(
    await home
      .locator('.floor-info')
      .evaluate(
        (info) =>
          info.getBoundingClientRect().bottom <=
          document.getElementById('feed').getBoundingClientRect().bottom + 1
      ),
    'A compact window shows the selected desk details above the composer'
  );
  assert.equal(await home.locator('.floor-info i,.floor-info img,.floor-info em,.bay img').count(), 0);
  assert.ok(
    await p.evaluate(() => window.originalDrawing === document.querySelector('.floor-home .plan-art'))
  );
  await p.evaluate(addTeams, [4]);
  assert.equal(await extra.getAttribute('aria-pressed'), 'true');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.bay), 'custom6');
  await p.evaluate(() => {
    window.directory = (id) => {
      window.requestedLibrary = id;
    };
  });
  await home.locator('[data-library=custom6]').click();
  assert.equal(await p.evaluate(() => window.requestedLibrary), 'custom6');
  await extra.click();
  await p.evaluate(() => {
    for (const t of Planner.teams) if (t.custom) t.archived = true;
    FloorView.update();
  });
  assert.equal(await home.locator('.bay').count(), 12);
  assert.equal(await home.locator('.floor-info').count(), 0);
  assert.equal(await home.locator('.plan-art').getAttribute('viewBox'), '0 0 1200 620');
});

for (const locale of ['ko', 'en']) {
  test(
    'Office reflects paused, restored and deleted teams while reopening a completed turn in ' + locale,
    async (t) => {
      const p = await open(t, locale);
      const home = p.locator('.floor-home');
      const apply = (actions) =>
        p.evaluate((actions) => {
          let store = Planner.store;
          for (const action of actions) store = store.change(action);
          Planner.configure(store.state);
          FloorView.update();
        }, actions);
      await home.locator('[data-bay=design]').click();
      await apply([
        { type: 'power', id: 'design', enabled: false },
        { type: 'remove', id: 'product' },
      ]);
      assert.equal(
        await home.locator('.floor-info,.has-studio,[data-bay=product],[data-bay=design]').count(),
        0
      );
      assert.equal(await home.locator('.bay').count(), 10);
      assert.equal(await home.locator('.plan-art').getAttribute('viewBox'), '0 0 1200 620');
      const add = (n) => ({
        type: 'add',
        name: 'Studio ' + n,
        role: 'Review page ' + n,
        guide: 'Review draft ' + n,
      });
      await apply([
        { type: 'power', id: 'design', enabled: true },
        { type: 'restore', id: 'product' },
        ...[1, 2, 3, 4, 5, 6].map(add),
        { type: 'power', id: 'custom1', enabled: false },
      ]);
      assert.equal(await home.locator('.has-studio .bay').count(), 17);
      assert.equal(await home.locator('[data-bay=custom1]').count(), 0);
      await apply([{ type: 'power', id: 'custom1', enabled: true }]);
      await p.evaluate(workflow);
      await p.evaluate(() => {
        const r = historyRow();
        r.answers.forEach((a) => {
          a.status = 'done';
        });
        inProgress.delete(current().id);
        ui.pick = 2;
        FloorView.update();
      });
      await apply([
        { type: 'power', id: 'design', enabled: false },
        { type: 'remove', id: 'product' },
        { type: 'remove', id: 'custom2' },
        { type: 'remove', id: 'custom6' },
        add(7),
        add(8),
      ]);
      const floor = p.locator('#feed .floor-inline');
      assert.equal(await floor.locator('.bay').count(), 18);
      assert.equal(await floor.locator('[data-bay=design],[data-bay=product]').count(), 2);
      assert.equal(await floor.locator('[data-bay=custom7],[data-bay=custom8]').count(), 0);
      const previous = await floor.locator('[data-bay=custom6]').innerText();
      assert.match(previous, /Studio 6/);
      assert.ok(previous.includes(locale === 'ko' ? '제거됨' : 'Removed'));
      assert.equal(await floor.locator('[data-from=custom2][data-to=custom6]').count(), 1);
      assert.equal(await floor.locator('[data-from=design][data-to=custom6]').count(), 1);
      await floor.locator('[data-bay=custom2]').click();
      assert.match(await p.innerText('#feed .stepinfo'), /Recorded result 0/);
      for (const width of [1440, 1024, 820, 390, 320]) {
        await p.setViewportSize({ width, height: 830 });
        assert.deepEqual(await p.evaluate(conflicts), [], width + 'px');
      }
      const idle = await p.evaluate(() => {
        const box = document.createElement('div');
        box.innerHTML = FloorView.home();
        return [...box.querySelectorAll('[data-bay]')].map((b) => b.dataset.bay);
      });
      assert.deepEqual(idle.slice(-6), ['custom1', 'custom3', 'custom4', 'custom5', 'custom7', 'custom8']);
      assert(!idle.includes('design') && !idle.includes('product'));
    }
  );
}

function workflow() {
  const ids = ['custom2', 'design', 'custom6', 'product'];
  const steps = ids.map((id, i) => ({
    team: id,
    skill: team(id).skills[0].name,
    model: 'luna',
    effort: 'low',
    needs: [[], [], [0, 1], [2]][i],
  }));
  const r = {
    mode: 'workflow',
    ask: 'Review a new page',
    flowId: 'studio',
    workflow: { name: 'Review and build', steps },
    steps,
    answers: steps.map((_, i) => ({
      text: 'Recorded result ' + i,
      status: ['done', 'done', 'running', 'waiting'][i],
    })),
    doc: '',
  };
  const room = current();
  room.turns.push(r);
  turn = room.version = room.turns.length - 1;
  ui.pick = 0;
  ui.review = false;
  ui.focus = '';
  inProgress.set(room.id, r);
  render();
}
function conflicts() {
  const panel = document.querySelector('#feed .floor-inline');
  const map = panel.querySelector('.office-map').getBoundingClientRect();
  const labels = Array.from(panel.querySelectorAll('.bay-name,.bay-task'), (el) => ({
    id: el.closest('[data-bay]').dataset.bay,
    b: el.getBoundingClientRect(),
  }));
  const issues = [];
  if (panel.scrollWidth > panel.clientWidth + 1) issues.push('overflow');
  for (const [i, { id, b: a }] of labels.entries()) {
    if (a.left < map.left - 1 || a.right > map.right + 1) issues.push(id + ' outside');
    for (const { id: other, b } of labels.slice(i + 1)) {
      if (id !== other && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
        issues.push(id + ' overlaps ' + other);
    }
  }
  return issues;
}
test('Custom desks trace incoming and outgoing work, open the correct step and survive narrow windows', async (t) => {
  const p = await open(t, 'en');
  await p.evaluate(addTeams, [1, 2, 3, 4, 5, 6]);
  await p.evaluate(workflow);
  const floor = p.locator('#feed .floor-inline');
  const edges = () =>
    floor.locator('.plan-path').evaluateAll((nodes) => nodes.map((n) => [n.dataset.from, n.dataset.to]));
  assert.equal(await floor.locator('.bay').count(), 18);
  assert.deepEqual(await edges(), [
    ['custom2', 'custom6'],
    ['design', 'custom6'],
  ]);
  assert.equal(await floor.locator('.plan-signal').count(), 1);
  assert.match(await floor.locator('.floor-transfers').innerText(), /Studio 2 \+ Design\s+Studio 6/);
  await floor.locator('[data-do=building]').click();
  await p.locator('#building [data-bay=custom6]').click();
  assert.equal(await p.locator('#building').isVisible(), false);
  assert.match(await p.innerText('#feed .stepinfo'), /Recorded result 2/);
  await floor.locator('[data-bay=custom2]').click();
  assert.match(await p.innerText('#feed .stepinfo'), /Recorded result 0/);
  await p.evaluate(() => {
    const r = historyRow();
    r.answers[2].status = 'done';
    r.answers[3].status = 'running';
    ui.pick = 3;
    team('custom6').archived = true;
    FloorView.update();
  });
  assert.deepEqual(await edges(), [['custom6', 'product']]);
  await floor.locator('.plan-hit').dispatchEvent('click');
  assert.match(await p.innerText('#feed .stepinfo'), /Recorded result 3/);
  await p.evaluate(() => {
    for (const t of Planner.teams) t.name = 'InternationalTeamXYZ';
    FloorView.update();
  });
  for (const width of [1600, 1280, 1024, 950, 820, 522, 390, 360, 320]) {
    await p.setViewportSize({ width, height: 830 });
    assert.deepEqual(await p.evaluate(conflicts), [], width + 'px');
  }
});
