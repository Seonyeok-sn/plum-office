'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');
const { mockBridge, brief, connectFixture } = require('./tests/bookshop.cjs');
const { models } = require('./pipeline.js');

async function page(t, language, withPlanner) {
  const b = await launch(language);
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1480, height: 947 }, reducedMotion: 'reduce' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await p.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
  if (withPlanner) await p.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
  await p.goto(entry);
  await p.evaluate(() => document.fonts.ready);
  p.setDefaultTimeout(7500);
  return p;
}
async function inspect(p, screens, name) {
  const results = await p.evaluate(async () => {
    const report = await axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    });
    return report.violations.map((v) => ({
      rule: v.id,
      total: v.nodes.length,
      examples: v.nodes.slice(0, 2).map((n) => [n.target.join(' '), n.failureSummary.slice(0, 225)]),
    }));
  });
  if (results.length) screens.push({ name, results });
}

for (const lang of ['en', 'ko']) {
  test('Accessible names, contrast and forms in manual mode (' + lang + ')', async (t) => {
    const p = await page(t, lang, false);
    const screens = [];
    await inspect(p, screens, 'start');
    await p.fill('#ask', lang === 'en' ? 'Write a short invitation.' : '낭독회 초대장을 작성해 줘.');
    await p.press('#ask', 'Control+Enter');
    await inspect(p, screens, 'routing');
    for (const key of ['settings', 'usage', 'building', 'archive', 'directory', 'flows']) {
      await p.evaluate((key) => act(key), key);
      await p.waitForSelector('dialog[open]');
      if (key === 'flows') await p.click('[data-do=flowNew]');
      await inspect(p, screens, key);
      if (key === 'directory') {
        await p.click('[data-skill-action=library]');
        await inspect(p, screens, 'install skills');
        await p.setInputFiles('#pkFile', {
          name: 'SKILL.md',
          mimeType: 'text/markdown',
          buffer: Buffer.from('---\nname: preview\ndescription: Review a menu\n---\nDescribe the menu.'),
        });
        await p.waitForSelector('#pkSource pre');
        await inspect(p, screens, 'skill assignment');
      }
      await p.keyboard.press('Escape');
    }
    await p.setViewportSize({ width: 390, height: 750 });
    await inspect(p, screens, 'narrow');
    await p.evaluate(() => act('archive'));
    await p.setInputFiles(
      '#archiveFile',
      require('node:path').join(__dirname, 'docs', 'workflows.' + lang + '.json')
    );
    await p.waitForSelector('#importConfirm');
    await p.locator('.wf-import summary').last().click();
    await inspect(p, screens, 'workflow intake');
    await p.click('#importConfirm');
    await p.waitForSelector('.wf-use');
    await inspect(p, screens, 'workflow list');
    await p.locator('[data-do^="flowExport:"]').last().click();
    await p.fill('#wfExportName', 'URI');
    await inspect(p, screens, 'workflow export');
    assert.deepEqual(screens, []);
  });
}
test('Accessible names and form controls on the plan, editor and team floor', async (t) => {
  const p = await page(t, 'en', true);
  const screens = [];
  await connectFixture(p, (name) => inspect(p, screens, name));
  const data = await p.evaluate(brief);
  await p.fill('#ask', data.request);
  await p.press('#ask', 'Enter');
  await p.waitForFunction(() => previewTest.calls.length === 1);
  await p.evaluate((plan) => previewTest.reply(0, JSON.stringify(plan)), data.plan);
  await p.waitForFunction(() => historyRow()?.awaiting);
  await inspect(p, screens, 'approval');
  await p.locator('[data-do=editPlan]').first().click();
  await inspect(p, screens, 'editor');
  await p.keyboard.press('Escape');
  await p.locator('[data-do=ceoApprove]').first().click();
  await p.waitForFunction(() => previewTest.calls.length === 4);
  await inspect(p, screens, 'team work');
  await p.click('#briefButton');
  await inspect(p, screens, 'summary');
  assert.deepEqual(screens, []);
});
