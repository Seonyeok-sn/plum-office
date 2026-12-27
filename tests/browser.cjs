'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(process.env.PLUM_TEST_ROOT || path.join(__dirname, '..'));
const entry = pathToFileURL(path.join(root, 'index.html')).href;
const edge = path.join(
  process.env['ProgramFiles(x86)'] || '',
  'Microsoft',
  'Edge',
  'Application',
  'msedge.exe'
);

// Each test has an isolated ephemeral profile. No interactive browser or account is needed.
async function launch(language = 'ko') {
  const executablePath =
    process.env.PLUM_TEST_BROWSER ||
    (process.env.PLUM_TEST_CHANNEL !== 'chromium' && process.platform === 'win32' && existsSync(edge)
      ? edge
      : undefined);
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--disable-background-networking', '--disable-sync'],
  });
  const defaults = { offline: true, serviceWorkers: 'block', locale: language === 'en' ? 'en-US' : 'ko-KR' };
  return {
    newPage: (options) => browser.newPage({ ...defaults, ...options }),
    newContext: (options) => browser.newContext({ ...defaults, ...options }),
    close: () => browser.close(),
  };
}
// Compare the committed profile with the restored page. Never force a save or
// restore test data here. Fail at the storage boundary before looking for rows.
async function reloadSavedProfile(page) {
  const snapshot = () =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem(STORE));
      return {
        lock: storageLock,
        error: ui.problem,
        present: saved !== null,
        current: saved?.current === db.current,
        roomsMatch: saved?.items?.length === db.items.length,
        roomIds: db.items.map((room) => room.id).sort(),
        selected: db.current,
        codexEnabled: saved?.providers?.codex === true,
        codexDefault: saved?.codexDefault === true,
      };
    });
  const before = await snapshot();
  assert.equal(before.lock, '', 'Storage locked before reload');
  assert.equal(before.error, false, 'An error was reported before reload');
  assert(
    before.present && before.current && before.roomsMatch,
    'The active profile was not committed before reload'
  );
  await page.reload();
  assert.deepEqual(await snapshot(), before, 'The profile changed when the page was reloaded');
  return before;
}
module.exports = { launch, entry, root, reloadSavedProfile };
