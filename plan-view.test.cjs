'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
const { teams } = require('./planner.js');

// Check the actual labels, not the rooms' bounding boxes. Irregular rooms may share
// a bounding box, and a narrow window may put some labels below the fold.
async function checkLabels(home, width) {
  const labels = await home.locator('button.bay[data-bay] .bay-name').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      return {
        id: node.closest('[data-bay]').dataset.bay,
        text: node.innerText.trim(),
        left,
        right,
        top,
        bottom,
        clipped: node.scrollWidth > node.clientWidth + 1,
      };
    })
  );
  const names = new Map([['ceo', 'CEO'], ...teams.map((team) => [team.id, team.name + '팀'])]);
  assert.equal(labels.length, 12);
  assert.deepEqual(labels.map((l) => l.id).sort(), [...names.keys()].sort());
  for (const [index, a] of labels.entries()) {
    assert.ok(a.text.includes(names.get(a.id)), a.id + ' label missing');
    assert.ok(
      !a.clipped && a.right > a.left && a.bottom > a.top && a.left >= 0 && a.right <= width,
      a.id + ' label clipped'
    );
    for (const b of labels.slice(index + 1)) {
      assert.ok(
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
        a.id + ' overlaps ' + b.id
      );
    }
  }
}

test('Office plan labels and controls stay usable across desktop, compact and phone layouts', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  for (const [width, height] of [
    [1440, 900],
    [1050, 686],
    [390, 844],
  ]) {
    await t.test(width + '×' + height, async (sub) => {
      const page = await browser.newPage({
        offline: true,
        serviceWorkers: 'block',
        locale: 'ko-KR',
        viewport: { width, height },
      });
      sub.after(() => page.close());
      page.setDefaultTimeout(4500);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(entry);
      const home = page.locator('.floor-home');
      await home.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await checkLabels(home, width);

      const bay = (id) => home.locator('button.bay[data-bay="' + id + '"]');
      const picked = home.locator('.bay[aria-pressed=true]');
      for (const id of ['ceo', ...teams.map((team) => team.id)]) {
        await bay(id).click();
        assert.equal(await picked.getAttribute('data-bay'), id);
      }
      const design = teams.find((team) => team.id === 'design');
      await bay('design').focus();
      await page.keyboard.press('Enter');
      assert.equal(await picked.getAttribute('data-bay'), 'design');
      assert.ok((await home.locator('.floor-info').innerText()).includes(design.role));
      await page.keyboard.press('Space');
      assert.equal(await picked.count(), 0);
      assert.equal(await home.locator('.floor-info').count(), 0);

      await bay('design').click();
      await home.locator('[data-library=design]').click();
      assert.equal(await page.locator('#dialog .teamInfo h2').innerText(), design.name + '팀');
      await page.keyboard.press('Escape');
      await page.locator('#dialog').waitFor({ state: 'hidden' });
      assert.ok(await home.isVisible());
      assert.deepEqual(errors, []);
    });
  }
});

test('The handoff map shows every team name, including the active SEO chip', async (t) => {
  const { mockBridge, brief, connectFixture } = require('./tests/bookshop.cjs');
  const { models } = require('./pipeline.js');
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1500, height: 942 }, reducedMotion: 'reduce' });
  await page.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
  await page.goto(entry);
  await connectFixture(page);
  const data = await page.evaluate(brief);
  await page.fill('#ask', data.request);
  await page.press('#ask', 'Enter');
  await page.waitForFunction(() => previewTest.calls.length === 1);
  await page.evaluate((plan) => previewTest.reply(0, JSON.stringify(plan)), data.plan);
  await page.locator('[data-do=ceoApprove]').first().click();
  await page.waitForFunction(() => previewTest.calls.length === 4);
  await page.evaluate(
    (replies) => replies.forEach((text, i) => previewTest.reply(i + 1, text)),
    data.replies
  );
  await page.waitForFunction(() => previewTest.calls.length === 5);
  await page.waitForSelector('.floor-inline .plan-path');
  await page.evaluate(() => document.fonts.ready);
  const scope = page.locator('.floor-inline');
  for (const width of [1500, 1520, 1700, 1366, 1920]) {
    await page.setViewportSize({ width, height: 942 });
    await checkLabels(scope, width);
    const names = await scope.locator('.bay-name .cut').evaluateAll((labels) =>
      labels.map((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return {
          name: el.textContent,
          overflow: r.getBoundingClientRect().width - el.getBoundingClientRect().width,
        };
      })
    );
    assert.ok(names.some((item) => item.name === 'SEO팀'));
    assert.deepEqual(
      names.filter((item) => item.overflow > 0.25),
      [],
      'Truncated handoff label at ' + width
    );
  }
});
