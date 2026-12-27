'use strict';
// Internal builder for package-site.ps1. This only makes local static files.
// The packaging script verifies the release archives against the clean source first.
const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const { calculate, csv } = require('./measurements.cjs');
const { page, notFound } = require('../site/page.cjs');
const version = require('../package.json').version;
const root = path.resolve(__dirname, '..');
const log = require('../docs/measurements.json');
const stats = calculate();
const out = process.argv[2],
  release = process.argv[3];
assert(
  path.isAbsolute(out) && path.isAbsolute(release),
  'Expected absolute staging and release directories.'
);
fs.mkdirSync(out, { recursive: true });
assert(
  !fs.lstatSync(out).isSymbolicLink() && fs.readdirSync(out).length === 0,
  'Expected a clean destination.'
);
const files = [];
function emit(file, data) {
  assert(
    /^(?:index\.html|404\.html|\.nojekyll|en\/index\.html|(?:assets|downloads)\/[a-zA-Z0-9][a-zA-Z0-9_.-]+)$/.test(
      file
    )
  );
  const target = path.join(out, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data, { flag: 'wx' });
  files.push(file);
}
function read(file, where = root) {
  const name = path.join(where, file);
  const info = fs.lstatSync(name);
  assert(info.isFile() && !info.isSymbolicLink() && info.size > 0, 'Invalid asset ' + file);
  return fs.readFileSync(name);
}
function publishAsset(name, as = path.basename(name)) {
  emit('assets/' + as, read(name));
}
// file: documents may open JSON in a viewer even with the download attribute.
// Keep an exact in-page copy for small downloads. No fetch or local file access.
function attachment(file) {
  assert(files.includes(file) && /\.(?:csv|json|sha256|html)$/.test(file));
  const bytes = read(file, out);
  assert(bytes.length <= 65536, 'Oversized inline download ' + file);
  return `download="${path.basename(file)}" data-attachment="${bytes.toString('base64')}"`;
}
function archive(name) {
  const bytes = read(name, release);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const sidecar = read(name + '.sha256', release);
  assert.equal(
    sidecar.toString('utf8').trim().toLowerCase(),
    digest + '  ' + name.toLowerCase(),
    'ZIP checksum mismatch'
  );
  emit('downloads/' + name, bytes);
  emit('downloads/' + name + '.sha256', sidecar);
  return { name, digest, bytes: bytes.length };
}
const sourceOnly = process.argv[4] === '--source-only';
assert.equal(process.argv.length, sourceOnly ? 5 : 4, 'Unknown website mode');
const mac =
  !sourceOnly && fs.existsSync(path.join(release, 'Plum-Office-mac-universal.zip'))
    ? archive('Plum-Office-mac-universal.zip')
    : null;
const win = sourceOnly ? null : archive('Plum-Office-win-x64.zip'),
  source = archive('Plum-Office-source.zip');
// Ship a single stylesheet. Keep the interactive sections independent in source.
emit(
  'assets/style.css',
  ['style', 'stage', 'showcase'].map((file) => read('site/' + file + '.css').toString('utf8')).join('\n')
);
for (const f of [
  'site/app.js',
  'docs/brand/social.png',
  'fonts/pretendard.woff2',
  'fonts/pretendard-license.txt',
  'brand.ico',
  'docs/measurements.json',
  'docs/measurements.csv',
  'docs/outputs.json',
  'docs/images/event-a.png',
  'docs/images/event-b.png',
])
  publishAsset(f);
publishAsset('LICENSE', 'MIT.txt');
publishAsset('THIRD_PARTY_NOTICES.md', 'NOTICE.txt');
assert.equal(read('docs/measurements.csv').toString('utf8').replaceAll('\r', ''), csv().replaceAll('\r', ''));
for (const lang of ['ko', 'en']) {
  for (const name of ['approval', 'editor', 'handoff', 'comparison', 'skills'])
    for (const variant of ['', '-detail'])
      publishAsset('docs/images/' + name + variant + '-' + lang + '.png');
  for (const edition of ['night', 'paper']) {
    const file = 'reading-' + edition + '-' + lang;
    publishAsset('docs/images/' + file + '.png');
    emit('assets/' + file + '.html', require('../site/reading.cjs').reading(lang, edition));
  }
  publishAsset('docs/workflows.' + lang + '.json');
  const html = page({ lang, version, win, mac, source, stats, log, attachment });
  assert(!html.includes('[object Object]') && !html.includes('undefined'));
  emit(lang === 'ko' ? 'index.html' : 'en/index.html', html);
}
emit('.nojekyll', '');
emit('404.html', notFound());
process.stdout.write(JSON.stringify(files.sort()));
