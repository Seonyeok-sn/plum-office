'use strict';
// Use only an extracted copy of the preview. Never connect to an installed provider.
const path = require('node:path');

const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { launch } = require('../tests/browser.cjs');

async function main() {
  const dir = path.resolve(process.argv[2]);
  const browser =
    process.env.PLUM_TEST_WEBKIT === '1'
      ? await require('playwright').webkit.launch({ headless: true })
      : await launch();
  try {
    for (const lang of ['ko', 'en']) {
      for (const file of ['Plum Office Web.html', 'Plum Office.app/Contents/Resources/Web/index.html']) {
        const page = await browser.newPage({
          offline: true,
          locale: lang === 'en' ? 'en-US' : 'ko-KR',
          viewport: { width: 1180, height: 748 },
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('request', (r) => {
          if (/^https?:/.test(r.url())) errors.push('network');
        });
        page.on('console', (m) => {
          if (
            m.type() === 'error' &&
            !m
              .text()
              .startsWith(
                "Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed"
              )
          )
            errors.push(m.text().slice(0, 150));
        });

        const url = pathToFileURL(path.join(dir, file)).href;
        page.setDefaultTimeout(5000);
        const click = (key) =>
          page
            .locator('[data-do="' + key + '"]:visible')
            .last()
            .click();
        await page.goto(url);
        await page.waitForFunction(() => document.querySelector('#bar')?.children.length > 0);
        assert.equal(await page.getAttribute('html', 'lang'), lang);
        assert.equal(await page.evaluate(() => !!window.chrome?.webview), false);
        await page.selectOption('#mode', 'single');
        await page.fill(
          '#ask',
          lang === 'ko' ? '한밤책방 낭독회 웹사이트 만들어줘' : 'Make a website for a bookshop reading.'
        );
        await click('manual');
        const html = require('../site/reading.cjs').reading(lang, 'night');
        await page.fill('#pasted', html);
        await click('accept');
        const preview = page.locator('.webpane iframe');
        const frame = preview.contentFrame();
        assert.equal(await preview.getAttribute('sandbox'), '');
        await frame.locator('h1').waitFor();
        assert.equal(await frame.locator('.art svg').count(), 1);
        assert.equal(await frame.locator('script').count(), 0);
        await frame.locator('summary').click();
        await frame.locator('details[open] p').waitFor();
        await page.reload();
        await page.waitForFunction(() => typeof historyRow === 'function' && !!historyRow()?.doc);
        assert.equal(await page.evaluate(() => historyRow().doc), html);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(lang, file, 'manual handoff, preview and reopen passed');
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
