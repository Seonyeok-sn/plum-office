'use strict';
const { chromium } = require('playwright');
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
    process.env.PLUM_TEST_BROWSER || (process.platform === 'win32' && existsSync(edge) ? edge : undefined);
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
module.exports = { launch, entry, root };
