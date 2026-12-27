'use strict';
(function () {
  // Model prices are optional user settings, never defaults or provider facts.
  // Store only token counts and provider amounts in the ledger. A price edit
  // recalculates the view, so it does not rewrite earlier calls.
  const rateKey = 'plum.office.usageRates.v1';
  const isModel = (id) => typeof id === 'string' && /^(?:gpt|claude|agy)-[a-zA-Z0-9._-]{1,76}$/.test(id);
  const canPriceModel = (id) => isModel(id) && id !== 'gpt-codex-default';
  const validRate = (n) =>
    Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER && Number(n.toFixed(8)) === n;
  const validPrices = (v) => Array.isArray(v) && v.length === 3 && [0, 1, 2].every((i) => validRate(v[i]));
  function parsePrice(value) {
    // Number('') and Number('0x10') are valid JavaScript but invalid form inputs.
    const text = typeof value === 'string' ? value.trim() : '';
    if (!/^(?:\d+(?:\.\d{0,8})?|\.\d{1,8})$/.test(text)) return null;
    const n = Number(text);
    return validRate(n) ? n : null;
  }
  function readPrices(storage) {
    const raw = storage.getItem(rateKey);
    if (raw == null) return {};
    const rates = JSON.parse(raw);
    if (
      !rates ||
      typeof rates !== 'object' ||
      Array.isArray(rates) ||
      Object.entries(rates).some(([model, values]) => !canPriceModel(model) || !validPrices(values))
    )
      throw Error('Invalid model rates');
    return rates;
  }
  function writePrices(storage, model, values) {
    if (!canPriceModel(model) || (values !== null && !validPrices(values)))
      throw Error('Invalid model rates');
    // Merge with the latest saved table. Never advertise a change before storage
    // accepts it. A failed write leaves the old in-memory table in use.
    const next = readPrices(storage);
    if (values === null) delete next[model];
    else next[model] = values.slice();
    if (Object.keys(next).length) storage.setItem(rateKey, JSON.stringify(next));
    else storage.removeItem(rateKey);
    return next;
  }
  const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);
  const usd = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
  const hour = 3600000;
  // The selected route determines the service. Response metadata may refine the
  // model version, but must never switch billing tables across providers.
  const serviceOf = (model) =>
    /^agy-/.test(model)
      ? 'antigravity'
      : /^claude-/.test(model)
        ? 'claude'
        : /^gpt-/.test(model)
          ? 'codex'
          : 'unknown';
  function normalize(e) {
    const u = e.usage || {};
    const raw = count(u.input_tokens),
      out = count(u.output_tokens);
    let cached = count(u.cached_input_tokens),
      write = count(u.cache_creation_input_tokens),
      reason = count(u.reasoning_output_tokens);
    if (raw == null || cached > raw) cached = null;
    if (out == null || reason > out) reason = null;
    if (raw == null || cached == null || write > raw - cached) write = null;
    const badWrite = u.cache_creation_input_tokens != null && write == null;
    // Cached tokens are a subset of input. Reasoning is a subset of output.
    const input = raw != null && cached != null && !badWrite ? raw - cached - (write || 0) : null;
    const total = raw != null && out != null ? count(raw + out) : null;
    const service = serviceOf(e.model);
    const reportedModel = isModel(u.model) && serviceOf(u.model) === service ? u.model : null;
    const model = reportedModel || e.model;
    // A contradictory or malformed reported ID cannot justify a route-based price.
    const modelSource = reportedModel ? 'reported' : u.model == null ? 'requested' : 'conflict';
    const reported = usd(u.cost_usd);
    return {
      id: e.id,
      room: e.room,
      turn: e.turn,
      team: e.team,
      service,
      model,
      requestedModel: e.model,
      modelSource,
      effort: e.effort,
      started: e.started,
      at: e.at,
      status: e.status,
      raw,
      input,
      output: out,
      reason,
      cached,
      write,
      total,
      cost: reported,
      reported,
      estimated: null,
      rate: null,
    };
  }
  // A reported provider amount always wins, including 0. Legacy costs may
  // contain a retired automatic estimate, so ignore cost, rate and estimated.
  function priced(row, prices = {}) {
    const reported = usd(row.reported);
    // The usual path needs no copy, even when a large ledger refreshes.
    if (
      row.reported === reported &&
      row.cost === reported &&
      row.estimated === null &&
      row.rate === null &&
      (reported != null || !Object.hasOwn(prices, row.model))
    )
      return row;
    const { model, requestedModel, modelSource, raw, input, cached, output, total, write } = row;
    const service = row.service ?? serviceOf(model);
    const exact =
      canPriceModel(model) &&
      serviceOf(model) === service &&
      modelSource !== 'conflict' &&
      (requestedModel == null ||
        (isModel(requestedModel) &&
          serviceOf(requestedModel) === service &&
          (modelSource === 'reported' || requestedModel === model)));
    const rates = exact && Object.hasOwn(prices, model) ? prices[model] : null;
    let estimated = null;
    if (
      reported == null &&
      row.status !== 'running' &&
      validPrices(rates) &&
      [raw, input, cached, output, total].every((n) => count(n) != null) &&
      (write == null || count(write) != null) &&
      raw === input + cached + (write ?? 0) &&
      total === raw + output
    ) {
      const [base, read, out] = rates;
      // Separate writes are part of the non-read input price. Do not infer
      // discounts, long-context tiers or a cache hit count that wasn't reported.
      estimated = usd(((raw - cached) * base + cached * read + output * out) / 1e6);
    }
    return {
      ...row,
      reported,
      estimated,
      cost: reported ?? estimated,
      rate: estimated == null ? null : 'user',
    };
  }
  const filter = (rows, room, period, now = Date.now()) =>
    rows.filter(
      (x) =>
        (!room || room === x.room) && x.at <= now && (period === 'all' || x.at > now - Number(period) * hour)
    );
  const metrics = [
    'raw',
    'input',
    'output',
    'cached',
    'write',
    'reason',
    'total',
    'cost',
    'estimated',
    'reported',
  ];
  function summary(rows) {
    const data = {
      calls: rows.length,
      turns: new Set(rows.map((x) => x.turn)).size,
      rooms: new Set(rows.map((x) => x.room)).size,
      missing: 0,
      unpriced: 0,
      priced: 0,
      active: 0,
      failed: 0,
      known: {},
      cacheBase: 0,
    };
    for (const k of metrics) {
      data[k] = null;
      data.known[k] = 0;
    }
    for (const x of rows) {
      if (x.status === 'running') data.active++;
      else if (x.status !== 'done') data.failed++;
      if (x.total == null) data.missing++;
      else if (x.cost == null) data.unpriced += x.total;
      else data.priced += x.total;
      if (x.cached != null) data.cacheBase += x.raw;
      for (const k of metrics)
        if (x[k] != null) {
          data[k] = (data[k] ?? 0) + x[k];
          data.known[k]++;
        }
    }
    data.hit = data.cacheBase ? data.cached / data.cacheBase : null;
    data.coverage = data.total ? data.priced / data.total : null;
    return data;
  }
  function groups(rows, field, keys = []) {
    const map = new Map(keys.map((k) => [k, []]));
    for (const row of rows) {
      // Existing IndexedDB rows have only the model. No history rewrite needed.
      const k = field === 'service' ? (row.service ?? serviceOf(row.model)) : row[field];
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(row);
    }
    return [...map].map(([name, items]) => ({ name, items, ...summary(items) }));
  }
  function chart(rows, period, now = Date.now()) {
    const earliest = rows.reduce((n, r) => Math.min(n, r.at), now);
    const span = period === 'all' ? Math.max(hour, now - earliest) : Number(period) * hour;
    const size =
      span <= 5 * hour
        ? hour / 4
        : span <= 24 * hour
          ? hour
          : span <= 168 * hour
            ? hour * 6
            : Math.max(1, Math.ceil(span / (30 * 24 * hour))) * 24 * hour;
    const n = Math.ceil(span / size),
      from = now - n * size;
    const bins = Array.from({ length: n }, (_, i) => ({
      from: from + i * size,
      to: from + (i + 1) * size,
      total: 0,
      calls: 0,
      missing: 0,
    }));
    for (const r of rows) {
      const b = bins[Math.max(0, Math.min(n - 1, Math.ceil((r.at - from) / size) - 1))];
      if (r.total == null) b.missing++;
      else b.total += r.total;
      b.calls++;
    }
    return { bins, size };
  }
  // Store only metering fields. Each terminal event overwrites its running marker,
  // even if the user is viewing another room by the time that event arrives.
  function journal(changed) {
    const map = new Map(),
      pending = new Map();
    const checkpointKey = 'plum.office.usage.pending.v1';
    let storage,
      loaded = false,
      problem = false,
      checkpointValue;
    function failure() {
      problem = true;
      loaded = true;
      changed();
    }
    const ready = new Promise((resolve) => {
      let req;
      try {
        req = indexedDB.open('plum.office.usage', 1);
      } catch {
        resolve(null);
        return;
      }
      req.onupgradeneeded = () => req.result.createObjectStore('calls', { keyPath: 'id' });
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
      req.onsuccess = () => {
        storage = req.result;
        storage.onversionchange = () => {
          storage.close();
          failure();
        };
        resolve(storage);
      };
    });
    async function refresh() {
      const database = await ready;
      if (!database) {
        failure();
        return;
      }
      try {
        const rows = await new Promise((resolve, reject) => {
          const r = database.transaction('calls', 'readonly').objectStore('calls').getAll();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        for (const entry of rows)
          if (!map.has(entry.id)) {
            if (entry.status === 'running') entry.status = 'interrupted';
            map.set(entry.id, entry);
          }
        loaded = true;
        changed();
      } catch {
        failure();
      }
    }
    // A second reader can keep even an explicitly committed transaction queued
    // until after navigation. On page exit retain only unconfirmed, normalized
    // meter records in this tab. Replay by call ID, never by making another call.
    function checkpoint() {
      if (!pending.size) return;
      try {
        const raw = JSON.stringify([...pending.values()]);
        sessionStorage.setItem(checkpointKey, raw);
        checkpointValue = raw;
      } catch {
        /* IndexedDB remains the primary store if tab storage is unavailable. */
      }
    }
    function recover() {
      let raw;
      try {
        raw = sessionStorage.getItem(checkpointKey);
      } catch {
        return;
      }
      if (!raw) return;
      try {
        const rows = JSON.parse(raw),
          fields = Object.keys(normalize({}));
        const labels = [
          'id',
          'room',
          'turn',
          'team',
          'service',
          'model',
          'requestedModel',
          'modelSource',
          'effort',
          'status',
        ];
        if (
          !Array.isArray(rows) ||
          !rows.length ||
          rows.some(
            (r) =>
              !r ||
              !r.id ||
              !r.model ||
              !Number.isFinite(r.at) ||
              !['running', 'done', 'canceled', 'error', 'interrupted'].includes(r.status) ||
              Object.entries(r).some(
                ([k, v]) =>
                  !fields.includes(k) ||
                  (v != null && (labels.includes(k) ? typeof v !== 'string' : !Number.isFinite(v) || v < 0))
              )
          )
        )
          throw Error('Invalid pending usage');
        checkpointValue = raw;
        for (const row of rows) {
          if (row.status === 'running') row.status = 'interrupted';
          map.set(row.id, row);
          void persist(row);
        }
      } catch {
        problem = true;
      }
    }
    async function persist(entry) {
      // Room moves can mutate entry while a previous transaction is in flight.
      // An older oncomplete must not discard a newer snapshot for the same ID.
      const row = { ...entry };
      pending.set(row.id, row);
      const database = storage || (await ready);
      if (!database) {
        failure();
        return;
      }
      try {
        const tx = database.transaction('calls', 'readwrite');
        tx.onabort = failure;
        tx.objectStore('calls').put(row);
        tx.oncomplete = () => {
          if (pending.get(row.id) === row) pending.delete(row.id);
          if (checkpointValue && !pending.size) {
            try {
              if (sessionStorage.getItem(checkpointKey) === checkpointValue)
                sessionStorage.removeItem(checkpointKey);
              checkpointValue = null;
            } catch {
              failure();
            }
          }
        };
        // A reload can drop the renderer before it receives put.onsuccess.
        // Send the commit with the only write, even when the store is busy.
        tx.commit?.();
      } catch {
        failure();
      }
    }
    function record(event) {
      const row = normalize(event);
      const old = map.get(row.id);
      if (old && old.status !== 'running') return;
      map.set(row.id, row);
      void persist(row);
      changed();
    }
    function moveTurn(turn, room) {
      if (!turn || !room) return;
      for (const row of map.values())
        if (row.turn === turn && row.room !== room) {
          row.room = room;
          void persist(row);
        }
      changed();
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pagehide', checkpoint);
      recover();
    }
    void refresh();
    return {
      record,
      refresh,
      moveTurn,
      rows: () => [...map.values()],
      get ready() {
        return loaded;
      },
      get problem() {
        return problem;
      },
    };
  }
  const api = {
    rateKey,
    canPriceModel,
    parsePrice,
    readPrices,
    writePrices,
    priced,
    serviceOf,
    normalize,
    summary,
    groups,
    chart,
    filter,
    journal,
    hour,
  };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Usage = api;
})();
