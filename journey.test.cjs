'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { launch, entry } = require('./tests/browser.cjs');
const { mockBridge, connectFixture } = require('./tests/bookshop.cjs');
const { models } = require('./pipeline.js');

async function setup(t, language, connected = false) {
  const browser = await launch(language);
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1310, height: 840 }, acceptDownloads: true });
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  t.after(() => assert.deepEqual(errors, []));
  p.setDefaultTimeout(12000);
  if (connected) await p.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
  await p.goto(entry);
  if (connected) await connectFixture(p);
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .last()
      .click();
  const reply = async (text) => {
    await p.fill('#pasted', text);
    await click('accept');
  };
  return { p, click, reply };
}

test('Edited quick answers and checklist changes immediately reach the chat and its copy button', async (t) => {
  const { p, click, reply } = await setup(t, 'ko');
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => {
          window.lastCopy = value;
        },
      },
    });
  });
  await p.selectOption('#mode', 'lite');
  await p.fill('#ask', '준비물을 알려 줘.');
  await click('manual');
  await reply('연필 한 자루');
  await click('focus:right');
  await click('view:edit');
  await p.fill('#doc', '');
  assert.equal(await p.isDisabled('#feed [data-do="answerCopy:0"]'), true);
  await p.fill('#doc', '- [ ] 공책 한 권');
  await click('edit');
  await click('focus:center');
  assert.equal(await p.innerText('#feed article.reading'), '- [ ] 공책 한 권');
  await click('focus:right');
  await p.check('#right input[data-block-line]');
  await click('focus:center');
  const text = await p.innerText('#feed article.reading');
  assert.equal(text, '- [x] 공책 한 권');
  await click('answerCopy:0');
  assert.equal(await p.evaluate(() => window.lastCopy), text);
  await p.reload();
  assert.equal(await p.innerText('#feed article.reading'), text);
});

test('A website comparison previews separate pages and exports only the confirmed choice', async (t) => {
  const { p, click, reply } = await setup(t, 'ko');
  const html = (n) => '<!doctype html><html><body><h1>Page ' + n + '</h1></body></html>';
  await p.selectOption('#mode', 'compare');
  await p.fill('#ask', 'Build a single page website for a bookshop.');
  await click('manual');
  await reply(html('A'));
  await reply(html('B'));
  assert.equal(await p.locator('[data-do="mix"],[data-do="stitch"]').count(), 0);
  const previews = p.locator('.comparing iframe');
  assert.equal(await previews.count(), 2);
  for (const i of [0, 1]) {
    assert.equal(await previews.nth(i).getAttribute('sandbox'), '');
    assert.equal(await previews.nth(i).contentFrame().locator('h1').innerText(), i ? 'Page B' : 'Page A');
    const source = p.locator('.compare-source').nth(i);
    await source.locator('summary').click();
    assert.equal(await source.locator('pre').textContent(), html(i ? 'B' : 'A'));
  }
  await click('choose:0');
  await click('view:edit');
  await p.fill('#doc', html('A edited'));
  await click('compare');
  await click('choose:1');
  await p.click('#dialog [data-do="close"].quiet');
  await click('doc');
  assert.equal(await p.inputValue('#doc'), html('A edited'));
  await click('compare');
  await click('choose:1');
  await click('chooseOK');
  await p.reload();
  await p.setViewportSize({ width: 360, height: 820 });
  await click('swap');
  await click('compare');
  for (const width of [360, 410]) {
    await p.setViewportSize({ width, height: 820 });
    for (const sel of ['.comparing', '#right .rfoot']) {
      assert.equal(await p.locator(sel).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
    }
  }
  await click('doc');
  await click('export');
  const [download] = await Promise.all([p.waitForEvent('download'), click('saveWeb')]);
  assert.equal(await readFile(await download.path(), 'utf8'), html('B'));
});

test('The chosen provider survives draft edits and references, but does not follow a different assignment', async (t) => {
  const { p, click } = await setup(t, 'en', true);
  await p.selectOption('#mode', 'single');
  await p.fill('#ask', 'Edit a book review for me.');
  await p.selectOption('#model0', 'sonnet');
  await p.fill('#ask', 'Edit a book review for me!');
  assert.equal(await p.inputValue('#model0'), 'sonnet');
  await click('attach');
  await p.fill('#reference', 'Notes for my review.');
  await click('saveRef');
  assert.equal(await p.inputValue('#model0'), 'sonnet');
  await click('detach');
  assert.equal(await p.inputValue('#model0'), 'sonnet');
  await p.fill('#ask', 'Build a website for a bookstore');
  assert.notEqual(await p.inputValue('#model0'), 'sonnet');
  await p.selectOption('#model0', 'sonnet');
  await p.fill('#ask', '');
  await p.fill('#ask', 'Build a website for a bookstore');
  assert.notEqual(await p.inputValue('#model0'), 'sonnet');
  await p.selectOption('#model0', 'sonnet');
  await click('attach');
  await p.fill('#reference', 'Use the name Bluebird.');
  await click('saveRef');
  assert.deepEqual(await p.evaluate(() => previewTest.calls), []);
  await click('run');
  await p.waitForFunction(() => previewTest.calls.length === 1);
  assert.equal(await p.evaluate(() => previewTest.calls[0].model), models.sonnet);
  await p.evaluate(() => previewTest.reply(0, '<html><body>Bluebird</body></html>'));
  await p.waitForFunction(() => !ui.busy);
});
