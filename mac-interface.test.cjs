'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');

// No installed provider, personal profile, system clipboard, or real save dialog.
function macEnvironment(native) {
  if (window.top !== window) return;
  Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 0 });
  Object.defineProperty(navigator, 'clipboard', { value: undefined });
  document.execCommand = (action) => {
    const area = document.activeElement;
    if (action !== 'copy' || !area.readOnly || window.rejectCopy) return false;
    window.lastCopy = area.value.slice(area.selectionStart, area.selectionEnd);
    return true;
  };
  if (!native) return;
  const events = new EventTarget();
  const emit = (data) => queueMicrotask(() => events.dispatchEvent(new MessageEvent('message', { data })));
  const ready = {
    type: 'ready',
    providers: true,
    antigravity: true,
    usageSources: true,
    models: [],
    available: false,
  };
  window.macLog = [];
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(message) {
      window.macLog.push(message);
      const { op, id } = message;
      if (op === 'ping') emit(ready);
      if (op === 'providers')
        emit({ type: op, id, codex: 'signedOut', claude: 'missing', antigravity: 'unknown' });
      if (op === 'providerAction') emit({ type: op, id, ok: true });
      if (op === 'enableProviders') emit({ ...ready, id, enabled: true });
      if (op === 'exportHtml') emit({ type: 'exported', id, status: window.saveStatus ?? 'done' });
    },
  };
}

async function openOffice(t, language, native = false) {
  const browser =
    process.env.PLUM_TEST_WEBKIT === '1'
      ? await require('playwright').webkit.launch({ headless: true })
      : await launch(language);
  t.after(() => browser.close());
  const p = await browser.newPage({
    locale: language === 'ko' ? 'ko-KR' : 'en-US',
    offline: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  p.setDefaultTimeout(8000);
  await p.addInitScript(macEnvironment, native);
  await p.goto(entry);
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .last()
      .click();
  return { p, click };
}

test('Mac shortcuts work in a Korean layout, preserve IME input and review before sending', async (t) => {
  const { p, click } = await openOffice(t, 'ko');
  assert.equal(await p.innerText('.searchbar kbd'), '⌘ K');
  assert.equal(await p.innerText('.newbtn kbd'), '⌘ I');
  assert.equal(await p.getAttribute('.searchbar', 'aria-keyshortcuts'), 'Meta+K');
  assert.equal(await p.getAttribute('.newbtn', 'aria-keyshortcuts'), 'Meta+I');
  await click('help');
  const help = await p.innerText('#dialog');
  assert.match(help, /⌘\+Enter.*⌘\+I.*⌘\+K/);
  assert.doesNotMatch(help, /Windows|Ctrl/);
  await click('close');
  const ask = p.locator('#ask');
  await ask.fill('이 원고를 다듬어 줘');
  await ask.press('Shift+Enter');
  await ask.press('Meta+k');
  assert.equal(await p.locator('#dialog[open]').count(), 0);
  await ask.evaluate((field) => {
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true })
    );
  });
  assert.equal(await p.evaluate(() => ui.review), false);
  assert.equal(await ask.inputValue(), '이 원고를 다듬어 줘\n');
  assert.match(await p.getAttribute('#review', 'title'), /⌘\+Enter/);
  await ask.press('Meta+Enter');
  assert.equal(await p.evaluate(() => ui.review), true);
  assert.match(await p.innerText('.asideNote'), /macOS/);
  await p.dispatchEvent('body', 'keydown', { key: 'ㅏ', code: 'KeyK', metaKey: true });
  await p.locator('#lookup').waitFor();
  await click('close');
  await p.dispatchEvent('body', 'keydown', { key: 'ㅑ', code: 'KeyI', metaKey: true });
  assert.equal(await ask.inputValue(), '');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'ask');
});

test('Mac setup and manual handoff fit laptop windows, preview local HTML, copy and save via the bridge', async (t) => {
  const { p, click } = await openOffice(t, 'en', true);
  const setup = p.locator('#connections[open]');
  const login = setup.locator('[data-provider="codex"][data-action="login"]');
  await login.waitFor();
  assert.match(await login.innerText(), /Sign-in guide/);
  assert.match(await setup.innerText(), /Terminal on this Mac/);
  for (const [width, height] of [
    [1280, 720],
    [1024, 640],
  ]) {
    await p.setViewportSize({ width, height });
    assert.ok(
      await setup.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight
      )
    );
  }
  await login.click();
  await p.waitForFunction(() => document.querySelector('.setupNotice')?.innerText.includes('Terminal'));
  assert.ok(
    await setup
      .locator('.setupMain')
      .evaluate(
        (main) =>
          main.querySelector('.manualHint').getBoundingClientRect().bottom <=
          main.getBoundingClientRect().bottom
      )
  );
  await setup.locator('[data-action="manual"]').click();
  await setup.waitFor({ state: 'hidden' });
  await click('help');
  assert.match(await p.innerText('#dialog'), /Mac save dialog/);
  await click('close');
  await p.selectOption('#mode', 'single');
  await p.fill('#ask', 'Build a website for a bookshop.');
  await click('manual');
  const text = '<!doctype html><html><body><h1>Books</h1></body></html>';
  await p.fill('#pasted', text);
  await click('accept');
  const preview = p.locator('.webpane iframe');
  assert.equal(await preview.getAttribute('sandbox'), '');
  assert.equal(await preview.contentFrame().locator('h1').innerText(), 'Books');
  await click('copy');
  await p.waitForFunction(() => window.lastCopy);
  assert.equal(await p.evaluate(() => window.lastCopy), text);
  assert.equal(await p.locator('textarea.ghost').count(), 0);
  await p.evaluate(() => (window.rejectCopy = true));
  await click('copy');
  assert.equal(await p.inputValue('#readText'), text);
  await click('close');
  for (const [status, message] of [
    ['canceled', /Save canceled/],
    ['error', /on this Mac/],
    ['done', /File saved/],
  ]) {
    await p.evaluate((s) => (window.saveStatus = s), status);
    await click('export');
    await click('saveWeb');
    await p.waitForFunction(() => !exportId);
    assert.match(await p.innerText('#notice'), message);
  }
  const log = await p.evaluate(() => window.macLog);
  assert.deepEqual(
    log.filter((r) => r.op === 'providerAction').map((r) => [r.provider, r.action]),
    [['codex', 'login']]
  );
  assert.deepEqual(
    log.filter((r) => r.op === 'exportHtml').map((r) => r.text),
    [text, text, text]
  );
  assert.equal(
    log.some((r) => r.op === 'start'),
    false
  );
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
