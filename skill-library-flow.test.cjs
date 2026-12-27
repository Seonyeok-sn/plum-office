'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { launch, entry } = require('./tests/browser.cjs');
const { mockBridge, connectFixture } = require('./tests/bookshop.cjs');
const models = require('./pipeline.js').models;
const blob = (content) =>
  createHash('sha1')
    .update('blob ' + content.length + '\0')
    .update(content)
    .digest('hex');
const webkit = process.env.PLUM_TEST_WEBKIT === '1';
const text = (name, body = 'LOCAL_GUIDE_TEXT') =>
  Buffer.from(
    `---\nname: ${name}\ndescription: A test <svg onload="window.ran=true"> & title\n---\n${body}\n`
  );
const upload = (name = 'local-review', body) => ({
  name: 'SKILL.md',
  mimeType: 'text/markdown',
  buffer: text(name, body),
});
const fileRows = (p) =>
  p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('plum.office.skillfiles', 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const keys = db.transaction('files').objectStore('files').getAllKeys();
          keys.onsuccess = () => {
            resolve(keys.result);
            db.close();
          };
          keys.onerror = () => reject(keys.error);
        };
      })
  );
async function fixture(t, lang = 'ko', native = false) {
  const browser = webkit ? await require('playwright').webkit.launch({ headless: true }) : await launch(lang);
  t.after(() => browser.close());
  const p = await browser.newPage({
    offline: true,
    locale: lang === 'ko' ? 'ko-KR' : 'en-US',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 1300, height: 820 },
  });
  p.setDefaultTimeout(8000);
  const errors = [],
    requests = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  t.after(() => assert.deepEqual(errors, []));
  if (native) await p.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
  await p.goto(entry);
  if (native) {
    await connectFixture(p);
    await p.evaluate(() => {
      db.ceo = { model: 'sol', fast: 'luna', pause: true, roomList: false, limit: 8, review: false };
      const bridge = chrome.webview,
        post = bridge.postMessage;
      window.sent = [];
      bridge.postMessage = (m) => {
        if (m.op === 'start') sent.push(m.prompt);
        post(m);
      };
    });
  }
  const action = async (key) =>
    p
      .locator('[data-pkg="' + key + '"]:visible')
      .last()
      .click();
  const open = async () => {
    await p.locator('[data-do="directory"]:visible').last().click();
    await p.click('[data-skill-action="library"]');
  };
  const saved = async () =>
    p.waitForFunction(
      () =>
        !PlumLibrary.busy &&
        !!document.querySelector('[data-pkg="delete"]') &&
        !document.querySelector('[data-pkg="save"]')
    );
  const read = (teamName = 'design', skill = '화면 설계') =>
    p.evaluate(([id, key]) => team(id).skills.find((s) => s.name === key).guide, [teamName, skill]);
  await open();
  return { p, open, action, saved, read, requests };
}
async function mockRepo(p) {
  const state = { v: 1, missing: false, corrupt: false, seen: [] };
  await p.route(/^https?:/, async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      v = String(state.v);
    state.seen.push([u.host, u.pathname, req.method(), req.headers().authorization, req.headers().cookie]);
    const map = {
      'skills/editor/SKILL.md': text('editor', 'SCOPE_TEXT_' + v + '\n<img src=x onerror="ran=true">'),
      'skills/editor/references/brief.md': Buffer.from('EXTRA_ATTACHMENT_' + v + '\n'),
      'skills/editor/scripts/helper.js': Buffer.from('window.ran=true; // NEVER_TO_MODEL'),
      'skills/editor/static/blob.bin': Buffer.from([0, 255, 1, 6, 8]),
      'skills/other/SKILL.md': text('other', 'UNSELECTED_GUIDE'),
    };
    const sha = v.repeat(40),
      tree = 'b'.repeat(40);
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (u.hostname === 'api.github.com' && u.pathname === '/repos/demo/tools/commits')
      return route.fulfill({ headers, json: [{ sha, commit: { tree: { sha: tree } } }] });
    if (u.hostname === 'api.github.com' && u.pathname === '/repos/demo/tools/git/trees/' + tree)
      return route.fulfill({
        headers,
        json: {
          sha: tree,
          truncated: false,
          tree: Object.entries(map)
            .filter(([k]) => !state.missing || !k.startsWith('skills/editor/'))
            .map(([path, body]) => ({
              path,
              type: 'blob',
              mode: '100644',
              size: body.length,
              sha: blob(body),
            })),
        },
      });
    const prefix = '/demo/tools/' + sha + '/';
    if (
      u.hostname === 'raw.githubusercontent.com' &&
      u.pathname.startsWith(prefix) &&
      map[u.pathname.slice(prefix.length)]
    ) {
      const body = Buffer.from(map[u.pathname.slice(prefix.length)]);
      if (state.corrupt) body[0] ^= 1;
      return route.fulfill({ headers, body, contentType: 'application/octet-stream' });
    }
    return route.fulfill({ headers, status: 404, body: '' });
  });
  return state;
}

test('Package picker imports a command, scopes files, updates with review and uninstalls without external state', async (t) => {
  const { p, action, read, saved, requests, open } = await fixture(t);
  const repo = await mockRepo(p);
  await p.fill('#pkCommand', 'npx skills add demo/tools; echo unwanted');
  await p.press('#pkCommand', 'Enter');
  assert(await p.isVisible('#pkStatus.danger'));
  assert.equal(requests.length, 0);
  await p.fill('#pkCommand', 'npx skills@latest add demo/tools -a codex -g -y');
  await action('find');
  await p.waitForSelector('[data-pkg="pick/0"],#pkStatus.danger');
  assert.equal(await p.locator('.pk-row').count(), 2);
  assert.equal(repo.seen.length, 2);
  await p.fill('#pkFilter', 'editor');
  await p.press('#pkFilter', 'Enter');
  await p.waitForSelector('#pkPath');
  assert.equal(repo.seen.length, 6);
  assert(!repo.seen.some((x) => x[1].includes('/other/')));
  assert.equal(await p.locator('#pkPath option').count(), 4);
  assert.equal(await p.locator('#pkSource img,.pk-description svg').count(), 0);
  assert.equal(await p.evaluate(() => PlumLibrary.list().length), 0);
  await p.selectOption(
    '#pkPath',
    await p.locator('#pkPath option').filter({ hasText: 'helper.js' }).getAttribute('value')
  );
  assert.equal(await p.locator('#pkRef').count(), 0);
  await p.selectOption(
    '#pkPath',
    await p.locator('#pkPath option').filter({ hasText: 'brief.md' }).getAttribute('value')
  );
  await p.check('#pkRef');
  await action('tab/prompt');
  const raw = await p.innerText('#pkSource pre');
  assert.match(raw, /EXTRA_ATTACHMENT_1/);
  assert.doesNotMatch(raw, /NEVER_TO_MODEL|description:|UNSELECTED_GUIDE/);
  await action('addTeam');
  await p.selectOption('[data-pkteam="1"]', 'office');
  await p.selectOption('[data-pkskill="1"]', '문서 작성');
  await action('save');
  await saved();
  const old = await fileRows(p);
  assert.equal(old.length, 1);
  assert.match(await read(), /SCOPE_TEXT_1/);
  assert.match(await read('office', '문서 작성'), /EXTRA_ATTACHMENT_1/);
  assert.doesNotMatch(await read('office', '일반 질문'), /SCOPE_TEXT_|EXTRA_ATTACHMENT/);
  assert.doesNotMatch(await read(), /NEVER_TO_MODEL|UNSELECTED_GUIDE/);
  assert.equal(await p.evaluate(() => !!window.ran), false);
  assert.equal(await p.evaluate(() => localStorage.getItem(STORE).includes('SCOPE_TEXT_1')), false);
  await p.reload();
  await p.evaluate(() => PlumLibrary.ready());
  assert.match(await read(), /SCOPE_TEXT_1/);
  assert.equal(requests.length, 6);
  await open();
  await saved();
  await action('update');
  await p.waitForFunction(() => document.getElementById('pkStatus')?.textContent.includes('같은 버전'));
  assert.equal(repo.seen.length, 8);
  repo.v = 2;
  repo.corrupt = true;
  await action('update');
  await p.waitForSelector('#pkStatus.danger');
  assert.deepEqual(await fileRows(p), old);
  repo.corrupt = false;
  await action('update');
  await p.waitForSelector('[data-pkg="tab/before"]');
  assert.match(await p.innerText('#pkSource pre'), /SCOPE_TEXT_2/);
  assert.match(await read(), /SCOPE_TEXT_1/);
  await action('tab/before');
  assert.match(await p.innerText('#pkSource pre'), /SCOPE_TEXT_1/);
  await action('save');
  await saved();
  assert.match(await read(), /EXTRA_ATTACHMENT_2/);
  assert.doesNotMatch(await read(), /SCOPE_TEXT_1/);
  const now = await fileRows(p);
  assert.equal(now.length, 1);
  assert.notDeepEqual(now, old);
  repo.missing = true;
  await action('update');
  await p.waitForSelector('#pkStatus.danger');
  assert.match(await read(), /SCOPE_TEXT_2/);
  await action('toggle');
  await saved();
  assert.doesNotMatch(await read(), /SCOPE_TEXT/);
  await action('toggle');
  await saved();
  assert.match(await read(), /SCOPE_TEXT_2/);
  p.once('dialog', (d) => d.dismiss());
  await action('delete');
  assert.deepEqual(await fileRows(p), now);
  p.once('dialog', (d) => d.accept());
  await action('delete');
  await p.waitForFunction(() => !PlumLibrary.busy && !PlumLibrary.list().length);
  assert.deepEqual(await fileRows(p), []);
  assert.doesNotMatch(await read(), /SCOPE_TEXT/);
  assert(repo.seen.every(([, , m, a, c]) => m === 'GET' && !a && !c));
});

for (const lang of ['ko', 'en'])
  test('Local package files stay inert, can be scoped, paused and detached · ' + lang, async (t) => {
    const { p, action, read, saved, requests } = await fixture(t, lang);
    await p.setInputFiles('#pkFile', upload());
    await p.waitForSelector('#pkSource pre');
    assert.equal(await p.locator('.pk-description svg').count(), 0);
    for (const [width, height] of [
      [320, 608],
      [390, 844],
      [685, 620],
      [880, 705],
      [1160, 712],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height });
      assert.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              '#dialog,.pk-control,.pk-line,.pk-detail,.modalFoot,.pk-work,.pk-find,.pk-content,.pk-files,.pk-rail,.pk-tree'
            ),
          ]
            .filter((el) => el.scrollWidth > el.clientWidth + 2)
            .map((x) => x.className)
        ),
        [],
        String(width)
      );
    }
    await p.selectOption('[data-pkskill="0"]', { value: '' });
    await action('save');
    await saved();
    assert(await p.evaluate(() => team('design').skills.every((s) => s.guide.includes('LOCAL_GUIDE_TEXT'))));
    await action('back');
    await p.click('[data-skill-action=power]');
    assert.doesNotMatch(await read(), /LOCAL_GUIDE_TEXT/);
    await p.click('[data-skill-action=power]');
    assert.match(await read(), /LOCAL_GUIDE_TEXT/);
    await p.click('[data-skill-action=edit]');
    p.once('dialog', (d) => d.accept());
    await p.click('[data-skill-action=deleteTeam]');
    assert.equal(await p.evaluate(() => PlumLibrary.list()[0].targets.length), 0);
    assert.equal(await p.evaluate(() => PlumLibrary.list()[0].enabled), false);
    assert.equal((await fileRows(p)).length, 1);
    await p.click('[data-skill-action=showRemoved]');
    await p.click('[data-skill-action="restoreBase/design"]');
    assert.doesNotMatch(await read(), /LOCAL_GUIDE_TEXT/);
    await p.click('[data-skill-action=library]');
    await saved();
    await action('addTeam');
    await action('toggle');
    await action('save');
    await saved();
    assert.match(
      await read('design', await p.evaluate(() => team('design').skills[0].name)),
      /LOCAL_GUIDE_TEXT/
    );
    assert.equal(requests.length, 0);
  });

test('A failed profile write rolls back the new files without leaking assignments or altering old data', async (t) => {
  const { p, read, action } = await fixture(t);
  await p.setInputFiles('#pkFile', upload());
  await p.waitForSelector('[data-pkg=save]');
  await p.evaluate(() => localStorage.setItem(STORE, JSON.stringify({ v: 'newer' })));
  await action('save');
  await p.waitForSelector('#pkStatus.danger');
  assert.deepEqual(await fileRows(p), []);
  assert.equal(await p.evaluate(() => PlumLibrary.list().length), 0);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem(STORE)).v), 'newer');
  assert.doesNotMatch(await read(), /LOCAL_GUIDE_TEXT/);
});

test('An installed guide reaches its worker and manual handoffs, never the CEO roster or another task', async (t) => {
  const { p, action, saved, open } = await fixture(t, 'en', true);
  await p.setInputFiles('#pkFile', upload('review-text', 'ONLY_WORKER_READS_THIS'));
  await action('save');
  await saved();
  await p.keyboard.press('Escape');
  const local = await p.evaluate(() => {
    const req = {
      steps: [{ team: 'design', skill: '화면 설계', model: 'sol', needs: [] }],
      ask: 'Improve the menu',
      source: '',
      mode: 'single',
    };
    const direct = getPrompt(req, 0);
    req.mode = 'workflow';
    const workflow = getPrompt(req, 0);
    req.steps[0] = { team: 'office', skill: '문서 작성', needs: [], model: 'sol' };
    return [direct, workflow, getPrompt(req, 0)];
  });
  for (const count of local.map((x) => x.split('ONLY_WORKER_READS_THIS').length - 1).entries())
    assert.equal(count[1], count[0] === 2 ? 0 : 1);
  await p.fill('#ask', 'Review the layout of our menu.');
  await p.press('#ask', 'Enter');
  await p.waitForFunction(() => sent.length === 1);
  assert.doesNotMatch(await p.evaluate(() => sent[0]), /ONLY_WORKER_READS_THIS|local-review|onload=/);
  await p.evaluate(() =>
    previewTest.reply(
      0,
      JSON.stringify({
        room: 0,
        title: 'Navigation',
        category: 'Content',
        context: false,
        reason: 'Review one layout',
        goal: 'Improve navigation',
        review: false,
        steps: [
          {
            skill: 'Interface design',
            model: 'sol',
            brief: 'Review the menu layout.',
            effort: 'medium',
            needs: [],
            why: 'Layout',
          },
        ],
      })
    )
  );
  await p.waitForFunction(() => historyRow()?.awaiting);
  await open();
  await action('toggle');
  await p.waitForSelector('#pkStatus.danger');
  assert.equal(await p.evaluate(() => PlumLibrary.list()[0].enabled), true);
  await p.keyboard.press('Escape');
  await p.locator('[data-do=ceoApprove]:visible').last().click();
  await p.waitForFunction(() => sent.length === 2);
  assert.equal((await p.evaluate(() => sent[1])).split('ONLY_WORKER_READS_THIS').length, 2);
  await p.evaluate(() => previewTest.reply(1, 'Move the menu above the fold.'));
  await p.waitForFunction(() => historyRow()?.doc === 'Move the menu above the fold.');
});

test('Unavailable packages block only linked work, and can be disabled or repaired without losing the profile', async (t) => {
  const { p, action, saved, open } = await fixture(t);
  await p.setInputFiles('#pkFile', upload());
  await action('save');
  await saved();
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('plum.office.skillfiles', 1);
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction('files', 'readwrite');
          tx.objectStore('files').clear();
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );
  await p.reload();
  await p.evaluate(() => PlumLibrary.ready());
  const check = () =>
    p.evaluate(() => [
      Planner.enabled('design', '화면 설계'),
      Planner.enabled('office', '문서 작성'),
      storageLock,
    ]);
  assert.deepEqual(await check(), [false, true, '']);
  await open();
  await p.waitForSelector('.pk-detail p.danger');
  await action('toggle');
  await saved();
  assert.deepEqual(await check(), [true, true, '']);
  await p.setInputFiles('#pkFile', upload('local-review', 'REPAIRED_LOCAL_TEXT'));
  await action('save');
  await saved();
  await action('toggle');
  await saved();
  assert.match(
    await p.evaluate(() =>
      team('design')
        .skills.map((s) => s.guide)
        .join(' ')
    ),
    /REPAIRED_LOCAL_TEXT/
  );
  assert.equal((await fileRows(p)).length, 1);
});

test('The same assignment cannot send duplicate or oversized package text, and the user can still store it off', async (t) => {
  const { p, action, saved, read } = await fixture(t);
  await p.setInputFiles('#pkFile', upload('longer', 'Q'.repeat(39950)));
  await action('save');
  await saved();
  assert.match(await read(), /QQQQQQQ/);
  await p.setInputFiles('#pkFile', upload('second', 'ANOTHER_GUIDE'));
  await action('addTeam');
  await p.selectOption('[data-pkteam="1"]', 'design');
  await p.selectOption('[data-pkskill="1"]', { value: '' });
  await action('save');
  await p.waitForSelector('#pkStatus.danger');
  assert.match(await p.innerText('#pkStatus'), /겹쳐/);
  await action('unlink/1');
  await action('save');
  await p.waitForSelector('#pkStatus.danger');
  assert.match(await p.innerText('#pkStatus'), /40,000/);
  await action('toggle');
  await action('save');
  await saved();
  assert.equal(await p.evaluate(() => PlumLibrary.list().length), 2);
  assert.doesNotMatch(await read(), /ANOTHER_GUIDE/);
  assert.equal((await fileRows(p)).length, 2);
  await action('toggle');
  await p.waitForSelector('#pkStatus.danger');
  assert.match(await p.innerText('#pkStatus'), /40,000/);
  assert.equal(await p.locator('[data-pkg="toggle"]').getAttribute('aria-checked'), 'false');
  assert.doesNotMatch(await read(), /ANOTHER_GUIDE/);
});

test('Global search opens a pasted command for inspection without a network call or an assignment', async (t) => {
  const { p, action, requests } = await fixture(t, 'en');
  await p.keyboard.press('Escape');
  const cmd = 'npx skills add demo/tools --skill editor';
  await p.evaluate(() => act('search'));
  await p.fill('#lookup', cmd);
  await p.click('[data-pksource]');
  assert.equal(await p.inputValue('#pkCommand'), cmd);
  assert.equal(requests.length, 0);
  const repo = await mockRepo(p);
  await action('find');
  await p.waitForSelector('#pkSource pre');
  assert.equal(await p.locator('[data-pkteam]').count(), 0);
  assert.equal(await p.locator('[data-pkg="toggle"]').getAttribute('aria-checked'), 'false');
  assert.equal(repo.seen.length, 6);
  await action('addTeam');
  await p.selectOption('[data-pkteam="0"]', 'office');
  await action('save');
  await p.waitForSelector('[data-pkg="delete"]');
  await p.keyboard.press('Escape');
  await p.evaluate(() => act('search'));
  await p.fill('#lookup', 'editor');
  await p.click('[data-pkopen]');
  await p.waitForSelector('#pkPath');
  assert.equal(await p.inputValue('[data-pkteam="0"]'), 'office');
  assert.equal(repo.seen.length, 6);
});

test('A selected local folder keeps its own references, duplicate sources require review, and reload never checks the network', async (t) => {
  const { p, action, read, saved, requests } = await fixture(t, 'en');
  await p.evaluate(() => {
    const input = document.getElementById('pkFolder');
    const transfer = new DataTransfer();
    for (const [path, body] of [
      ['folder/menu/SKILL.md', '---\nname: menu\ndescription: Layout check\n---\nFOLDER_MAIN'],
      ['folder/menu/refs/tone.txt', 'ONLY_WHEN_SELECTED'],
      ['folder/menu/other/SKILL.md', '---\nname: other\ndescription: Other check\n---\nOTHER_MAIN'],
    ]) {
      const file = new File([body], path.split('/').pop());
      Object.defineProperty(file, 'webkitRelativePath', { value: path });
      transfer.items.add(file);
    }
    Object.defineProperty(input, 'files', { value: transfer.files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await p.waitForSelector('[data-pkg="pick/0"]');
  await p.locator('.pk-row').filter({ hasText: 'folder/menu/SKILL.md' }).click();
  await p.waitForSelector('#pkPath');
  assert.equal(await p.locator('#pkPath option').count(), 2);
  await action('save');
  await saved();
  assert.match(await read(), /FOLDER_MAIN/);
  assert.doesNotMatch(await read(), /ONLY_WHEN_SELECTED|OTHER_MAIN/);
  await p.selectOption('#pkPath', '1');
  await p.check('#pkRef');
  await action('save');
  await saved();
  assert.match(await read(), /ONLY_WHEN_SELECTED/);
  await p.setInputFiles('#pkFile', upload('menu', 'REPLACEMENT'));
  await p.waitForSelector('.pk-update');
  await action('cancelUpdate');
  await saved();
  assert.match(await read(), /FOLDER_MAIN/);
  await p.reload();
  await p.evaluate(() => PlumLibrary.ready());
  assert.equal((await fileRows(p)).length, 1);
  assert.match(await read(), /ONLY_WHEN_SELECTED/);
  assert.equal(requests.length, 0);
});
