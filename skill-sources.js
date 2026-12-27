'use strict';

// Shared command text is a source locator. Nothing here invokes a package
// manager, evaluates instructions, writes files or changes an agent's setup.
(() => {
  const limits = Object.freeze({
    files: 128,
    bytes: 4 * 1024 * 1024,
    fileBytes: 2 * 1024 * 1024,
    entryBytes: 256 * 1024,
    entries: 1024,
    tree: 50000,
    treeBytes: 10 * 1024 * 1024,
  });
  const plans = new WeakMap();
  const digest = /^[0-9a-f]{40}$/;
  const entry = 'SKILL.md';
  const folded = (s) => s.normalize('NFKC').toLowerCase();
  const controls = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
  const slug = /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,99}$/u;
  const isEntry = (s) => /(?:^|\/)SKILL\.md$/i.test(s);
  const parent = (s) => s.slice(0, s.lastIndexOf('/') + 1);

  class SourceError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }

  function fail(code) {
    throw new SourceError(code);
  }

  function check(signal) {
    if (signal?.aborted) fail('abort');
  }

  // Never send a supplied URL as-is. Validate before URL normalization can
  // turn "/a/../b" into a different source. Check both Mac and Windows names.
  function validatePath(path) {
    if (typeof path !== 'string' || !path || path.length > 512) fail('path');
    const parts = path.normalize('NFKC').split('/');
    if (parts.length > 32 || parts.length !== path.split('/').length) fail('path');
    for (const s of parts) {
      if (
        !s ||
        s.length > 180 ||
        s.trim() !== s ||
        s.endsWith('.') ||
        controls.test(s) ||
        /[\\:*?"<>|]|%(?:2e|2f|5c)/i.test(s) ||
        /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s) ||
        /^(?:\.git|\.hg|\.svn|\.ssh|\.aws|\.gnupg|\.npmrc|\.pypirc|\.netrc|\.env(?:\..*)?|id_rsa|id_ed25519|node_modules)$/i.test(
          s
        )
      )
        fail('path');
    }
    return path;
  }

  function validateSource({ owner, repo, ref = '', path = '', skills = [] } = {}) {
    if (
      typeof owner !== 'string' ||
      !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner) ||
      typeof repo !== 'string' ||
      !/^[\w.-]{1,100}$/.test(repo) ||
      /^\.+$/.test(repo) ||
      typeof ref !== 'string' ||
      ref.length > 240 ||
      typeof path !== 'string' ||
      !Array.isArray(skills)
    )
      fail('input');
    if (
      ref &&
      (!/^[\p{L}\p{N}_.\/-]+$/u.test(ref) ||
        ref.includes('..') ||
        ref.includes('//') ||
        ref.startsWith('/') ||
        ref.endsWith('/'))
    )
      fail('input');
    if (path) validatePath(path);
    if (skills.length > 64) fail('limit');
    const names = new Set();
    for (const name of skills) {
      if (typeof name !== 'string' || (name !== '*' && !slug.test(name))) fail('input');
      names.add(name);
    }
    return { owner, repo, ref, path, skills: names.has('*') ? [] : [...names] };
  }

  function decode(s) {
    try {
      return decodeURIComponent(s);
    } catch {
      fail('input');
    }
  }

  function parse(input) {
    if (typeof input !== 'string' || !input.trim() || input.length > 4096) fail('input');
    const text = input.trim().replace(/\t/g, ' ');
    if (controls.test(text) || /[`$;|&<>\\]/.test(text)) fail('input');
    // Deliberately tiny grammar: plain or fully quoted arguments on one line.
    const tokens = [];
    let cursor = 0;
    for (const m of text.matchAll(/(?:"([^"]+)"|'([^']+)'|([^ "'\s]+))(?: +|$)/guy)) {
      tokens.push(m[1] ?? m[2] ?? m[3]);
      cursor += m[0].length;
    }
    if (cursor !== text.length) fail('input');
    if (['npx', 'bunx', 'pnpm', 'yarn'].includes(tokens[0])) {
      const pm = tokens.shift();
      if (['pnpm', 'yarn'].includes(pm) && tokens.shift() !== 'dlx') fail('input');
      if (['-y', '--yes'].includes(tokens[0])) tokens.shift();
      if (!/^skills(?:@(?:latest|\d+(?:\.\d+){0,2}))?$/.test(tokens.shift())) fail('input');
      if (tokens.shift() !== 'add') fail('input');
    } else if (tokens[0] === 'skills' && tokens[1] === 'add') tokens.splice(0, 2);

    const address = tokens.shift();
    if (!address || /[?#\s]/u.test(address)) fail('input');
    const skills = [];
    while (tokens.length) {
      const flag = tokens.shift();
      if (/^(?:-[gy]{1,2}|--(?:global|yes|copy|all))$/.test(flag)) continue;
      const option = /^(--skill|-s|--agent|-a)(?:=(.+))?$/.exec(flag);
      if (!option) fail('input');
      const values = option[2] ? [option[2]] : [];
      if (!option[2]) while (tokens.length && !tokens[0].startsWith('-')) values.push(tokens.shift());
      if (!values.length) fail('input');
      for (const value of values.flatMap((v) => v.split(','))) {
        if (!slug.test(value) && value !== '*') fail('input');
        if (option[1] === '-s' || option[1] === '--skill') skills.push(value);
      }
    }

    const url = /^(?:https:\/\/)?(github\.com|skills\.sh|raw\.githubusercontent\.com)\/(.+)$/i.exec(address);
    const host = url?.[1].toLowerCase();
    const pieces = (url?.[2] ?? address).replace(/\/$/, '').split('/');
    if (pieces.some((s) => !s)) fail('input');
    const owner = pieces.shift();
    let repo = pieces.shift();
    if (!repo) fail('input');
    if (repo.includes('@')) {
      const [base, suffix, extra] = repo.split('@');
      if (extra !== undefined || host === 'skills.sh') fail('input');
      repo = base;
      skills.push(suffix);
    }
    repo = repo.replace(/\.git$/i, '');
    let ref = '',
      path = '';
    if (host === 'skills.sh') {
      if (pieces.length !== 1) fail('input');
      skills.push(decode(pieces[0]));
    } else if (pieces.length) {
      if (!host) fail('input');
      const kind = host === 'github.com' ? pieces.shift() : 'blob';
      if (!['tree', 'blob'].includes(kind) || !pieces.length) fail('input');
      ref = decode(pieces.shift());
      path = pieces
        .map((s) => {
          const part = decode(s);
          if (part.includes('/')) fail('path');
          return part;
        })
        .join('/');
      if (kind === 'blob' && !isEntry(path)) fail('input');
    }
    return validateSource({ owner, repo, ref, path, skills });
  }

  function utf8(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      fail('format');
    }
  }

  // Read just two root-level YAML scalars. Never interpret tags, references,
  // tool declarations or nested metadata as commands or additional sources.
  function metadata(data) {
    const doc = utf8(data);
    if (doc.includes('\0')) fail('format');
    const header = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(doc);
    if (!header) fail('format');
    const lines = header[1].split(/\r?\n/);
    const fields = {};
    for (let i = 0; i < lines.length; i++) {
      const item = /^(name|description):(?:[ \t]+(.*))?$/.exec(lines[i]);
      if (!item) continue;
      const key = item[1];
      if (Object.hasOwn(fields, key)) fail('format');
      let value = (item[2] || '').trim();
      while (i + 1 < lines.length && /^(?:\s|$)/.test(lines[i + 1])) {
        const line = lines[++i].trim();
        if (line && !line.startsWith('#')) value += ' ' + line;
      }
      value = value.replace(/^[|>][-+]?(\s|$)/, '').trim();
      if (value.startsWith('"')) {
        try {
          value = JSON.parse(value.replace(/"\s+#.*$/, '"'));
        } catch {
          fail('format');
        }
      } else if (value.startsWith("'")) {
        const quoted = /^'((?:[^']|'')*)'(?:\s+#.*)?$/.exec(value);
        if (!quoted) fail('format');
        value = quoted[1].replace(/''/g, "'");
      } else value = value.replace(/\s+#.*$/, '');
      fields[key] = value.trim();
    }
    const { name, description } = fields;
    const body = doc.slice(header[0].length);
    if (
      !name ||
      !slug.test(name) ||
      name.length > 64 ||
      !description ||
      description.length > 1024 ||
      controls.test(description) ||
      !body.trim()
    )
      fail('format');
    return { name, description, body };
  }

  async function download(url, maximum, { signal, fetch = globalThis.fetch }) {
    check(signal);
    let reader;
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal,
        cache: 'no-store',
      });
      check(signal);
      if (res.redirected) fail('network');
      if (res.status === 429 || res.status === 403) fail('rate');
      if ([401, 404, 409, 422].includes(res.status)) fail('missing');
      if (!res.ok) fail('network');
      // Compression can add a few bytes to tiny blobs; the encoded length
      // is a hint only. Always enforce the decoded byte limit while reading.
      if (Number(res.headers.get('content-length')) > maximum + 1024) fail('limit');
      // CORS responses and compressed bodies may omit Content-Length.
      reader = res.body?.getReader();
      if (!reader) fail('network');
      const chunks = [];
      let n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        check(signal);
        if (done) break;
        n += value.byteLength;
        if (n > maximum) fail('limit');
        chunks.push(value);
      }
      const data = new Uint8Array(n);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return data;
    } catch (e) {
      if (reader) await reader.cancel().catch(() => {});
      else await res?.body?.cancel().catch(() => {});
      if (signal?.aborted || e?.name === 'AbortError') fail('abort');
      if (e instanceof SourceError) throw e;
      fail('network');
    }
  }

  async function api(path, maximum, options) {
    const bytes = await download('https://api.github.com/repos/' + path, maximum, options);
    try {
      return JSON.parse(utf8(bytes));
    } catch {
      fail('integrity');
    }
  }

  async function checkBlob(bytes, expected) {
    // Verify the Git blob object ID, including its object header. In particular,
    // detect LFS substitution or a cached error page with a plausible file size.
    const prefix = new TextEncoder().encode('blob ' + bytes.length + '\0');
    const blob = new Uint8Array(prefix.length + bytes.length);
    blob.set(prefix);
    blob.set(bytes, prefix.length);
    if (!globalThis.crypto?.subtle) fail('integrity');
    const id = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', blob));
    if (Array.from(id, (x) => x.toString(16).padStart(2, '0')).join('') !== expected) fail('integrity');
  }

  async function loadFile(source, file, options) {
    check(options.signal);
    let data;
    if (source.type === 'local') {
      try {
        data = new Uint8Array(await file.local.arrayBuffer());
      } catch {
        check(options.signal);
        fail('missing');
      }
    } else {
      const path = file.path.split('/').map(encodeURIComponent).join('/');
      const url = `https://raw.githubusercontent.com/${source.owner}/${source.repo}/${source.sha}/${path}`;
      data = await download(url, file.size, options);
    }
    check(options.signal);
    if (data.length !== file.size) fail('integrity');
    if (source.type === 'github') await checkBlob(data, file.sha);
    check(options.signal);
    return data;
  }

  function fileIssue(file) {
    if (file.mode === '120000' || file.mode === '160000' || file.type === 'commit') return 'link';
    if (
      !file.local &&
      (file.type !== 'blob' ||
        !['100644', '100755'].includes(file.mode) ||
        typeof file.sha !== 'string' ||
        !digest.test(file.sha))
    )
      return 'integrity';
    if (!Number.isSafeInteger(file.size) || file.size < 0) return 'integrity';
    if (file.size > limits.fileBytes || (isEntry(file.path) && file.size > limits.entryBytes)) return 'limit';
    try {
      validatePath(file.path);
    } catch {
      return 'path';
    }
    return '';
  }

  function candidate(source, files) {
    let bytes = 0;
    let issue = files.length > limits.files ? 'limit' : '';
    const names = new Set();
    const directories = new Set();
    const root = parent(source.path);
    const ordered = [];
    for (const file of files) {
      const relative = file.path === source.path ? entry : file.path.slice(root.length);
      issue ||= fileIssue(file);
      if (!issue) {
        const key = folded(relative);
        if (names.has(key) || directories.has(key)) issue = 'duplicate';
        for (let dir = parent(key); dir; dir = parent(dir.slice(0, -1))) {
          const prefix = dir.slice(0, -1);
          if (names.has(prefix)) issue = 'duplicate';
          directories.add(prefix);
        }
        names.add(key);
      }
      if (Number.isSafeInteger(file.size) && file.size >= 0) bytes += file.size;
      if (relative === entry) ordered.unshift(file);
      else ordered.push(file);
    }
    if (bytes > limits.bytes) issue ||= 'limit';
    const info = {
      key: JSON.stringify([source.type, source.owner, source.repo, source.sha, source.path]),
      ...source,
      name: root.split('/').at(-2) || source.repo || entry,
      count: files.length,
      bytes,
      issue,
    };
    plans.set(info, { source, ordered, root });
    return info;
  }

  // Assign each file to its nearest SKILL.md, excluding nested sibling skills.
  // An invalid package won't prevent importing an independent one in the tree.
  function collect(base, files, scope = '') {
    const groups = new Map();
    const seen = new Set();
    for (const file of files) {
      if (typeof file?.path !== 'string') fail('integrity');
      if (file.type === 'tree' && file.mode === '040000') continue;
      if (!isEntry(file.path)) continue;
      validatePath(file.path);
      const id = folded(file.path);
      if (seen.has(id)) fail('duplicate');
      seen.add(id);
      if (seen.size > limits.entries) fail('limit');
      groups.set(parent(file.path), { path: file.path, files: [] });
    }
    if (!groups.size) fail('empty');
    for (const file of files) {
      if (file.type === 'tree' && file.mode === '040000') continue;
      if (file.path.length > 4096) fail('path');
      let prefix = parent(file.path);
      while (prefix && !groups.has(prefix)) prefix = parent(prefix.slice(0, -1));
      groups.get(prefix)?.files.push(file);
    }
    const list = [];
    for (const { path, files: group } of groups.values()) {
      if (!scope || (isEntry(scope) ? path === scope : path.startsWith(scope + '/'))) {
        list.push(candidate({ ...base, path }, group));
      }
    }
    if (!list.length) fail('missing');
    return list;
  }

  async function readHeader(item, options) {
    if (item.issue) fail(item.issue);
    const plan = plans.get(item);
    const data = plan.header || (await loadFile(plan.source, plan.ordered[0], options));
    const fields = metadata(data);
    plan.header = data;
    return fields;
  }

  async function select(list, skills, options) {
    if (!skills.length) return list;
    const requested = new Set(skills.map(folded));
    const matched = new Set();
    const result = [];
    for (const item of list) {
      const key = folded(item.name);
      if (!requested.has(key)) continue;
      result.push(item);
      matched.add(key);
    }
    // A skills.sh slug can differ from its folder, e.g. a publisher prefix.
    // Prefer likely paths first and bound metadata lookups for large catalogs.
    const left = [...requested].filter((key) => !matched.has(key));
    if (!left.length) return result;
    const other = list.filter((item) => !result.includes(item) && !item.issue);
    const likely = (item) => left.some((key) => key.endsWith('-' + folded(item.name)));
    other.sort((a, b) => Number(likely(b)) - Number(likely(a)));
    let budget = limits.bytes;
    for (const [index, item] of other.entries()) {
      if (index >= 32 || (budget -= plans.get(item).ordered[0].size) < 0) fail('limit');
      try {
        item.name = (await readHeader(item, options)).name;
      } catch (e) {
        if (e.code === 'format') continue;
        throw e;
      }
      const key = folded(item.name);
      if (left.includes(key)) {
        result.push(item);
        matched.add(key);
        if (matched.size === requested.size) return result;
      }
    }
    fail('missing');
  }

  async function discover(input, options = {}) {
    const { owner, repo, ref, path, skills } =
      typeof input === 'string' ? parse(input) : validateSource(input ?? {});
    const base = owner + '/' + repo;
    const latest = await api(
      base + '/commits?per_page=1' + (ref ? '&sha=' + encodeURIComponent(ref) : ''),
      limits.fileBytes,
      options
    );
    if (!Array.isArray(latest)) fail('integrity');
    if (!latest.length) fail('missing');
    const sha = latest[0]?.sha;
    const tree = latest[0]?.commit?.tree?.sha;
    if (typeof sha !== 'string' || !digest.test(sha) || typeof tree !== 'string' || !digest.test(tree))
      fail('integrity');
    if (digest.test(ref) && sha !== ref) fail('integrity');
    const index = await api(base + '/git/trees/' + tree + '?recursive=1', limits.treeBytes, options);
    if (!Array.isArray(index?.tree) || index.sha !== tree || typeof index.truncated !== 'boolean')
      fail('integrity');
    if (index.truncated || index.tree.length > limits.tree) fail('limit');
    const list = collect({ type: 'github', owner, repo, ref, sha }, index.tree, path);
    return (await select(list, skills, options)).map(Object.freeze);
  }

  async function local(files, options = {}) {
    check(options.signal);
    if (!files || !Number.isSafeInteger(files.length) || !files.length) fail('empty');
    if (files.length > limits.tree) fail('limit');
    const rows = [];
    let standalone = 0;
    for (const file of Array.from(files)) {
      const path = file?.webkitRelativePath || file?.name;
      if (typeof path !== 'string' || !path || typeof file.arrayBuffer !== 'function') fail('input');
      if (file.webkitRelativePath && file.name !== path.split('/').at(-1)) fail('path');
      if (!file.webkitRelativePath && path.includes('/')) fail('path');
      if (!file.webkitRelativePath && !isEntry(path)) continue;
      if (/(?:^|\/)(?:\.git|\.svn|\.hg|node_modules)\/|(?:^|\/)(?:\.DS_Store|Thumbs\.db)$/i.test(path))
        continue;
      const label = file.webkitRelativePath ? path : 'selection-' + ++standalone + '/' + path;
      rows.push({
        path: label,
        size: file.size,
        local: file,
        mode: file.type === 'application/x-symlink' || file.isSymbolicLink === true ? '120000' : '100644',
      });
    }
    const list = collect({ type: 'local', owner: '', repo: '', ref: '', sha: '' }, rows);
    if (standalone) {
      for (const item of list) {
        if (item.issue || plans.get(item).ordered[0].local.webkitRelativePath) continue;
        try {
          const plan = plans.get(item);
          item.name = metadata(await loadFile(plan.source, plan.ordered[0], options)).name;
        } catch (e) {
          if (e.code !== 'format') throw e;
          item.issue = e.code;
        }
      }
    }
    return list.map(Object.freeze);
  }

  async function read(item, options = {}) {
    check(options.signal);
    // A serialized UI value cannot supply new destinations or file paths.
    const plan = plans.get(item);
    if (!plan) fail('input');
    const fields = await readHeader(item, options);
    const files = [{ path: entry, data: plan.header.slice() }];
    // Only fetch companion files after validation of the selected entry point.
    for (let i = 1; i < plan.ordered.length; i++) {
      const file = plan.ordered[i];
      files.push({
        path: file.path.slice(plan.root.length),
        data: await loadFile(plan.source, file, options),
      });
    }
    check(options.signal);
    return { ...fields, entry, files, source: { ...plan.source } };
  }

  const sources = Object.freeze({ parse, discover, local, read, limits });
  globalThis.PlumSkillSources = sources;
  if (typeof module !== 'undefined' && module.exports) module.exports = sources;
})();
