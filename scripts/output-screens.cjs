'use strict';
// Keep the two raw paired outputs distinct from both localized design studies. This script
// never imports workspace files, visits a URL, or runs JavaScript in the page.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tests/browser.cjs');
const { event } = require('../docs/outputs.json');
const { calculate } = require('./measurements.cjs');
const study = calculate().results.event;
async function main() {
  const browser = await launch();
  try {
    for (const k of ['a', 'b']) {
      const page = await browser.newPage({
        javaScriptEnabled: false,
        viewport: { width: 680, height: 440 },
        deviceScaleFactor: 1,
      });
      const blocked = [];
      await page.route('**/*', (route) => {
        blocked.push(route.request().url());
        return route.abort();
      });
      const html = event[k];
      assert.doesNotMatch(
        html,
        /<\s*(script|iframe|embed|object|link|base|svg|form|audio|img|video|canvas)|\bsrc\s*=|url\s*\(|https?:|@import|http-equiv/i
      );
      assert.equal(Array.from(html).length, study[k].characters);
      await page.setContent(html);
      assert.equal(await page.locator('h1').count(), 1);
      assert.equal(await page.locator('meta[name=description]').count(), 1);
      assert((await page.title()).includes('한밤책방 낭독회'));
      const body = await page.innerText('body');
      for (const value of ['4월 12일 오후 7시', '2층 낭독실', '선착순 20명', '매장 카운터', '무료'])
        assert(body.includes(value));
      for (const width of [320, 390, 680]) {
        await page.setViewportSize({ width, height: 440 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert.deepEqual(blocked, []);
      await page.screenshot({
        path: path.resolve(__dirname, '../docs/images/event-' + k + '.png'),
        fullPage: true,
        animations: 'disabled',
      });
      console.log(
        k,
        Array.from(html).length,
        await page.evaluate(() => document.documentElement.scrollHeight)
      );
      await page.close();
    }
    for (const lang of ['ko', 'en'])
      for (const edition of ['night', 'paper']) {
        const page = await browser.newPage({
          javaScriptEnabled: false,
          viewport: { width: 1360, height: 700 },
        });
        const blocked = [];
        await page.route('**/*', (route) => {
          blocked.push(route.request().url());
          return route.abort();
        });
        const html = require('../site/reading.cjs').reading(lang, edition);
        assert.doesNotMatch(
          html,
          /<\s*(?:script|iframe|embed|object|form|link|audio|img|video|canvas)\b|\bsrc\s*=|@import|https?:\/(?!\/www\.w3\.org\/2000\/svg)/i
        );
        assert(html.length < 100000);
        await page.setContent(html);
        assert.equal(await page.locator('h1').count(), 1);
        for (const width of [320, 375, 610, 680, 768, 1024, 1360]) {
          await page.setViewportSize({ width, height: 700 });
          for (const open of [true, false]) {
            await page.locator('summary').click();
            assert.equal(await page.locator('details p').isVisible(), open);
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          }
        }
        assert.deepEqual(blocked, []);
        const name = `reading-${edition}-${lang}.png`;
        await page.screenshot({
          path: path.resolve(__dirname, '../docs/images', name),
          fullPage: true,
          animations: 'disabled',
        });
        console.log(name, html.length);
        await page.close();
      }
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
