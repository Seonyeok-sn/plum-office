'use strict';
// A dated point of comparison, deliberately independent of invoices, account-wide
// allowance, app totals and the user's price table. Also used by the static site.
(() => {
  const date = '2026-12-27';
  const sources = Object.freeze({
    credits: 'https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business',
    api: 'https://developers.openai.com/api/docs/pricing?context-length=short',
    sol: 'https://developers.openai.com/api/docs/models/gpt-6.1-sol',
  });
  // Per million tokens, in this order: input minus cache reads, cache reads, output.
  // Standard speed only. No extrapolation by model family or from a CLI default.
  const rates = Object.freeze({
    'gpt-6-luna': { api: [0.1, 0.01, 0.5], credits: [2.5, 0.25, 12.5] },
    'gpt-6.1-terra': { api: [1, 0.05, 5], credits: [25, 1.25, 125] },
    'gpt-6.1-sol': { api: [2, 0.1, 10], credits: [50, 2.5, 250] },
    'gpt-6-astra': { api: [10, 1, 50], credits: [250, 25, 1250] },
    'gpt-6.2-sol': { api: [2, 0.1, 10], credits: [50, 2.5, 250] },
    'gpt-6.2-astra': { api: [8, 0.4, 40], credits: [200, 10, 1000] },
    'gpt-6.3-astra': { api: [8, 0.4, 40], credits: [200, 10, 1000] },
  });
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  const amount = (n) => Number.isFinite(n) && n >= 0;
  const clean = (n) => (Number.isSafeInteger(n) ? n : +n.toPrecision(15));
  function reference(row, table = rates) {
    const { model, requestedModel, modelSource, raw, input, cached, output, total, write } = row;
    if (
      row.status !== 'done' ||
      typeof model !== 'string' ||
      !Object.hasOwn(table, model) ||
      (row.service != null && row.service !== 'codex') ||
      !['reported', 'requested'].includes(modelSource) ||
      (requestedModel != null &&
        (typeof requestedModel !== 'string' ||
          !/^gpt-/.test(requestedModel) ||
          (modelSource !== 'reported' && requestedModel !== model))) ||
      ![raw, input, cached, output, total].every(count) ||
      (write != null && !count(write)) ||
      raw !== input + cached + (write ?? 0) ||
      total !== raw + output
    )
      return { api: null, credits: null };
    const value = ([base, read, out]) => clean(((raw - cached) * base + cached * read + output * out) / 1e6);
    // An explicit cache write has a separate API tariff whose duration is unknown.
    // If omitted we show a simple text-token equivalent with no write surcharge.
    return {
      api: raw <= 272000 && !write ? value(table[model].api) : null,
      credits: value(table[model].credits),
    };
  }
  function sum(rows, field) {
    if (!rows.length || !rows.every((r) => amount(r[field]))) return null;
    const n = rows.reduce((v, r) => v + r[field], 0);
    return amount(n) && n <= Number.MAX_SAFE_INTEGER ? clean(n) : null;
  }
  function summarize(rows, table = rates) {
    const priced = rows.map((row) => reference(row, table));
    const pending = rows.filter((r) => r.status === 'running').length;
    const failed = rows.filter((r) => r.status !== 'done' && r.status !== 'running').length;
    const full = rows.length > 0 && !pending && !failed;
    const all = (k) => (full ? sum(rows, k) : null);
    return {
      calls: rows.length,
      pending,
      failed,
      full,
      raw: all('raw'),
      cached: all('cached'),
      output: all('output'),
      reason: all('reason'),
      total: all('total'),
      api: sum(priced, 'api'),
      credits: sum(priced, 'credits'),
      reported: all('reported'),
      estimated: all('estimated'),
      reports: rows.filter((r) => amount(r.reported)).length,
      tokensKnown: rows.filter((r) => count(r.total)).length,
      pricedCalls: priced.filter((r) => r.api != null).length,
      requested: rows.some((r) => r.modelSource === 'requested'),
    };
  }
  function difference(a, b) {
    if (!amount(a) || !amount(b)) return { delta: null, percent: null };
    const units = (v) => BigInt(v.toFixed(8).replace('.', ''));
    const delta = valid(a) && valid(b) ? Number(units(b) - units(a)) / 1e8 : clean(b - a);
    const percent = a > 0 ? clean((delta / a) * 100) : null;
    return { delta, percent: Number.isFinite(percent) ? percent : null };
  }
  // No prompt, room name or account identifier is stored. Bind the user-entered
  // amount to the complete set of call IDs so a later retry invalidates it.
  const key = (turn) => 'plum.office.receipt.v1.' + turn;
  function fingerprint(rows) {
    if (
      !rows.length ||
      rows.some(
        (r) =>
          !r.id ||
          typeof r.id !== 'string' ||
          !r.turn ||
          typeof r.turn !== 'string' ||
          r.turn !== rows[0].turn ||
          r.status !== 'done'
      )
    )
      return null;
    const ids = rows.map((r) => r.id).sort();
    return new Set(ids).size === ids.length ? JSON.stringify(ids) : null;
  }
  const valid = (n) => amount(n) && n <= 1e9 && +n.toFixed(8) === n;
  function validEntry(text) {
    if (
      typeof text !== 'string' ||
      text.length > 32 ||
      !/^(?:\d+(?:\.\d{0,8})?|\.\d{1,8})$/.test(text.trim()) ||
      !valid(+text)
    )
      return false;
    const [whole, part = ''] = text.trim().split('.');
    return (+text).toFixed(8) === String(Number(whole)) + '.' + part.padEnd(8, '0');
  }
  const validUnit = (v) => v === 'USD' || v === 'KRW' || v === 'credits';
  function receipt(storage, rows) {
    if (!rows.length) return null;
    const raw = storage.getItem(key(rows[0].turn));
    if (raw === null) return null;
    const data = JSON.parse(raw);
    if (!data || !valid(data.amount) || !validUnit(data.unit) || typeof data.forCalls !== 'string')
      throw Error('Invalid statement entry');
    if (data.forCalls !== fingerprint(rows)) return { stale: true };
    return { amount: data.amount, unit: data.unit };
  }
  function storeReceipt(storage, rows, value, unit) {
    if (!rows.length || !rows[0].turn) throw Error('Missing request');
    const id = key(rows[0].turn);
    if (value === null) {
      storage.removeItem(id);
      return;
    }
    const forCalls = fingerprint(rows);
    if (!forCalls || !validEntry(value) || !validUnit(unit)) throw Error('Invalid statement entry');
    storage.setItem(id, JSON.stringify({ forCalls, amount: +value, unit }));
  }
  const api = { date, sources, rates, reference, summarize, difference, receipt, storeReceipt, validEntry };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.CostCore = api;
})();
