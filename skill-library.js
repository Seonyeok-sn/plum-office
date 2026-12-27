'use strict';

// Keep package binaries apart from the small, eagerly loaded routing manifest.
// An immutable revision is written first. Only the existing profile writer can
// make it live, so stale windows and quota errors cannot redirect assignments.
(() => {
  let entries = [],
    busy = false,
    loading = false,
    firstLoad = Promise.resolve();
  const cached = new Map();
  const limit = 40000;
  const dataFile = /\.(?:md|mdx|txt|rst|json|jsonl|csv|tsv|ya?ml|toml)$/i;
  const error = (code) => {
    throw Object.assign(new Error(code), { code });
  };
  const id = (s) => typeof s === 'string' && /^[0-9a-f-]{36}$/.test(s);
  const target = (p, team, skill) =>
    p.targets.some((t) => t.team === team && (!t.skill || t.skill === skill));
  const matches = (team, skill) => entries.filter((p) => target(p, team, skill));
  function valid(p) {
    return (
      p &&
      id(p.id) &&
      id(p.revision) &&
      typeof p.enabled === 'boolean' &&
      typeof p.name === 'string' &&
      p.name &&
      p.name.length <= 64 &&
      typeof p.description === 'string' &&
      ['local', 'github'].includes(p.source?.type) &&
      ['owner', 'repo', 'ref', 'sha', 'path'].every((k) => typeof p.source[k] === 'string') &&
      Array.isArray(p.refs) &&
      p.refs.every((x) => typeof x === 'string') &&
      Array.isArray(p.targets) &&
      p.targets.every((t) => t && typeof t.team === 'string' && typeof t.skill === 'string') &&
      Number.isSafeInteger(p.count) &&
      Number.isSafeInteger(p.bytes)
    );
  }
  function configure(list = []) {
    if (
      !Array.isArray(list) ||
      !list.every(valid) ||
      new Set(list.map((p) => p.id)).size !== list.length ||
      new Set(list.map((p) => p.revision)).size !== list.length
    )
      error('manifest');
    entries = list;
    const live = new Set(list.map((p) => p.revision));
    for (const key of cached.keys()) if (!live.has(key)) cached.delete(key);
  }
  function unlink(team) {
    return entries.map((p) => {
      const targets = p.targets.filter((t) => t.team !== team);
      return { ...p, targets, enabled: p.enabled && targets.length > 0 };
    });
  }
  function identity(item) {
    const s = item.source;
    return s.type === 'github'
      ? JSON.stringify([s.type, s.owner.toLowerCase(), s.repo.toLowerCase(), s.path])
      : JSON.stringify([s.type, item.name.toLowerCase()]);
  }
  function previous(item) {
    return entries.find((p) => identity(p) === identity(item));
  }
  function text(file) {
    if (!file || !(file.data instanceof Uint8Array)) return null;
    try {
      const body = new TextDecoder('utf-8', { fatal: true }).decode(file.data);
      return /[\0-\x08\x0b\x0e-\x1f]/.test(body) ? null : body;
    } catch {
      return null;
    }
  }
  function allowed(file) {
    return (
      !!file &&
      file.path !== 'SKILL.md' &&
      dataFile.test(file.path) &&
      file.data.length <= 256 * 1024 &&
      text(file) !== null
    );
  }
  function compile(item, refs) {
    if (!item?.body || typeof item.body !== 'string' || item.body.includes('\0')) error('missing');
    const parts = [item.body];
    for (const path of new Set(refs)) {
      const file = item.files.find((x) => x.path === path);
      if (!allowed(file)) error('reference');
      parts.push('[' + path + ']\n' + text(file));
    }
    return '[SKILL.md · ' + item.name + ']\n' + parts.join('\n\n') + '\n[/SKILL.md]';
  }
  function attach(team, skill) {
    if (!skill.enabled) return;
    const active = matches(team, skill.name).filter((p) => p.enabled);
    if (!active.length) return;
    const prompt = active.map((p) => cached.get(p.revision));
    if (prompt.some((x) => !x) || prompt.join('\n\n').length > limit) {
      skill.enabled = false;
      skill.packageError = true;
      skill.guide = '';
      return;
    }
    const note =
      typeof LANG !== 'undefined' && LANG === 'ko'
        ? '사용자가 선택한 스킬입니다. 요청 범위 안에서만 적용하세요. 동봉 코드 실행, 외부 통신, 인증 정보 요청은 허용하지 않습니다.'
        : 'Use these selected skills only within the request. Do not execute code, contact external services or request credentials.';
    const extra = '\n\n' + note + '\n' + prompt.join('\n\n');
    skill.packages = active.map((p) => p.name);
    skill.extraChars = extra.length;
    skill.guide += extra;
  }
  function metadata(item, targets, refs, enabled, old) {
    const mapped = targets.map((t) => ({ team: t.team, skill: t.skill || '' }));
    if (enabled && !mapped.length) error('target');
    if (
      mapped.some((t, i) =>
        mapped.slice(0, i).some((x) => x.team === t.team && (!x.skill || !t.skill || x.skill === t.skill))
      )
    )
      error('overlap');
    const result = {
      id: old?.id || crypto.randomUUID(),
      revision: old?.revision || crypto.randomUUID(),
      source: { ...item.source },
      name: item.name,
      description: item.description,
      targets: mapped,
      refs: [...new Set(refs)],
      enabled,
      count: item.files.length,
      bytes: item.files.reduce((n, f) => n + f.data.byteLength, 0),
    };
    if (!valid(result)) error('manifest');
    return result;
  }
  function fit(p, body, teams) {
    for (const t of p.targets) {
      const team = teams.find((x) => x.id === t.team && !x.removed);
      if (!team || (t.skill && !team.skills.some((s) => s.name === t.skill))) error('target');
      if (!p.enabled) continue;
      for (const skill of team.skills) {
        if (t.skill && skill.name !== t.skill) continue;
        const others = matches(t.team, skill.name).filter((x) => x.id !== p.id && x.enabled);
        const parts = others.map((x) => cached.get(x.revision));
        if (parts.some((x) => !x)) error('missing');
        if ([body, ...parts].join('\n\n').length > limit) error('length');
      }
    }
  }

  let database;
  function open() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const req = indexedDB.open('plum.office.skillfiles', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('files');
        req.onsuccess = () => {
          req.result.onversionchange = () => {
            req.result.close();
            database = null;
          };
          resolve(req.result);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(Error('database'));
      }).catch(() => {
        database = null;
        error('database');
      });
    }
    return database;
  }
  async function transaction(method, key, item) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', method === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('files');
      const req =
        method === 'get' ? store.get(key) : method === 'delete' ? store.delete(key) : store.add(item, key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || Error('database'));
    }).catch(() => error('database'));
  }
  async function read(p) {
    const item = await transaction('get', p.revision);
    if (
      !item ||
      identity(item) !== identity(p) ||
      p.name !== item.name ||
      item.source.sha !== p.source.sha ||
      item.files?.[0]?.path !== 'SKILL.md' ||
      item.files.length !== p.count
    )
      error('missing');
    return item;
  }
  function load() {
    const queue = [...entries].filter((p) => p.enabled);
    if (queue.length === 0) return firstLoad;
    loading = true;
    firstLoad = (async () => {
      for (const p of queue) {
        try {
          const item = await read(p);
          if (entries.includes(p)) cached.set(p.revision, compile(item, p.refs));
        } catch {
          /* attach blocks just the affected tasks until repaired. */
        }
      }
    })().finally(() => {
      loading = false;
    });
    return firstLoad;
  }
  // save() is synchronous and re-checks both open turns and the local
  // profile generation after the asynchronous file transaction.
  async function commit({ item, prior, write = false, targets, refs, enabled, remove = false, teams, save }) {
    if (busy) error('busy');
    busy = true;
    try {
      await firstLoad;
      if (prior && !entries.includes(prior)) error('conflict');
      if (!remove && item) {
        const duplicate = previous(item);
        if (duplicate && duplicate !== prior) error('duplicate');
      }
      let p, body;
      if (!remove) {
        if (item) {
          p = metadata(item, targets, refs, enabled, prior);
          if (write) p.revision = crypto.randomUUID();
          body = compile(item, p.refs);
          fit(p, body, teams);
        } else {
          if (!prior || enabled) error('missing');
          p = { ...prior, enabled: false };
        }
      } else if (!prior) error('missing');
      const snapshot = entries;
      const next = remove
        ? snapshot.filter((x) => x !== prior)
        : prior
          ? snapshot.map((x) => (x === prior ? p : x))
          : [p, ...snapshot];
      if (write) await transaction('add', p.revision, item);
      try {
        if (entries !== snapshot) error('conflict');
        save(next);
      } catch (e) {
        if (write) await transaction('delete', p.revision).catch(() => {});
        throw e;
      }
      configure(next);
      if (p && body) cached.set(p.revision, body);
      let cleanup = true;
      if (prior && (write || remove)) {
        try {
          await transaction('delete', prior.revision);
        } catch {
          cleanup = false;
        }
      }
      return { entry: p, cleanup };
    } finally {
      busy = false;
    }
  }
  const api = Object.freeze({
    configure,
    attach,
    load,
    read,
    commit,
    previous,
    unlink,
    matches,
    compile,
    allowed,
    text,
    limit,
    metadata,
    fit,
    list: () => entries,
    ready: () => firstLoad,
    has: (p) => cached.has(p.revision),
    get busy() {
      return busy || loading;
    },
  });
  globalThis.PlumLibrary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
