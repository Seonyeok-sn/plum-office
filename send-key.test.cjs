'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');

// Fresh offline Edge profiles. No real WebView, credentials or model calls.
function keyboardHost(available) {
  const events = new EventTarget(),
    calls = [];
  const emit = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  window.keyboardHost = {
    calls,
    finish: (result) => emit({ id: calls.at(-1).id, ...result }),
  };
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', 'auto');
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(data) {
      if (data.op === 'ping')
        queueMicrotask(() => emit({ type: 'ready', available: true, models: available, parallel: 3 }));
      if (data.op === 'start') calls.push(data);
    },
  };
}

test('Enter follows the displayed composer action and protects drafts during composition and review', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 900 },
  });
  await page.addInitScript(keyboardHost, Object.values(models));
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(5000);
  await page.goto(entry);
  const ask = page.locator('#ask'),
    submit = page.locator('#review');
  const calls = () => page.evaluate(() => keyboardHost.calls);
  const finish = (result) => page.evaluate((value) => keyboardHost.finish(value), result);
  await ask.press('Enter');
  assert.equal(await ask.inputValue(), '');
  await ask.fill('1마일은 몇 km야?');
  await ask.press('Shift+Enter');
  assert.equal(await ask.inputValue(), '1마일은 몇 km야?\n');
  assert.equal(await submit.getAttribute('data-do'), 'instant');
  await ask.evaluate((el) => {
    for (const flags of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...flags })
      );
    }
  });
  await ask.press('Control+Enter');
  assert.equal(await page.evaluate(() => ui.review), true);
  assert.equal((await calls()).length, 0);
  await ask.press('Enter');
  assert.equal((await calls()).length, 1);
  assert.equal((await calls())[0].model, models.luna);
  assert.equal(await ask.isDisabled(), true);
  await finish({ type: 'done', text: '1.609344 km' });
  await page.locator('#feed article.reading').waitFor();
  assert.match(await page.locator('#feed').innerText(), /1\.609344 km/);
  await ask.fill('1kg은 몇 g이야?');
  assert.equal(await submit.getAttribute('data-do'), 'instant');
  await ask.press('Enter');
  assert.equal((await calls()).length, 2);
  await finish({ type: 'error', message: '연결 확인 필요' });
  await page.locator('#feed .stepbody').filter({ hasText: '연결 확인 필요' }).waitFor();
  assert.equal(await ask.isDisabled(), false);
  await page.locator('[data-do="new"]').click();
  await ask.fill('여름 전시 웹사이트 만들어줘');
  assert.equal(await submit.getAttribute('data-do'), 'review');
  await ask.press('Enter');
  assert.equal(await page.evaluate(() => ui.review), true);
  assert.equal((await calls()).length, 2);
  await page.locator('[data-do="new"]').click();
  await page.locator('[data-do="attach"]').click();
  const ref = page.locator('#reference');
  await ref.fill('참고 자료');
  await ref.press('Enter');
  assert.equal(await ref.inputValue(), '참고 자료\n');
  await page.locator('[data-do="saveRef"]').click();
  await ask.fill('1마일은 몇 km야?');
  assert.equal(await submit.getAttribute('data-do'), 'review');
  await ask.press('Enter');
  assert.equal(await page.evaluate(() => ui.review), true);
  assert.equal((await calls()).length, 2);
  assert.deepEqual(errors, []);
});
