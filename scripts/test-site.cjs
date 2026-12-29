'use strict';
// The release gate checks the EXTRACTED website, with no local profiles, network
// requests, file uploads or dependency on a particular publishing destination.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const { launch } = require('../tests/browser.cjs');
const { calculate } = require('./measurements.cjs');
const stats = calculate();
const version = require('../package.json').version;
const dir = path.resolve(process.argv[2] || path.join(__dirname, '../dist/site'));
const sourceOnly = process.argv[3] === '--source-only';
assert(process.argv.length <= (sourceOnly ? 4 : 3), 'Unknown website test mode');
const hasMac = !sourceOnly && fs.existsSync(path.join(dir, 'downloads/Plum-Office-mac-universal.zip'));
const packages = new Map([['source', 'source']]);
if (!sourceOnly) packages.set('windows', 'win-x64');
if (hasMac) packages.set('mac', 'mac-universal');
const attachmentCount = 6 + packages.size;
const read = (f) => fs.readFileSync(path.join(dir, f));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const host = 'https://example.invalid/nested/plum-office/';
const extensions = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  woff2: 'font/woff2',
  png: 'image/png',
  ico: 'image/x-icon',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  zip: 'application/zip',
};
const locales = [
  ['ko', 'index.html'],
  ['en', 'en/index.html'],
];
function inspect() {
  const files = fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(dir, path.join(f.parentPath, f.name)).replaceAll('\\', '/'));
  assert.doesNotMatch(read('404.html').toString('utf8'), /href=["']\.\/["']/i);
  const allow = new Set([
    '.nojekyll',
    'index.html',
    '404.html',
    'en/index.html',
    'assets/app.js',
    'assets/style.css',
    'assets/brand.ico',
    'assets/social.png',
    'assets/pretendard.woff2',
    'assets/pretendard-license.txt',
    'assets/MIT.txt',
    'assets/NOTICE.txt',
    'assets/measurements.json',
    'assets/measurements.csv',
    'assets/outputs.json',
    'assets/event-a.png',
    'assets/event-b.png',
  ]);
  for (const [lang, file] of locales) {
    const html = read(file).toString('utf8');
    assert(
      html.includes('lang="' + lang + '"') &&
        html.includes('v' + version) &&
        html.includes('v' + stats.version)
    );
    if (sourceOnly) {
      assert.doesNotMatch(html, /Plum-Office-(?:win-x64|mac-universal)\.zip|data-download="(?:windows|mac)"/);
      assert(html.includes(lang === 'ko' ? '소스 받기' : 'Get source'));
    }
    assert(html.includes('href="https://github.com/plumspace/plum-office"'));
    assert(
      html.includes(
        'href="https://plumspace.github.io/plum-office/tour/' + (lang === 'ko' ? '' : 'en/') + '"'
      )
    );
    assert(
      html.includes('property="og:image" content="https://plumspace.github.io/plum-office/assets/social.png"')
    );
    assert(
      read('assets/social.png').equals(fs.readFileSync(path.join(__dirname, '../docs/brand/social.png')))
    );
    const ids = Array.from(html.matchAll(/\bid="([^"]*)"/g), (m) => m[1]);
    assert.equal(ids.length, new Set(ids).size, 'Duplicate ID');
    for (const [, s] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      if (s.startsWith('#')) {
        assert(ids.includes(s.substring(1)), 'Missing section ' + s);
        continue;
      }
      if (s.startsWith('https://')) {
        if (
          s === 'https://github.com/plumspace/plum-office' ||
          s === 'https://plumspace.github.io/plum-office/tour/' + (lang === 'ko' ? '' : 'en/')
        )
          continue;
        assert(
          [
            'developers.openai.com',
            'help.openai.com',
            'antigravity.google',
            'code.claude.com',
            'developer.microsoft.com',
          ].includes(new URL(s).hostname)
        );
        continue;
      }
      const destination = path.posix.join(path.posix.dirname(file), s);
      assert(files.includes(destination), 'Unknown site reference ' + destination);
    }
    for (const name of ['approval', 'editor', 'handoff', 'comparison', 'skills'])
      for (const suffix of ['', '-detail']) {
        const image = name + suffix + '-' + lang + '.png';
        allow.add('assets/' + image);
        assert.equal(
          hash(read('assets/' + image)),
          hash(fs.readFileSync(path.join(__dirname, '../docs/images', image))),
          image
        );
      }
    for (const edition of ['night', 'paper']) {
      const f = 'assets/reading-' + edition + '-' + lang;
      allow.add(f + '.png');
      allow.add(f + '.html');
      assert.equal(read(f + '.html').toString('utf8'), require('../site/reading.cjs').reading(lang, edition));
    }
    allow.add('assets/workflows.' + lang + '.json');
  }
  for (const type of packages.values()) {
    const file = 'downloads/Plum-Office-' + type + '.zip';
    const digest = hash(read(file));
    allow.add(file);
    allow.add(file + '.sha256');
    assert.equal(
      read(file + '.sha256')
        .toString('utf8')
        .trim()
        .toLowerCase(),
      digest + '  ' + path.basename(file).toLowerCase()
    );
    for (const [, page] of locales) assert(read(page).toString('utf8').includes(digest));
  }
  assert.deepEqual(files.sort(), [...allow].sort());
  for (const f of files.filter((f) => /\.(js|json|css|html|csv|txt)$/.test(f))) {
    const raw = read(f).toString('utf8');
    assert(
      !/(?:[A-Z]:[\\/]+Users[\\/]|file:\/{2}|BEGIN [A-Z]+ PRIVATE KEY|localhost:[0-9]|sk-[a-z0-9]{24}|\.checks[\\/])/iu.test(
        raw
      ),
      'Sensitive instance data in ' + f
    );
    assert(!raw.includes('\0'));
  }
  for (const f of [
    'outputs.json',
    'measurements.json',
    'measurements.csv',
    'workflows.en.json',
    'workflows.ko.json',
  ])
    assert.equal(hash(read('assets/' + f)), hash(fs.readFileSync(path.join(__dirname, '../docs', f))));
  for (const k of ['a', 'b'])
    assert.equal(
      hash(read('assets/event-' + k + '.png')),
      hash(fs.readFileSync(path.join(__dirname, '../docs/images/event-' + k + '.png')))
    );
  console.log(files.length + ' site files verified. Both locales and download hashes agree.');
}
async function wcag(p, label) {
  const failures = await p.evaluate(async () => {
    // Use rendered styles. Re-fetching a stylesheet over file: is blocked
    // by the website's connect-src policy, which must stay in force here.
    const result = await axe.run({
      preload: false,
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    });
    return result.violations.map((r) => [
      r.id,
      r.nodes.slice(0, 3).map((node) => [node.target, node.failureSummary]),
    ]);
  });
  assert.deepEqual(failures, [], label + ' ' + JSON.stringify(failures));
}
async function receive(p, link, expected, name) {
  const original = p.url();
  assert(await link.isVisible(), 'Download not visible for ' + name);
  const [download] = await Promise.all([p.waitForEvent('download'), link.click()]);
  assert.equal(download.suggestedFilename(), name);
  const stream = await download.createReadStream();
  const received = [];
  for await (const chunk of stream) received.push(chunk);
  assert.equal(hash(Buffer.concat(received)), hash(expected));
  assert.equal(p.url(), original, 'A file must not replace the current page');
}
async function downloads(p) {
  const ko = (await p.locator('html').getAttribute('lang')) === 'ko';
  for (const [kind, suffix] of packages) {
    const link = p.locator('[data-download=' + kind + ']');
    assert(await link.isVisible());
    assert.equal(path.posix.basename(await link.getAttribute('href')), 'Plum-Office-' + suffix + '.zip');
    if (kind === 'source') continue;
    const status = 'download-status-' + kind;
    const info = 'download-info-' + kind;
    assert.equal(await link.getAttribute('aria-describedby'), status + ' ' + info);
    const badge = p.locator('#' + status);
    const notice = p.locator('#' + info);
    assert((await badge.isVisible()) && (await notice.isVisible()));
    if (kind === 'windows') assert.match(await badge.innerText(), ko ? /발행자 서명 없음/ : /Unsigned/);
    if (kind === 'mac') {
      assert.match(await badge.innerText(), ko ? /실기 미검증/ : /Untested/);
      const text = await notice.innerText();
      assert.match(text, ko ? /임시 서명만/ : /Ad hoc signature only/);
      assert.match(
        text,
        ko ? /개발자 ID 서명과 공증은 없/ : /without Developer ID signing or Apple notarization/
      );
      assert.match(text, ko ? /실제 Mac에서는 아직 테스트하지 않/ : /Not tested on a physical Mac/);
    }
  }
  // A local JSON link can navigate to the raw file instead of saving it in Edge.
  // Exercise the visible controls with the same bytes served by a static host.
  for (const heading of await p.locator('details.hash > summary').all()) await heading.click();
  const small = p.locator('a[download][data-attachment]');
  assert.equal(await small.count(), attachmentCount);
  for (const link of await small.all()) {
    const file = (await link.getAttribute('href')).replace(/^\.\.\//, '');
    await receive(p, link, read(file), path.posix.basename(file));
  }
  for (const kind of packages.keys()) {
    const a = p.locator('[data-download=' + kind + ']');
    const name = path.posix.basename(await a.getAttribute('href'));
    const data = read('downloads/' + name);
    await receive(p, a, data, name);
    await p.setInputFiles('#verify-file', { name: 'renamed.zip', mimeType: 'application/zip', buffer: data });
    await p.waitForSelector('#file-status[data-state="ok"]');
    assert((await p.innerText('#file-status')).includes(name));
    const damaged = Buffer.from(data);
    damaged[0] ^= 1;
    await p.setInputFiles('#verify-file', { name, mimeType: 'application/zip', buffer: damaged });
    await p.waitForSelector('#file-status[data-state="bad"]');
  }
  await p.setInputFiles('#verify-file', {
    name: 'other.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('other'),
  });
  assert.equal(await p.getAttribute('#file-status', 'data-state'), 'bad');
}
async function measure(p) {
  const body = await p.evaluate(() => {
    const rect = (x) => x.getBoundingClientRect();
    const pins = [...document.querySelectorAll('.pin:not([hidden])')];
    const collision = pins.some((item, i) =>
      pins.slice(0, i).some((other) => {
        const a = rect(item),
          b = rect(other);
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      })
    );
    const issues = [
      ...document.querySelectorAll(
        '.drawing,main,.frame,.top,.asset,.report,.measure-row,.case-buttons,.scene-list,.skill-lab,.lab-map,.doc-row,.target-row,.lab-result,.flow-steps,.viewer,.view-actions,button,h1,h2,code,.digest-actions,.original-pair,.original-pair figure'
      ),
    ]
      .filter((el) => el.clientWidth && el.scrollWidth - el.clientWidth > 2)
      .map((el) => el.className || el.tagName);
    return {
      collision,
      issues,
      width: document.documentElement.scrollWidth - innerWidth,
      stacked:
        Math.abs(
          rect(document.querySelector('.cta .primary')).top -
            rect(document.querySelector('.cta .secondary')).top
        ) > 2,
    };
  });
  return body;
}
async function checkStudy(p) {
  for (const [key, pair] of Object.entries(stats.results)) {
    await p.click('[data-case=' + key + ']');
    const area = p.locator('[data-results=' + key + ']');
    assert(await area.isVisible());
    for (const toggle of [false, true]) {
      await p.setChecked('#cache', toggle);
      for (const field of [
        'calls',
        'total',
        'raw',
        'cached',
        'output',
        toggle ? 'noDiscountApi' : 'api',
        toggle ? 'noDiscountCredits' : 'credits',
      ]) {
        const row = area.locator('[data-value=' + field + ']');
        assert(await row.isVisible());
        const v = await row.locator(':scope > span').allInnerTexts();
        assert.deepEqual(
          v.map((f) => Number(f.replace(/[,$]/g, ''))),
          [pair.a[field], pair.b[field]]
        );
        const a = pair.a[field],
          b = pair.b[field],
          diff = a ? ((b - a) * 100) / a : null;
        const expected =
          diff == null ? '—' : (diff < 0 ? '−' : diff > 0 ? '+' : '') + Math.abs(diff).toFixed(1) + '%';
        assert.equal(await row.locator('b').innerText(), expected);
      }
    }
    const breakdown = stats.breakdown[key];
    const stage = p.locator('.planning [data-stage]:visible');
    assert.equal(await stage.getAttribute('data-stage'), key);
    assert((await stage.innerText()).includes(breakdown.planning.total.toLocaleString('en-US')));
    for (const flat of [true, false]) {
      await p.setChecked('#cache', flat);
      const price = flat ? 'noDiscountApi' : 'api';
      const description = await stage.locator('[data-price]:visible').innerText();
      assert(description.includes('$' + String(breakdown.planning[price])));
      assert(description.includes(((100 * breakdown.planning[price]) / pair.a[price]).toFixed(1) + '%'));
    }
    assert.doesNotMatch(await area.locator('.unknown').innerText(), /[$\d]/);
    if (key === 'event') assert.match(await area.locator('.quality').innerText(), /29/);
  }
}
async function checkPlayground(p, lang) {
  // Exercise both copy paths without reading or writing the host clipboard.
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.sampleCopy = text;
        },
      },
    });
  });
  await p.click('.version');
  assert.equal(new URL(p.url()).hash, '#skills');
  const command = 'npx skills add vercel-labs/agent-skills --skill web-design-guidelines';
  await p.click('[data-copy-skill]');
  assert.equal(await p.evaluate(() => window.sampleCopy), command);
  await p.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error('Blocked');
    };
  });
  await p.click('[data-copy-skill]');
  assert.equal(await p.evaluate(() => getSelection().toString()), command);
  await p.evaluate(() => getSelection().removeAllRanges());

  const checkLength = async (value) => {
    assert.equal(
      await p.innerText('#skill-length'),
      value.toLocaleString('en-US') + (lang === 'ko' ? '자' : ' chars')
    );
  };
  await checkLength(1809);
  await p.check('#skill-reference');
  await checkLength(9850);
  await p.check('[data-recipient=product]');
  assert.equal(await p.locator('.outgoing .linked').count(), 2);
  await p.focus('.skill-power');
  await p.keyboard.press('Space');
  await checkLength(0);
  assert.equal(await p.getAttribute('.skill-power', 'aria-checked'), 'false');
  assert(await p.isChecked('[data-recipient=product]'));
  await p.keyboard.press('Enter');
  await checkLength(9850);
  for (const id of ['design', 'product']) await p.uncheck('[data-recipient=' + id + ']');
  await checkLength(0);
  await p.check('[data-recipient=seo]');
  await checkLength(9850);
  assert.match(await p.innerText('#scope-message'), /SEO/);
  await p.click('[data-reset-skill]');
  assert.deepEqual(
    await p.locator('[data-recipient]:checked').evaluateAll((a) => a.map((i) => i.dataset.recipient)),
    ['design']
  );
  assert(!(await p.isChecked('#skill-reference')));
  await checkLength(1809);

  const originalScene = await p.getAttribute('.shot:visible', 'data-image');
  const originalFrame = await p.getAttribute('.viewer', 'data-closeup');
  const originalSource = await p.getAttribute('.shot:visible img', 'src');
  const unchangedGallery = async () => {
    assert.equal(await p.getAttribute('.shot:visible', 'data-image'), originalScene);
    assert.equal(await p.getAttribute('.viewer', 'data-closeup'), originalFrame);
    assert.equal(await p.getAttribute('.shot:visible img', 'src'), originalSource);
  };
  await p.click('.skill-screen');
  assert((await p.getAttribute('#lightbox img', 'src')).endsWith('skills-' + lang + '.png'));
  await unchangedGallery();
  await p.keyboard.press('ArrowRight');
  assert((await p.getAttribute('#lightbox img', 'src')).endsWith('comparison-' + lang + '.png'));
  await unchangedGallery();
  await p.click('[data-prev]');
  assert((await p.getAttribute('#lightbox img', 'src')).endsWith('skills-' + lang + '.png'));
  await p.click('[data-fit]');
  assert(await p.locator('#lightbox.actual').isVisible());
  await p.keyboard.press('Escape');
  await p.waitForSelector('.skill-screen:focus');
  await unchangedGallery();
  await p.click('[data-closeup-choice=false]');
  assert.equal(await p.getAttribute('.viewer', 'data-closeup'), 'false');
  await p.click('[data-closeup-choice=true]');
  assert.equal(await p.getAttribute('.viewer', 'data-closeup'), 'true');
  await p.locator('.shot:visible').focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.shot:visible:focus');
  assert.equal(
    await p.locator('.shot:visible img').evaluate((img) => img.src),
    await p.locator('#lightbox img').evaluate((img) => img.src)
  );

  await p.click('[data-event-study]');
  assert.equal(await p.getAttribute('[data-case=event]', 'aria-pressed'), 'true');
  const storyResult = p.locator('[data-stage=event]');
  assert.equal(await storyResult.locator('.main-delta').innerText(), '−22.4%');
  assert.deepEqual(
    await storyResult
      .locator('.token-band b')
      .allInnerTexts()
      .then((texts) => texts.map((s) => s.split(' ')[0])),
    ['92,215', '71,594']
  );
  assert.equal(await p.locator('#workflow.pinned').count(), 0);
  assert.equal(
    await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length),
    0
  );
}
async function checkScrollReplay(b, lang, file) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });
  const faults = [];
  p.setDefaultTimeout(9000);
  p.on('pageerror', (error) => faults.push(error.message));
  p.on('request', (r) => {
    if (!r.url().startsWith('file:')) faults.push('Unexpected network request');
  });
  await p.addInitScript(() => {
    window.siteAnimations = [];
    document.addEventListener('animationstart', (e) => window.siteAnimations.push(e.animationName));
  });
  await p.goto(pathToFileURL(path.join(dir, file)).href);
  await p.evaluate(async () => {
    await document.fonts.ready;
  });
  const move = async (ratio) => {
    await p.evaluate((fraction) => {
      const story = document.getElementById('workflow');
      const floor = document.getElementById('floor');
      const y =
        window.scrollY +
        story.getBoundingClientRect().top -
        parseFloat(story.style.getPropertyValue('--stick-top'));
      window.scrollTo({ top: y + (story.offsetHeight - floor.offsetHeight) * fraction, behavior: 'instant' });
    }, ratio);
  };
  const steps = async () => {
    await p.waitForSelector('#workflow.pinned');
    const initialHeight = await p.locator('#floor').evaluate((el) => el.offsetHeight);
    for (const [portion, phase] of [
      [0.02, 0],
      [0.29, 1],
      [0.66, 2],
      [0.94, 3],
      [0.31, 1],
      [0.07, 0],
    ]) {
      await move(portion);
      await p.waitForFunction(
        (expected) => document.querySelector('#floor').dataset.phase === String(expected),
        phase
      );
      assert.equal(
        await p.locator('#floor').evaluate((el) => el.offsetHeight),
        initialHeight,
        'Replay height must stay constant even when translations wrap'
      );
      assert.equal(await p.locator('#workflow.pinned').count(), 1);
      assert.equal(await p.getAttribute('[data-phase-choice="' + phase + '"]', 'aria-pressed'), 'true');
      assert.equal(await p.getAttribute('[data-narrative]:visible', 'data-narrative'), String(phase));
      assert.equal(await p.locator('.pin:visible').count(), phase === 3 ? 4 : 5);
      if (phase === 1) assert.equal(await p.locator('.plan-path.selected[data-from=ceo]').count(), 3);
      if (phase === 2) assert.equal(await p.locator('.plan-path.selected[data-to=product]').count(), 3);
    }
  };
  await steps();
  await p.click('[data-pin=marketing]');
  await move(0.6);
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))
  );
  assert.equal(await p.getAttribute('#floor', 'data-focus'), 'marketing');
  await p.locator('[data-resume]').focus();
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelector('#floor').dataset.phase === '2');
  assert(!(await p.isVisible('[data-resume]')));
  await p.click('[data-pin=marketing]');
  await p.evaluate(() => document.querySelector('#skills').scrollIntoView({ behavior: 'instant' }));
  await p.waitForSelector('.skill-lab.arrived');
  await p.waitForFunction(() => window.siteAnimations.includes('transfer'));
  await p.waitForFunction(() => document.querySelector('[data-language]').hash === '#skills');
  await move(0.06);
  await p.waitForFunction(() => document.querySelector('#floor').dataset.focus === 'ceo');
  await p.setViewportSize({ width: 390, height: 844 });
  await steps();
  await p.setViewportSize({ width: 390, height: 694 });
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))
  );
  const shortPinned = await p.locator('#workflow.pinned').count();
  if (shortPinned) await steps();
  else {
    for (const phase of [0, 1, 2, 3]) {
      await p.click('[data-phase-choice="' + phase + '"]');
      assert.equal(await p.getAttribute('#floor', 'data-phase'), String(phase));
      assert.equal(await p.locator('#workflow.pinned').count(), 0);
    }
  }
  await p.setViewportSize({ width: 667, height: 320 });
  await p.waitForSelector('#workflow:not(.pinned)');
  await p.evaluate(() => document.querySelector('#workflow').scrollIntoView({ behavior: 'instant' }));
  await p.waitForFunction(() => document.querySelector('[data-language]').hash === '#workflow');
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.waitForSelector('#workflow.pinned');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.waitForSelector('#workflow:not(.pinned)');
  assert.deepEqual(faults, []);
  await p.close();
  console.log(
    lang +
      ' scroll replay passed in both directions, including manual selection, short viewports and reduced motion.'
  );
}

// Lazy images can be visible before the browser starts the requested load.
// Verify the selected resource, then decode it and still fail on a broken PNG.
async function decodedShot(page, selector, expected) {
  const photo = page.locator(selector);
  await photo.scrollIntoViewIfNeeded();
  await page.waitForFunction((target) => {
    const img = document.querySelector(target);
    return img?.complete && img.currentSrc === img.src;
  }, selector);
  const file = await photo.evaluate(async (img) => {
    await img.decode();
    return img.currentSrc.split('/').pop();
  });
  assert.equal(file, expected);
  return photo;
}
async function local(b, lang, file) {
  const page = await b.newPage({
    viewport: { width: 1480, height: 954 },
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  const faults = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => faults.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) faults.push('External ' + r.url());
  });
  page.on('console', (m) => {
    if (m.type() === 'error') faults.push(m.text().slice(0, 150));
  });
  await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
  await page.goto(pathToFileURL(path.join(dir, file)).href);
  await page.evaluate(async () => {
    await document.fonts.ready;
    return true;
  });
  assert.equal(await page.getAttribute('html', 'lang'), lang);
  assert(await page.evaluate(() => document.fonts.check('500 18px Pretendard')));
  await wcag(page, lang + ' dark');
  await page.click('[data-side-choice=b]');
  assert.equal(await page.locator('.pin:visible').count(), 4);
  assert.match(await page.innerText('[data-count=b]'), /71,594/);
  await page.click('[data-pin=seo]');
  assert.match(await page.innerText('.pin-readout:visible'), /14,575/);
  await page.click('[data-next-team]');
  assert.equal(await page.getAttribute('#floor', 'data-focus'), 'product');
  await page.click('[data-side-choice=a]');
  assert.match(await page.innerText('.pin-readout:visible'), /20,167/);
  assert.equal(await page.locator('.pin:visible').count(), 5);
  await page.click('[data-pin=design]');
  assert.match(await page.innerText('.pin-readout:visible'), /18,919/);
  for (const scene of ['approval', 'editor', 'skills', 'comparison', 'handoff']) {
    await page.click('[data-scene=' + scene + ']');
    for (const detail of [false, true]) {
      await page.click('[data-closeup-choice=' + detail + ']');
      const key = scene + (detail ? '-detail-' : '-') + lang + '.png';
      const photo = await decodedShot(page, '#shot-' + scene + ' img', key);
      const density = await photo.evaluate((img) => {
        const rect = img.getBoundingClientRect();
        return {
          width: img.naturalWidth / rect.width,
          height: img.naturalHeight / rect.height,
          contained: rect.width > 0 && rect.width <= img.parentElement.clientWidth + 1,
        };
      });
      assert(density.contained && Math.min(density.width, density.height) >= (detail ? 3 : 2), key);
      await page.click('[data-open-shot]');
      await page.waitForSelector('dialog[open]');
      const zoom = await decodedShot(page, '#lightbox img', key);
      await page.click('[data-fit]');
      assert(await zoom.evaluate((img) => img.width * devicePixelRatio <= img.naturalWidth + 1));
      if (detail) {
        await page.keyboard.press('ArrowRight');
        assert(!(await zoom.getAttribute('src')).endsWith(key));
        assert((await zoom.getAttribute('src')).endsWith('-detail-' + lang + '.png'));
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog[open]').count(), 0);
    }
  }
  await checkPlayground(page, lang);
  await checkStudy(page);
  await page.click('.source-links a[href="#outputs"]');
  await page.waitForSelector('#outputs[open]');
  const originals = require('../docs/outputs.json');
  for (const task of ['notice', 'decision', 'event']) {
    const pair = page.locator('#original-' + task + ' + div figure');
    assert.equal(await pair.count(), 2);
    for (const [i, k] of ['a', 'b'].entries()) {
      const group = pair.nth(i);
      if (task !== 'event') assert.equal(await group.locator('p').textContent(), originals[task][k]);
      else {
        assert.equal(
          path.posix.basename(await group.locator('.original-link').getAttribute('href')),
          'event-' + k + '.png'
        );
        assert.equal(read('assets/event-' + k + '.png').readUInt32BE(16), 680);
      }
    }
  }
  await page.click('footer a[href="#privacy"]');
  await page.waitForSelector('#privacy[open]');
  await page.click('#privacy summary');
  await page.waitForSelector('#privacy:not([open])');
  await page.click('footer a[href="#privacy"]');
  await page.waitForSelector('#privacy[open]');
  await downloads(page);
  await page.evaluate(() =>
    document.querySelectorAll('details').forEach((n) => {
      n.open = true;
    })
  );
  const problems = [];
  for (const width of [
    1920, 1512, 1366, 1174, 1060, 1036, 970, 914, 900, 899, 810, 768, 680, 641, 630, 550, 496, 495, 430, 393,
    375, 360, 350, 320,
  ]) {
    await page.setViewportSize({ width, height: 834 });
    const r = await measure(page);
    if (r.collision || r.width > 0 || r.issues.length || r.stacked) problems.push({ at: width, ...r });
  }
  assert.deepEqual(problems, [], lang + ' ' + JSON.stringify(problems));
  await page.focus('.menu-switch');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#tour');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#skills');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#numbers');
  await page.keyboard.press('Escape');
  assert(await page.locator('.menu-switch').evaluate((b) => document.activeElement === b));
  await page.click('.menu-switch');
  assert.equal(await page.getAttribute('.menu-switch', 'aria-expanded'), 'true');
  await page.click('nav a[href="#numbers"]');
  assert.equal(await page.getAttribute('.menu-switch', 'aria-expanded'), 'false');
  const atStudy = await page.evaluate(() => window.scrollY);
  await page.click('.theme-switch');
  assert.equal(await page.getAttribute('.theme-switch', 'aria-pressed'), 'true');
  assert.equal(
    await page.evaluate(() => window.scrollY),
    atStudy,
    'Toolbar focus changed the reading position'
  );
  await wcag(page, lang + ' light mobile');
  await page.click('[data-language]');
  await page.waitForURL(
    (u) =>
      u.hash === '#numbers' &&
      u.pathname.endsWith('index.html') &&
      u.pathname.endsWith('/en/index.html') === (lang === 'ko')
  );
  assert.equal(await page.getAttribute('html', 'lang'), lang === 'ko' ? 'en' : 'ko');
  assert.deepEqual(faults, []);
  console.log(
    lang +
      ' offline smoke passed. Interactive plan, gallery, 4 paired views, 24 widths, light and dark, ' +
      attachmentCount +
      ' file attachments and ' +
      packages.size +
      ' ZIP download(s) including tamper checks.'
  );
  await page.close();
}
async function subpath(b) {
  const p = await b.newPage({ viewport: { width: 1080, height: 800 }, reducedMotion: 'reduce' });
  const faults = [];
  // Simulate a hosted project under two arbitrary path segments without sockets.
  await p.route('**/*', (route) => {
    const u = route.request().url();
    if (!u.startsWith(host)) {
      faults.push(u);
      return route.abort();
    }
    const key = u.substring(host.length) || 'index.html';
    if (!/^[\w./-]+$/.test(key) || key.includes('..')) {
      faults.push(key);
      return route.abort();
    }
    return route.fulfill({
      body: read(key),
      contentType: extensions[path.extname(key).slice(1)] || 'application/octet-stream',
    });
  });
  p.on('pageerror', (e) => faults.push(e.message));
  await p.goto(host);
  await p.click('[data-language]');
  await p.waitForURL(host + 'en/index.html');
  await p.click('[data-side-choice=b]');
  await p.click('[data-scene=editor]');
  await decodedShot(p, '#shot-editor img', 'editor-detail-en.png');
  for (const [id, suffix] of packages) {
    assert.equal(
      await p.locator('[data-download=' + id + ']').evaluate((a) => a.href),
      host + 'downloads/Plum-Office-' + suffix + '.zip'
    );
  }
  assert.equal(await p.locator('a.pack').evaluate((a) => a.href), host + 'assets/workflows.en.json');
  assert.deepEqual(faults, []);
  await p.close();
  const simple = await b.newPage({ javaScriptEnabled: false, viewport: { width: 375, height: 810 } });
  await simple.goto(pathToFileURL(path.join(dir, 'index.html')).href);
  for (const kind of packages.keys())
    assert(await simple.locator('[data-download=' + kind + ']').isVisible());
  assert(await simple.locator('[data-results=all]').isVisible());
  assert(await simple.locator('.cta .primary').isVisible());
  assert.equal(await simple.locator('.tour-static a:visible').count(), 5);
  assert.equal(await simple.locator('.scene-list button:visible').count(), 0);
  assert(await simple.locator('.pins').evaluate((n) => n.inert));
  await simple.locator('#outputs summary').click();
  assert.equal(await simple.locator('#outputs figure:visible').count(), 6);
  assert(!(await simple.locator('.theme-switch').isVisible()));
  assert(await simple.locator('#skill-reference').isDisabled());
  assert(await simple.locator('#sample-command').isVisible());
  assert.match(await simple.innerText('.skill-lab'), /9,850/);
  await simple.close();
  console.log('Nested static hosting and script-free content passed offline.');
}
(async () => {
  inspect();
  const browser = await launch();
  try {
    for (const [lang, file] of locales) await local(browser, lang, file);
    for (const [lang, file] of locales) await checkScrollReplay(browser, lang, file);
    await subpath(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
