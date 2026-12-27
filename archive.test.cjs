'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { entry, launch } = require('./tests/browser.cjs');
const archive = require('./archive-core.js');
const steps = [{ team: 'office', skill: '문서 작성', model: 'sol', effort: 'medium', needs: [] }];
const routes = [{ name: 'A reusable job', steps, id: 'origin-ID' }];
const items = [
  {
    id: 'source-id',
    title: 'Quarterly plan',
    draft: { ask: 'Unsent draft' },
    turns: [
      {
        ask: 'Write a note',
        source: 'Private context',
        steps,
        answers: [{ text: 'Reply', status: 'done' }],
        doc: 'Edited reply',
        flowId: 'local-trace-id',
      },
    ],
  },
];

test('Archive scope is explicit, content-only and scoped to submitted requests', () => {
  const data = archive.encode(items, routes);
  for (const s of ['origin-ID', 'source-id', 'local-trace-id', 'Private context', 'Unsent draft'])
    assert.ok(!data.includes(s));
  assert.ok(data.includes('Edited reply'));
  assert.ok(archive.encode(items, [], true).includes('Private context'));
  assert.ok(!archive.encode([], routes).includes('Write a note'));
  const one = archive.decode(data);
  assert.equal(one.rooms[0].turns[0].stages[0].text, 'Reply');
  for (const bad of [
    '{}',
    'null',
    '[',
    'a'.repeat(archive.limit + 1),
    data.replace('"version":1', '"version":100'),
    data.replace('"model":"sol"', '"model":"constructor"'),
    data.replace('"team":"office"', '"team":"foo"'),
    data.replace('"needs":[]', '"needs":[0]'),
    data.replace('"status":"done"', '"status":"running"'),
  ]) {
    assert.throws(() => archive.decode(bad));
  }
  const make = () => ({ id: 'new id' });
  const a = archive.additions(one, [], [], make, () => 1);
  assert.equal(a.rooms[0].id, 'new id');
  assert.equal(a.routes[0].id, 1);
  assert.deepEqual(
    archive.additions(one, items, routes, make, () => 2),
    { rooms: [], routes: [] }
  );
  assert.equal(a.rooms[0].turns[0].mode, 'archive');
  assert.deepEqual(
    archive.additions(one, a.rooms, a.routes, make, () => 2),
    { rooms: [], routes: [] }
  );
  assert.throws(() =>
    archive.additions(
      one,
      [],
      [{ name: routes[0].name, steps: [{ ...steps[0], effort: 'low' }] }],
      make,
      () => 2
    )
  );
});

async function setup(t, language = 'en') {
  const b = await launch(language);
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1280, height: 820 }, acceptDownloads: true });
  p.setDefaultTimeout(7000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await p.goto(entry);
  const click = (k) =>
    p
      .locator('[data-do="' + k + '"]:visible')
      .last()
      .click();
  const upload = (raw) =>
    p.setInputFiles('#archiveFile', {
      name: 'local.json',
      mimeType: 'application/json',
      buffer: Buffer.from(raw),
    });
  const download = async (k) => {
    const [d] = await Promise.all([p.waitForEvent('download'), click(k)]);
    return fs.readFile(await d.path(), 'utf8');
  };
  return { p, click, upload, download };
}
test('Browser exports exact edited Markdown and an optional UTF-8 reference, never the unsent draft', async (t) => {
  const { p, click, download } = await setup(t);
  const answer = '## Notes\n\n여백 책방 📘\n\n* First step';
  await p.selectOption('#mode', 'single');
  await click('attach');
  await p.fill('#reference', 'Private comment');
  await click('saveRef');
  await p.fill('#ask', 'Edit these notes');
  await click('manual');
  await p.fill('#pasted', 'First version');
  await click('accept');
  await click('view:edit');
  await p.fill('#doc', answer);
  assert.equal(await download('markdown'), answer);
  await p.fill('#ask', 'Unsent note');
  await click('more');
  await click('archive');
  assert.equal(await p.isChecked('#keepSource'), false);
  const raw = await download('exportRoom');
  assert.ok(!raw.includes('Private comment') && !raw.includes('Unsent note'));
  assert.equal(archive.decode(raw).rooms[0].turns[0].result, answer);
  await click('archive');
  await p.check('#keepSource');
  const full = archive.decode(await download('exportAll'));
  assert.equal(full.rooms[0].turns[0].source, 'Private comment');
  assert.equal(full.rooms[0].turns[0].stages[0].text, 'First version');
});
test('Restore previews inert data, preserves other rooms, excludes archives from routing and skips duplicates', async (t) => {
  const { p, click, upload, download } = await setup(t, 'ko');
  const raw = archive.decode(archive.encode(items, routes));
  raw.rooms[0].title = '<img src="x" onerror="window.open()">';
  const turn = raw.rooms[0].turns[0];
  turn.result = '<html><script>fail()</script></html>';
  turn.web = true;
  turn.stages[0].skill = '<b>Not markup</b>';
  const uploadFile = () => upload(JSON.stringify(raw));
  await p.fill('#ask', '이 방의 초안');
  await click('archive');
  await uploadFile();
  await p.waitForSelector('#importConfirm');
  assert.equal(await p.locator('#dialog img').count(), 0);
  assert.equal(await p.evaluate(() => db.items.length), 1);
  await click('archive');
  await uploadFile();
  await p.click('#importConfirm');
  assert.equal(await p.evaluate(() => [...db.items].find((t) => !t.archive).draft.ask), '이 방의 초안');
  assert.equal(await p.locator('#bottom').isVisible(), false);
  assert.equal(await p.locator('#right iframe, #right script, #feed img').count(), 0);
  assert.equal(await p.locator('#right pre').innerText(), turn.result);
  await p.reload();
  assert.equal(await p.evaluate(() => realRooms().length), 0);
  assert.equal(await p.locator('#bottom').isVisible(), false);
  await click('archive');
  await uploadFile();
  await p.waitForSelector('#dialog [role=alert]');
  assert.equal(await p.evaluate(() => db.items.length), 2);
  await click('close');
  await click('archive');
  const exportFlows = await download('exportFlows');
  assert.equal(archive.decode(exportFlows).rooms.length, 0);
  assert.equal(archive.decode(exportFlows).workflows.length, 1);
  await click('toSource');
  assert.equal(await p.evaluate(() => draft().source), turn.result);
  assert.ok(await p.locator('#bottom').isVisible());
  await p.fill('#ask', 'Write a note');
  assert.equal(await p.evaluate(() => availableSteps().route.target), '');
});

test('An import that exceeds available storage does not change the current room or stored data', async (t) => {
  const { p, click, upload } = await setup(t);
  await p.fill('#ask', 'Keep this draft');
  const before = await p.evaluate(() => {
    flush();
    return localStorage.getItem(STORE);
  });
  await click('archive');
  await upload(archive.encode(items, routes));
  await p.waitForSelector('#importConfirm');
  await p.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === STORE) throw new DOMException('Storage full', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await p.click('#importConfirm');
  await p.waitForSelector('#dialog [role=alert]');
  assert.equal(await p.evaluate(() => localStorage.getItem(STORE)), before);
  assert.equal(await p.evaluate(() => JSON.stringify(db)), before);
});

test('Damaged storage and newer writes from another window survive autosave', async (t) => {
  const { p } = await setup(t);
  const value = await p.evaluate(() => {
    flush();
    const newer = { ...db, items: [makeTask()] };
    newer.current = newer.items[0].id;
    newer.items[0].draft.ask = 'Changes in another window';
    const s = JSON.stringify(newer);
    localStorage.setItem(STORE, s);
    flush();
    return s;
  });
  assert.equal(await p.evaluate(() => localStorage.getItem(STORE)), value);
  assert.match(await p.locator('#status').innerText(), /another window/);
  await p.reload();
  assert.equal(await p.inputValue('#ask'), 'Changes in another window');
  await p.evaluate(() => localStorage.setItem(STORE, '{damaged'));
  await p.reload();
  await p.fill('#ask', 'Do not overwrite');
  assert.equal(
    await p.evaluate(() => {
      flush();
      return localStorage.getItem(STORE);
    }),
    '{damaged'
  );
  assert.match(await p.locator('#status').innerText(), /Saving off/);
});

test('A script literal and a comment are preserved in the original HTML export only', async (t) => {
  const { p } = await setup(t);
  const html =
    '<!doctype html><html><body><!-- </html> --><script>let s="</html>"</script><p>Complete</p></body></html>';
  for (const value of [html, 'Draft\n\n' + html + '\nEnd.', '\x60\x60\x60html\n' + html + '\n\x60\x60\x60']) {
    assert.equal(await p.evaluate((s) => htmlPart(s), value), html);
  }
  assert.equal(await p.evaluate(() => htmlPart('no page here')), '');
});
test('Duplicating a local follow-up starts in a fresh room without prior text', async (t) => {
  const { p, click } = await setup(t);
  await p.selectOption('#mode', 'lite');
  await p.fill('#ask', 'My question');
  await click('manual');
  await p.fill('#pasted', 'Earlier private reply');
  await click('accept');
  await click('quick:short');
  await p.press('#ask', 'Control+Enter');
  await click('manual');
  assert.match(await p.inputValue('.manual textarea[readonly]'), /Earlier private reply/);
  await p.fill('#pasted', 'Short result');
  await click('accept');
  await click('more');
  await click('duplicate');
  assert.deepEqual(await p.evaluate(() => [draft().to, draft().source, availableSteps().source]), [
    'new',
    '',
    '',
  ]);
});

test('Share only one renamed workflow and review its recipients in a different language before import', async (t) => {
  const { p, click, upload } = await setup(t);
  await p.fill('#ask', 'Personal draft 8B');
  await p.evaluate((steps) => {
    draft().source = 'Private reference 19';
    db.workflows = [
      {
        id: 'abc',
        name: 'Private campaign internal',
        steps: [
          steps[0],
          { team: 'marketing', model: 'sonnet', skill: '뉴스레터', needs: [0], effort: 'low' },
        ],
      },
      { id: 'xyz', name: 'Private alternative', steps },
    ];
    flush();
  }, steps);
  await click('flows');
  await click('flowExport:abc');
  assert.equal(await p.inputValue('#wfExportName'), '');
  assert.equal(await p.isDisabled('#wfExportSave'), true);
  assert.doesNotMatch(await p.innerText('#dialog'), /Private/);
  await p.fill('#wfExportName', '    ');
  assert.ok(await p.isDisabled('#wfExportSave'));
  const name = 'Weekly <notes> & updates';
  await p.fill('#wfExportName', name);
  const [download] = await Promise.all([p.waitForEvent('download'), p.press('#wfExportName', 'Enter')]);
  const raw = await fs.readFile(await download.path(), 'utf8');
  const restored = archive.decode(raw);
  assert.equal(download.suggestedFilename(), 'plum-office-workflow.json');
  assert.deepEqual(restored.rooms, []);
  assert.equal(restored.workflows.length, 1);
  assert.equal(restored.workflows[0].name, name);
  assert.deepEqual(restored.workflows[0].steps[1].needs, [0]);
  assert.doesNotMatch(raw, /Private|Personal|abc|xyz/);
  assert.equal(await p.evaluate(() => db.workflows[0].name), 'Private campaign internal');
  assert.equal(await p.inputValue('#ask'), 'Personal draft 8B');
  await p.evaluate(() => {
    localStorage.setItem('plum.office.language', 'ko');
    db.workflows = [];
    flush();
  });
  await p.reload();
  await p.setViewportSize({ width: 390, height: 830 });
  await p.evaluate(() => act('archive'));
  await upload(raw);
  await p.waitForSelector('#importConfirm');
  const dialog = await p.innerText('#dialog');
  assert.match(dialog, /Weekly <notes> & updates/);
  assert.equal(await p.locator('#dialog notes').count(), 0);
  assert.match(dialog, /Codex.*Claude Code/);
  assert.match(dialog, /뉴스레터/);
  assert.match(dialog, /받는 단계 1/);
  assert.equal(await p.evaluate(() => db.workflows.length), 0);
  assert.ok(await p.evaluate(() => modal.scrollWidth <= modal.clientWidth + 1));
  await p.click('#importConfirm');
  assert.equal(await p.evaluate(() => db.workflows.length), 1);
  assert.equal(await p.evaluate(() => draft().source), 'Private reference 19');
  assert.equal(await p.inputValue('#ask'), 'Personal draft 8B');
  assert.equal(await p.evaluate(() => db.items.flatMap((t) => t.turns).length), 0);
  assert.ok(await p.evaluate(() => modal.scrollWidth <= modal.clientWidth + 1));
});
