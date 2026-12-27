'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { parse, discover, read, local, limits } = require('./skill-sources.js');

const commit = '1'.repeat(40);
const tree = '2'.repeat(40);
const base = 'https://api.github.com/repos/team/tools';
const raw = 'https://raw.githubusercontent.com/team/tools/';
const entry = 'skills/writer/SKILL.md';
const markdown = (name = 'writer') =>
  `---\nname: ${name}\ndescription: >-\n  Edit a draft\n  for clarity.\nmetadata:\n  name: nested\n---\n# Edit\nRead references/notes.md.\n`;

function fixture(input = { [entry]: markdown() }, options = {}) {
  const calls = [];
  const blobs = new Map();
  const rows = Object.entries(input).map(([path, value]) => {
    const data = Buffer.from(value);
    blobs.set(path, data);
    const sha = createHash('sha1')
      .update('blob ' + data.length + '\0')
      .update(data)
      .digest('hex');
    return { path, type: 'blob', mode: '100644', sha, size: data.length };
  });
  const index = { sha: tree, truncated: false, tree: rows };
  const latest = [{ sha: options.commit || commit, commit: { tree: { sha: tree } } }];
  async function fetch(url, init) {
    calls.push({ url, init });
    if (url.startsWith(base + '/commits?per_page=1')) return Response.json(latest);
    if (url === base + '/git/trees/' + tree + '?recursive=1') return Response.json(index);
    const prefix = raw + latest[0].sha + '/';
    const path = url.startsWith(prefix) && decodeURIComponent(url.slice(prefix.length));
    return blobs.has(path) ? new Response(blobs.get(path)) : new Response(null, { status: 404 });
  }
  return { calls, blobs, rows, index, latest, fetch };
}

function disk(path, value = markdown()) {
  const f = new File([value], path.split('/').at(-1));
  if (path.includes('/')) Object.defineProperty(f, 'webkitRelativePath', { value: path });
  return f;
}

test('shared install commands are parsed as source and skill filters only', () => {
  const source = { owner: 'team', repo: 'tools', ref: '', path: '', skills: ['writer'] };
  for (const text of [
    'team/tools@writer',
    'npx skills add team/tools --skill writer',
    'npx skills@latest add https://github.com/team/tools -s writer -g -y',
    'npx skills@latest add https://github.com/team/tools --skill "writer" -g -a codex -y',
    'npx skills add team/tools@writer -g -a codex -y',
    'npx skills add github.com/team/tools --agent codex --skill writer --global --yes',
    'skills.sh/team/tools/writer',
    'npx --yes skills@1.2.3 add "https://github.com/team/tools.git" --skill=writer -a codex claude-code --copy',
    "pnpm dlx skills add team/tools --agent '*' --skill 'writer' --global --yes",
    'bunx skills add team/tools -s writer --yes',
    'https://skills.sh/team/tools/writer/',
  ])
    assert.deepEqual(parse(text), source, text);
  assert.deepEqual(parse("npx skills add team/tools --skill '*' -gy").skills, []);
  assert.deepEqual(
    parse('skills add team/tools -s writer design --skill web,writing --skill writer').skills,
    ['writer', 'design', 'web', 'writing']
  );
  assert.deepEqual(parse('https://github.com/team/tools/tree/feature%2Fdraft/skills/my%20tools'), {
    ...source,
    ref: 'feature/draft',
    path: 'skills/my tools',
    skills: [],
  });
  for (const link of [
    'https://github.com/team/tools/blob/main/' + entry,
    'https://raw.githubusercontent.com/team/tools/main/' + entry,
  ])
    assert.deepEqual(parse(link), { ...source, ref: 'main', path: entry, skills: [] });
  assert.equal(require('./skill-sources.js'), globalThis.PlumSkillSources);
});

test('unknown commands, chains, credentials, redirects, and path tricks never reach fetch', async () => {
  const f = fixture();
  for (const text of [
    '',
    null,
    'team',
    'team/tools -s',
    'npx skills add team/tools --skill "writer',
    'team/tools "extra"',
    'npx @acme/skills add team/tools',
    'npx skills add team/tools && rm',
    'npx skills add team/tools\nnext',
    'git clone https://github.com/team/tools',
    'npx skills add team/tools --dir /tmp',
    'owner/repo -s $(pwd)',
    'foo/bar --skill x | foo',
    'foo/bar;echo',
    'foo/bar -s `pwd`',
    'https://github.com:443/team/tools',
    'http://github.com/team/tools',
    'https://github.com.evil.test/team/tools',
    'https://secret@github.com/team/tools',
    'https://github.com/team/tools?access_token=x',
    'https://github.com/team/tools/tree/main/%2e%2e/data',
    'https://github.com/team/tools/tree/main/a%2Fb',
    'https://github.com/team/tools/blob/main/README.md',
    'https://github.com/team/tools/tree/main/a%5Cb',
    'https://github.com/team/tools/tree/bad%3Fref/files',
    'https://skills.sh/team/tools/a/b',
    { owner: 'evil.test', repo: 'foo' },
    { owner: 'team', repo: 'tools', ref: 'main&token=123' },
    { owner: 'team', repo: 'tools', path: '../skills' },
    { owner: 'team', repo: 'tools', skills: ['a/b'] },
  ])
    await assert.rejects(discover(text, f), (e) => ['input', 'path'].includes(e.code), String(text));
  assert.equal(f.calls.length, 0);
});

test('discovery pins the commit and reads only the selected package, including binary files', async () => {
  const script = 'throw Error("this file is data");';
  const f = fixture({
    'README.md': 'repository description',
    'skills/writer/references/참고 #1.md': '참고 자료',
    [entry]: markdown(),
    'skills/writer/scripts/run.js': script,
    'skills/writer/assets/sample.bin': Uint8Array.of(0, 1, 255),
    'skills/writer/empty.txt': '',
    'skills/writer/nested/SKILL.md': markdown('nested'),
    'skills/archive/SKILL.md': markdown('archive'),
  });
  f.rows.find((row) => row.path.endsWith('run.js')).mode = '100755';
  f.rows.push({ path: 'skills/writer/scripts', type: 'tree', mode: '040000' });
  f.signal = new AbortController().signal;
  const list = await discover('npx skills@latest add https://github.com/team/tools -s writer -g -y', f);
  assert.equal(list.length, 1);
  const [item] = list;
  assert.equal(item.count, 5);
  assert.equal(item.issue, '');
  assert.equal(item.sha, commit);
  assert.deepEqual(
    f.calls.map((c) => c.url),
    [base + '/commits?per_page=1', base + '/git/trees/' + tree + '?recursive=1']
  );
  await assert.rejects(read({ ...item, path: '../secret' }, f), { code: 'input' });
  const result = await read(item, f);
  assert.deepEqual(result.source, {
    type: 'github',
    owner: 'team',
    repo: 'tools',
    path: entry,
    ref: '',
    sha: commit,
  });
  assert.equal(result.entry, 'SKILL.md');
  assert.equal(result.name, 'writer');
  assert.equal(result.description, 'Edit a draft for clarity.');
  assert.equal(result.body, '# Edit\nRead references/notes.md.\n');
  assert.deepEqual(
    result.files.map((r) => r.path),
    ['SKILL.md', 'references/참고 #1.md', 'scripts/run.js', 'assets/sample.bin', 'empty.txt']
  );
  assert.equal(
    result.files.reduce((sum, r) => sum + r.data.length, 0),
    item.bytes
  );
  assert.deepEqual(result.files[0].data, new TextEncoder().encode(markdown()));
  assert.equal(new TextDecoder().decode(result.files[2].data), script);
  assert.deepEqual(result.files[3].data, Uint8Array.of(0, 1, 255));
  assert.equal(f.calls.length, 7);
  assert.equal(f.calls[2].url, raw + commit + '/' + entry);
  assert.match(f.calls[3].url, /%EC%B0%B8%EA%B3%A0%20%231\.md$/);
  for (const { url, init } of f.calls) {
    assert.ok(url.startsWith(base + '/') || url.startsWith(raw + commit + '/skills/writer/'));
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.headers, undefined);
    assert.equal(init.signal, f.signal);
  }
});

test('updates reuse the exact source path and track default branch changes without following siblings', async () => {
  const items = { [entry]: markdown(), 'skills/archive/SKILL.md': markdown('writer') };
  const f = fixture(items);
  const list = await discover('team/tools', f);
  assert.equal(list.length, 2);
  assert.notEqual(list[0].key, list[1].key);
  const first = await read(list[0], f);
  const changed = fixture(items, { commit: '3'.repeat(40) });
  const latest = await discover({ ...first.source, skills: [] }, changed);
  assert.equal(latest.length, 1);
  assert.equal(latest[0].path, first.source.path);
  assert.equal(latest[0].ref, '');
  assert.notEqual(latest[0].sha, first.source.sha);
  const branch = fixture(items);
  const [selected] = await discover('https://github.com/team/tools/tree/feat%2Fone/skills/archive', branch);
  assert.equal(selected.ref, 'feat/one');
  assert.equal(selected.path, 'skills/archive/SKILL.md');
  assert.equal(branch.calls[0].url, base + '/commits?per_page=1&sha=feat%2Fone');
  await assert.rejects(discover('https://github.com/team/tools/blob/main/bad/SKILL.md', f), {
    code: 'missing',
  });
});

test('skills.sh names that differ from a folder are matched from metadata, never a README', async () => {
  const f = fixture({ [entry]: markdown('team-writer'), 'skills/writer/README.md': 'not the skill' });
  const [item] = await discover('https://skills.sh/team/tools/team-writer', f);
  assert.equal(item.name, 'team-writer');
  assert.equal(f.calls.length, 3);
  const original = await read(item, f);
  assert.equal(original.name, 'team-writer');
  assert.equal(f.calls.length, 4);
  assert.equal(f.calls.filter((c) => c.url.endsWith('/SKILL.md')).length, 1);
  await assert.rejects(discover('team/tools@unknown', f), { code: 'missing' });
  await assert.rejects(discover('team/tools', fixture({ 'README.md': 'hello' })), { code: 'empty' });
});

test('ignores git bookkeeping and unrelated local files, preserves folder layout and exact bytes', async () => {
  const original =
    "\uFEFF---\r\nname: 'writer'\r\ndescription: 'Writer''s notes'\r\n---\r\n\r\n내용을 다듬어요.\r\n";
  const f = fixture();
  const list = await local(
    [
      disk(entry, original),
      disk('skills/.git/objects/key', 'private'),
      disk('skills/writer/.git/config', 'private'),
      disk('skills/writer/.DS_Store', 'ignored'),
      disk('skills/writer/assets/logo.bin', new Uint8Array([1, 2, 255])),
      disk('skills/other/SKILL.md', markdown('other')),
      disk('skills/README.md', 'unrelated'),
    ],
    f
  );
  assert.equal(list.length, 2);
  const result = await read(list[0], f);
  assert.deepEqual(result.source, { type: 'local', owner: '', repo: '', ref: '', sha: '', path: entry });
  assert.equal(result.name, 'writer');
  assert.equal(result.description, "Writer's notes");
  assert.equal(result.body, '\r\n내용을 다듬어요.\r\n');
  assert.deepEqual(
    result.files.map((r) => r.path),
    ['SKILL.md', 'assets/logo.bin']
  );
  assert.deepEqual(result.files[0].data, new TextEncoder().encode(original));
  assert.deepEqual(result.files[1].data, Uint8Array.of(1, 2, 255));
  assert.equal(f.calls.length, 0);
});

test('multiple standalone SKILL.md files have separate identities and no accidental companions', async () => {
  const list = await local([
    disk('SKILL.md'),
    disk('SKILL.md', markdown('planner')),
    disk('personal.pdf', 'private'),
  ]);
  assert.deepEqual(
    list.map((x) => x.name),
    ['writer', 'planner']
  );
  assert.notEqual(list[0].key, list[1].key);
  const first = await read(list[0]);
  first.files[0].data.fill(0);
  assert.deepEqual((await read(list[0])).files[0].data, new TextEncoder().encode(markdown()));
  assert.equal((await read(list[1])).files.length, 1);
  await assert.rejects(local([]), { code: 'empty' });
  await assert.rejects(local([disk('README.md')]), { code: 'empty' });
  await assert.rejects(local([disk('d/SKILL.md'), disk('d/skill.md')]), { code: 'duplicate' });
  await assert.rejects(local([disk('d/../SKILL.md')]), { code: 'path' });
});

test('unsupported, malformed, empty, ambiguous, and non-UTF-8 skill entries are never installed', async () => {
  for (const content of [
    '',
    'not a skill',
    '---\nname: example\n---\nbody',
    '---\nname: x\ndescription: y\n---\n',
    '---\nname: bar\nname: foo\ndescription: text\n---\nbody',
    '---\nname: ok\ndescription: "broken\n---\nbody',
    markdown('../abc'),
    markdown('x'.repeat(65)),
    new Uint8Array([0xff, 0xff]),
    markdown() + '\0',
  ]) {
    const [item] = await local([disk('SKILL.md', content)]);
    assert.equal(item.issue, 'format');
    await assert.rejects(read(item), { code: 'format' });
  }
  const f = fixture({ [entry]: 'no metadata', 'skills/writer/asset.js': 'ignored' });
  const [bad] = await discover('team/tools', f);
  await assert.rejects(read(bad, f), { code: 'format' });
  assert.equal(f.calls.length, 3);
});

test('invalid paths, case collisions, links and oversized packages fail before any raw download', async () => {
  for (const [file, change, issue] of [
    ['../leak', {}, 'path'],
    ['x\\bad', {}, 'path'],
    ['bad/.env', {}, 'path'],
    ['C:/test', {}, 'path'],
    ['%2E%2E/example', {}, 'path'],
    ['\u202ebad.js', {}, 'path'],
    ['aux.txt', {}, 'path'],
    ['foo', { mode: '120000' }, 'link'],
    ['inner', { mode: '160000', type: 'commit' }, 'link'],
    ['too-large', { size: limits.fileBytes + 1 }, 'limit'],
    ['bad', { size: -1 }, 'integrity'],
    ['bad', { sha: 'a' }, 'integrity'],
    ['readme.md', {}, 'duplicate'],
    ['README.md/more', {}, 'duplicate'],
  ]) {
    const f = fixture({
      [entry]: markdown(),
      'skills/writer/README.md': 'A',
      ['skills/writer/' + file]: 'B',
      'skills/other/SKILL.md': markdown('other'),
    });
    Object.assign(f.rows[2], change);
    const [bad, good] = await discover('team/tools', f);
    assert.equal(bad.issue, issue, file);
    await assert.rejects(read(bad, f), { code: issue });
    assert.equal(good.issue, '');
    assert.equal(f.calls.length, 2);
  }
  const tooMany = Array.from({ length: limits.files }, (_, i) => disk('folder/' + i + '.txt', ''));
  const [full] = await local([disk('folder/SKILL.md'), ...tooMany]);
  await assert.rejects(read(full), { code: 'limit' });
  const [huge] = await local([disk('SKILL.md', 'x'.repeat(limits.entryBytes + 1))]);
  await assert.rejects(read(huge), { code: 'limit' });
  const oversized = fixture({ [entry]: markdown(), 'skills/writer/first': 'A', 'skills/writer/second': 'B' });
  oversized.rows[1].size = oversized.rows[2].size = limits.fileBytes;
  const [large] = await discover('team/tools', oversized);
  await assert.rejects(read(large, oversized), { code: 'limit' });
});

test('GitHub rejects, truncated or unexpected data, and missing objects surface explicit codes', async () => {
  for (const [status, code] of [
    [401, 'missing'],
    [403, 'rate'],
    [404, 'missing'],
    [429, 'rate'],
    [502, 'network'],
  ]) {
    await assert.rejects(discover('team/tools', { fetch: async () => new Response(null, { status }) }), {
      code,
    });
  }
  await assert.rejects(
    discover('team/tools', {
      fetch: async () => {
        throw Error('offline');
      },
    }),
    { code: 'network' }
  );
  await assert.rejects(discover('team/tools', { fetch: async () => new Response('<html>') }), {
    code: 'integrity',
  });
  const f = fixture();
  f.index.truncated = true;
  await assert.rejects(discover('team/tools', f), { code: 'limit' });
  f.index.truncated = false;
  f.index.sha = '4'.repeat(40);
  await assert.rejects(discover('team/tools', f), { code: 'integrity' });
  f.latest[0].sha = '../../';
  await assert.rejects(discover('team/tools', f), { code: 'integrity' });
  await assert.rejects(discover('https://github.com/team/tools/tree/' + '9'.repeat(40), fixture()), {
    code: 'integrity',
  });
});

test('a failed or cancelled fetch can be retried, including equal-length content substitution', async () => {
  const f = fixture();
  const [item] = await discover('team/tools', f);
  const original = f.blobs.get(entry);
  f.blobs.set(entry, Buffer.alloc(original.length));
  await assert.rejects(read(item, f), { code: 'integrity' });
  f.blobs.set(entry, Buffer.alloc(original.length + 1));
  await assert.rejects(read(item, f), { code: 'limit' });
  f.blobs.set(entry, original);
  const cancel = new AbortController();
  cancel.abort();
  await assert.rejects(read(item, { ...f, signal: cancel.signal }), { code: 'abort' });
  await assert.rejects(local([disk('SKILL.md')], { signal: cancel.signal }), { code: 'abort' });
  const during = new AbortController();
  await assert.rejects(
    discover('team/tools', {
      signal: during.signal,
      fetch: async (...args) => {
        during.abort();
        return f.fetch(...args);
      },
    }),
    { code: 'abort' }
  );
  assert.equal((await read(item, f)).name, 'writer');
});
