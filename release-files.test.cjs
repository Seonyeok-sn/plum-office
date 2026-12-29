'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const files = read('scripts/source-files.txt').trimEnd().split(/\r?\n/);
const publicFiles = new Set(files);
const listed = (name) => assert.ok(publicFiles.has(name), 'Missing public file ' + name);

test('the reviewed source list contains unique regular files and excludes local artifacts', () => {
  assert.deepEqual(files, files.slice().sort());
  assert.equal(new Set(files.map((file) => file.toLowerCase())).size, files.length);
  for (const file of files) {
    assert.match(file, /^[\p{L}\p{N}._/-]+$/u);
    assert.doesNotMatch(
      file,
      /(^|\/)(?:\.{1,2}|\.git|\.env[^/]*|\.checks|dist|runtime|node_modules|profiles?|screens|test-results)(\/|$)/i
    );
    assert.doesNotMatch(file, /\.(?:dll|exe|pdb|zip|key|pfx|p12|pem|db|sqlite|log|sha256)$/i);
    let parent = __dirname;
    for (const part of file.split('/')) {
      assert.ok(fs.readdirSync(parent).includes(part), 'Unexpected path casing ' + file);
      parent = path.join(parent, part);
      assert.ok(!fs.lstatSync(parent).isSymbolicLink(), file);
    }
    const info = fs.statSync(parent);
    assert.ok(info.isFile() && info.size > 0, file);
  }
  for (const required of [
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'package.json',
    'pnpm-lock.yaml',
    '.github/workflows/check.yml',
    'scripts/source-files.txt',
    'README.md',
    'README.ko.md',
    'host/Launcher.cs',
    'fonts/pretendard.woff2',
    'fonts/pretendard-license.txt',
  ])
    listed(required);
});

test('all source modules, build scripts and offline tests can ship together', () => {
  for (const folder of [
    '',
    'host',
    'scripts',
    'tests',
    'site',
    'macos',
    'macos/native',
    'macos/clients',
    'macos/meter',
  ]) {
    for (const file of fs.readdirSync(path.join(__dirname, folder), { withFileTypes: true })) {
      if (file.isFile() && /\.(?:cs|ps1|cjs|js|css|go|m|h|py|mod)$/.test(file.name))
        listed(path.posix.join(folder, file.name));
    }
  }
  for (const [, href] of read('index.html').matchAll(
    /<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi
  ))
    listed(href);
  const { version, license, packageManager } = JSON.parse(read('package.json'));
  assert.ok(read('host/Launcher.cs').includes('AssemblyInformationalVersion("' + version + '")'));
  assert.ok(read('.github/workflows/check.yml').includes(packageManager));
  assert.equal(license, 'MIT');
  assert.match(read('LICENSE'), /^MIT License/);
});

test('documentation links, screenshots and app files resolve inside the clean tree', () => {
  for (const file of files.filter((name) => name.endsWith('.md'))) {
    for (const [, link] of read(file).matchAll(/\[[^\]]+\]\(([^)\s]+)\)/gu)) {
      if (link.startsWith('#') || link.startsWith('https://')) continue;
      const target = path.posix.join(path.posix.dirname(file), decodeURIComponent(link.split('#')[0]));
      assert.ok(publicFiles.has(target), file + ' links to missing file ' + target);
    }
  }
  for (const lang of ['en', 'ko'])
    for (const name of ['approval', 'editor', 'handoff', 'comparison', 'skills']) {
      for (const suffix of ['', '-detail']) {
        const file = 'docs/images/' + name + suffix + '-' + lang + '.png';
        listed(file);
        const png = fs.readFileSync(path.join(__dirname, file));
        assert.equal(png.readUInt32BE(0), 0x89504e47);
        const width = png.readUInt32BE(16),
          height = png.readUInt32BE(20);
        if (suffix) {
          assert.ok(width >= 2700 && Math.abs(width / height - 1500 / 942) < 0.005, file);
        } else assert.deepEqual([width, height], [3000, 1884], file);
      }
    }
});

test('source checkout is independent of the maintainer machine', () => {
  for (const file of files.filter((name) =>
    /\.(?:js|cjs|css|json|csv|cs|ps1|md|html|txt|ya?ml|go|m|h|py|mod)$/i.test(name)
  )) {
    const text = read(file);
    assert.doesNotMatch(
      text,
      /(?:[A-Z]:[\\/]+Users[\\/]+[^\\/\s]+|\/Users\/[\p{L}\d._-]+\/|\/home\/[\p{L}\d._-]+\/)/iu,
      file
    );
    assert.ok(!text.includes('\0'), file);
  }
});

test('the dated study and both READMEs agree with the exported measurement rows', () => {
  const { results, breakdown, rateDate } = require('./scripts/measurements.cjs').calculate();
  const n = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 8 });
  const price = (v) => '$' + n(v);
  const drop = (a, b) => '−' + (100 * (1 - b / a)).toFixed(1) + '%';
  for (const locale of ['', '.ko']) {
    const study = read('docs/measurements' + locale + '.md');
    const readme = read('README' + locale + '.md');
    for (const text of [study, readme]) {
      for (const k of ['calls', 'total', 'api']) {
        const { a, b } = results.all;
        assert(
          text
            .split('\n')
            .some(
              (line) => line.includes(n(a[k])) && line.includes(n(b[k])) && line.includes(drop(a[k], b[k]))
            ),
          k
        );
      }
    }
    for (const key of ['notice', 'decision', 'event']) {
      const { a, b } = results[key];
      assert(
        study.includes(
          '| ' +
            a.calls +
            ' → ' +
            b.calls +
            ' | ' +
            n(a.total) +
            ' → ' +
            n(b.total) +
            ' | ' +
            price(a.api) +
            ' → ' +
            price(b.api) +
            ' | ' +
            drop(a.api, b.api) +
            ' |'
        ),
        key
      );
    }
    const { a, b } = results.all;
    for (const key of ['credits', 'noDiscountApi']) {
      assert(
        study.includes(
          '| ' +
            (key === 'credits' ? n : price)(a[key]) +
            ' | ' +
            (key === 'credits' ? n : price)(b[key]) +
            ' | ' +
            drop(a[key], b[key]) +
            ' |'
        ),
        key
      );
    }
    assert(study.includes(n(breakdown.all.planning.total)));
    assert(study.includes(n(breakdown.all.teams.total)));
    assert(study.includes(rateDate.slice(0, 4)));
  }
  for (const name of ['a', 'b']) {
    const f = 'docs/images/event-' + name + '.png';
    listed(f);
    const img = fs.readFileSync(path.join(__dirname, f));
    assert.equal(img.readUInt32BE(0), 0x89504e47);
    assert.equal(img.readUInt32BE(16), 680);
  }
});

test('both repository homepages resolve their artwork, source, tour and current release', () => {
  const { version } = JSON.parse(read('package.json'));
  const { page, chapters } = require('./site/tour.cjs');
  const web = 'https://plumspace.github.io/plum-office/';
  const release = 'https://github.com/plumspace/plum-office/releases/';
  for (const lang of ['en', 'ko']) {
    const doc = read(lang === 'en' ? 'README.md' : 'README.ko.md');
    const assets = new Set();
    for (const [, href] of doc.matchAll(/(?:src|srcset|href)="([^"]+)"/g)) {
      if (href.startsWith('https://')) {
        assert(href.startsWith(web) || href === release.slice(0, -1) || href.startsWith(release), href);
        continue;
      }
      listed(href);
      assets.add(href);
    }
    for (const image of ['plum-office-dark', 'plum-office-light', 'release', 'license', 'site', 'locales']) {
      const file = 'docs/brand/' + image + '.svg';
      assert(assets.has(file));
      assert.doesNotMatch(read(file), /<script|<foreignObject|(?:src|href)\s*=|\bon\w+\s*=/i);
    }
    assert(assets.has('docs/images/handoff-detail-' + lang + '.png'));
    assert(assets.has('docs/images/handoff-' + lang + '.png'));
    assert.doesNotMatch(doc, /Plum-Office-mac-universal\.zip/i);
    for (const target of ['source', 'win-x64']) {
      assert(doc.includes(release + 'download/v' + version + '/Plum-Office-' + target + '.zip'));
    }
    assert(doc.includes(web + (lang === 'ko' ? '' : 'en/') + '#download'));
    assert(doc.includes(web + 'tour/' + (lang === 'ko' ? '' : 'en/') + '"'));
    const film = page(lang);
    assert(film.includes('lang="' + lang + '"'));
    assert(film.includes('plum-office-' + lang + '.mp4'));
    assert.equal((film.match(/data-at="/g) || []).length, chapters.length);
    assert(!film.includes('autoplay'));
    assert(!film.includes('undefined'));
  }
  assert(read('docs/brand/release.svg').includes('v' + version));
  const share = fs.readFileSync(path.join(__dirname, 'docs/brand/social.png'));
  listed('docs/brand/social.png');
  assert(share.length < 1000000);
  assert.deepEqual([share.readUInt32BE(16), share.readUInt32BE(20)], [1280, 640]);
});
