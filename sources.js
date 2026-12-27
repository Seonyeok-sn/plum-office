'use strict';
// Account figures and local execution records overlap. Never add across sources.
const SourcePanel = (() => {
  const native = window.chrome?.webview;
  let available = false,
    visible = false,
    request = '',
    snapshot = null,
    timeout,
    refreshTimer;
  let span = '24',
    exact = false,
    sort = 'total',
    ascending = false,
    expanded = '',
    daily = false;
  const meter = document.getElementById('meter');
  const sources = new Set();
  const nf = new Intl.NumberFormat(LOCALE);
  const number = (n) => (n == null ? '—' : nf.format(n));
  const compact = (n) => {
    if (n == null) return '—';
    if (exact || n < 10000) return number(n);
    const power = n >= 1e9 ? 9 : n >= 1e6 ? 6 : 3;
    return Number((n / 10 ** power).toPrecision(4)) + { 3: 'K', 6: 'M', 9: 'B' }[power];
  };
  const pct = (n) =>
    n == null
      ? '—'
      : n > 0 && n < 0.05
        ? '<0.1%'
        : n < 100 && n >= 99.95
          ? '>99.9%'
          : Number(n.toFixed(1)) + '%';
  const time = (at, day = false) =>
    at
      ? new Date(at).toLocaleString(LOCALE, {
          ...(day ? { month: 'numeric', day: 'numeric' } : {}),
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        })
      : '';
  const name = (k) =>
    k?.replace(
      /^gpt-([0-9.]+)-(luna|sol|terra|astra)$/i,
      (_, v, m) => 'GPT-' + v + ' ' + m[0].toUpperCase() + m.slice(1)
    ) || L('모델 미보고', 'Unknown model');
  function receive({ data: m }) {
    if (m?.type === 'ready') {
      available = m.usageSources === true;
      const enabled = m.available && Array.isArray(m.models) ? m.models : [];
      sources.clear();
      if (enabled.some((name) => /^gpt-/.test(name))) {
        sources.add('codex');
        sources.add('chatgpt');
      }
      // Older hosts expose a standalone quota probe without a provider switch.
      if (m.antigravity !== true || enabled.some((name) => /^agy-/.test(name))) sources.add('antigravity');
      // Never carry one sign-in or provider selection into another. A late host
      // reply has the old request ID and cannot repopulate this view.
      clearTimeout(timeout);
      request = '';
      snapshot = null;
      if (visible && meter.open) render();
      return;
    }
    if (!request || m?.id !== request) return;
    if (m.type === 'usagePartial' && sources.has(m.source)) {
      snapshot = { ...snapshot, at: m.at, [m.source]: m.data };
    } else if (m.type === 'usageSources') {
      clearTimeout(timeout);
      request = '';
      snapshot = { at: m.at };
      for (const key of sources) snapshot[key] = m[key];
    } else return;
    if (visible && meter.open) render();
  }
  if (native) native.addEventListener('message', receive);
  const pending = (x) => !x && !!request;
  function fetchStats(force = false) {
    if (!available || !sources.size || request || (!force && snapshot && Date.now() - snapshot.at < 60000))
      return;
    const id = (request = crypto.randomUUID());
    snapshot = null;
    function fail() {
      if (id !== request) return;
      request = '';
      snapshot ??= {};
      if (visible && meter.open) render();
    }
    timeout = setTimeout(fail, 12500);
    try {
      native.postMessage({ op: 'usageSources', id });
    } catch {
      fail();
    }
  }
  const tip = (txt) => `<div class="src-tip">${h(txt)}</div>`;
  const busy = () =>
    `<div class="src-tip" role="status"><i class="dot running"></i>${L('사용 기록을 확인하고 있어요.', 'Checking usage…')}</div>`;
  const title = (label, sub) =>
    `<div class="src-title"><strong>${label}</strong><small>${h(sub)}</small></div>`;
  function gauge(label, n, reset, alt = '') {
    const value = n == null ? '' : Math.max(0, Math.min(100, n)),
      end =
        reset && reset > Date.now()
          ? L(time(reset, true) + ' 갱신', 'Resets ' + time(reset, true))
          : reset
            ? L('갱신 시점 지남', 'Reset time passed')
            : '';
    return `<div class="src-gauge"><span>${h(label)}</span><strong>${h(alt || (value === '' ? '—' : pct(value) + L(' 남음', ' remaining')))}</strong>
    <div class="src-track">${value === '' ? '' : `<i style="width:${value}%;background:${value < 10 ? '#f0797e' : value < 25 ? '#e0a36c' : 'var(--ink)'}"></i>`}</div>
    <small>${h(end || L('갱신 시각 미제공', 'Reset time unavailable'))}</small></div>`;
  }
  function account(data, local) {
    if (!sources.has('codex'))
      return `<section>${title(L('ChatGPT 계정', 'ChatGPT account'), L('Codex 연결 안 됨', 'Codex disconnected'))}${tip(L('Codex를 연결하고 새로고침하면 계정 한도와 이 기기의 기록을 볼 수 있어요.', 'Connect Codex and refresh to see account limits and usage on this device.'))}</section>`;
    const fallback =
      !data?.limits?.length && !pending(data) && (local?.limits || []).filter((l) => l.reset > Date.now());
    const limits = fallback?.length ? fallback : data?.limits || [];
    let body = '';
    if (pending(data)) body = busy();
    else {
      const stamp = (l) =>
        l.minutes === 10080
          ? L('주간', 'Weekly')
          : l.minutes === 300
            ? L('5시간', '5h')
            : l.minutes
              ? number(l.minutes) + L('분', ' min')
              : L('계정', 'Account');
      if (limits.length)
        body += `<div class="src-limits">${limits.map((l) => gauge((l.name && l.name !== 'codex' ? l.name + ' · ' : '') + stamp(l), l.used == null ? null : 100 - l.used, l.reset)).join('')}</div>`;
      if (fallback?.length)
        body += tip(
          L('Codex 마지막 기록 기준 · ', 'Last Codex record · ') +
            time(Math.max(...fallback.map((l) => l.at)), true)
        );
      if (!limits.length)
        body += tip(
          L(
            '계정 한도를 확인하지 못했어요. Codex에서 ChatGPT 로그인 상태를 확인하세요.',
            'Could not read account limits. Check that Codex is signed in with ChatGPT.'
          )
        );
      const days = (data?.days || []).slice().sort((a, b) => a.date.localeCompare(b.date));
      if (data?.lifetime != null || data?.peak != null || days.length) {
        const latest = days.at(-1),
          entries = days.slice(-30),
          peak = Math.max(...entries.map((x) => x.tokens), 1);
        body += `<div class="src-history"><label>${L('누적 토큰', 'Total tokens')}<b title="${number(data.lifetime)}">${compact(data.lifetime)}</b></label>
      <label>${L('일 최대', 'Daily peak')}<b title="${number(data.peak)}">${compact(data.peak)}</b></label>
      ${latest ? `<label>${h(latest.date.slice(5).replace('-', L('.', '/')))}${L(' 토큰', ' tokens')}<b title="${number(latest.tokens)}">${compact(latest.tokens)}</b></label>` : ''}
      <div class="src-bars" role="img" aria-label="${L('최근 기록일별 토큰', 'Tokens by day')}">${entries.map((x) => `<i title="${h(x.date)} · ${number(x.tokens)}${L(' 토큰', x.tokens === 1 ? ' token' : ' tokens')}" style="height:${Math.max(3, (x.tokens / peak) * 100)}%"></i>`).join('')}</div>
      ${latest ? `<button data-daily aria-expanded="${daily}">${L('일별 기록', 'Daily history')} ${ic(daily ? 'up' : 'down', 13)}</button>` : ''}</div>`;
        if (latest && daily)
          body += `<div class="src-daily" tabindex="0" aria-label="${L('보고된 날짜별 토큰 수', 'Reported token counts by date')}">${days
            .reverse()
            .map(
              (d) =>
                `<div><time>${h(d.date)}</time><i style="width:${Math.min(100, (d.tokens / (data.peak || peak)) * 100)}%"></i><b>${number(d.tokens)}</b></div>`
            )
            .join('')}</div>`;
      }
    }
    return `<section>${title(L('ChatGPT 계정', 'ChatGPT account'), data?.at ? L('Codex 보고 기준 · ', 'Reported by Codex · ') + time(data.at) : L('Codex 보고 기준', 'Reported by Codex'))}${body}</section>`;
  }
  function google(data) {
    if (!sources.has('antigravity'))
      return `<section class="src-google">${title('Antigravity', L('연결 안 됨', 'Not connected'))}${tip(L('AI 연결에서 Antigravity를 켜고 새로고침하면 모델 그룹별 잔여 한도를 볼 수 있어요.', 'Enable Antigravity in AI connections and refresh to see the remaining quota for each model group.'))}</section>`;
    let body = '';
    if (pending(data)) body = busy();
    else if (data?.limits?.length) {
      const groups = [...new Set(data.limits.map((s) => s.name))];
      body = groups
        .map(
          (k) =>
            `<div class="src-ags"><b>${h(k)}</b><div class="src-limits">${data.limits
              .filter((x) => x.name === k)
              .map((l) =>
                gauge(
                  l.window === 'weekly'
                    ? L('주간', 'Weekly')
                    : l.window === '5h'
                      ? L('5시간', '5h')
                      : l.window,
                  l.disabled ? null : l.remaining,
                  l.resetAt,
                  l.disabled
                    ? L('사용 불가', 'Unavailable')
                    : l.remaining == null && l.count != null
                      ? number(l.count) + L('회 남음', l.count === 1 ? ' call left' : ' calls left')
                      : ''
                )
              )
              .join('')}</div></div>`
        )
        .join('');
    } else
      body = tip(
        {
          login: L(
            'Antigravity CLI에서 로그인한 뒤 새로고침하세요.',
            'Sign in to the Antigravity CLI, then refresh.'
          ),
          cli: L(
            '이 기기에서 공식 Antigravity CLI를 확인하지 못했어요.',
            'Could not find the official Antigravity CLI on this device.'
          ),
          empty: L('Antigravity에서 보고한 한도가 없어요.', 'Antigravity did not report limits.'),
          timeout: L(
            '응답이 늦어지고 있어요. 잠시 뒤 새로고침하세요.',
            'The request timed out. Refresh in a moment.'
          ),
          format: L(
            '현재 버전의 한도 정보를 읽지 못했어요.',
            'Could not read the quota format in this version.'
          ),
        }[data?.reason] ||
          L(
            'Antigravity 한도를 조회하지 못했어요. 로그인과 연결 상태를 확인하세요.',
            'Could not load Antigravity limits. Check your sign-in and connection.'
          )
      );
    if (data?.status === 'partial')
      body += tip(L('일부 한도 정보를 읽지 못했어요.', 'Some limits are unavailable.'));
    return `<section class="src-google">${title('Antigravity', data?.at ? L('모델 그룹별 한도 · ', 'Model group quotas · ') + time(data.at) : L('모델 그룹별 한도', 'Model group quotas'))}${body}</section>`;
  }
  const fields = [
    ['input', L('일반 입력', 'Uncached input')],
    ['output', L('출력', 'Output')],
    ['reason', L('추론', 'Reasoning')],
    ['cached', L('캐시 읽기', 'Cache read')],
    ['write', L('캐시 쓰기', 'Cache write')],
    ['total', L('합계', 'Total')],
    ['calls', L('보고 수', 'Reports')],
    ['share', L('비중', 'Share')],
    ['hit', L('캐시 적중', 'Cache hit')],
  ];
  function aggregate(items) {
    const s = Usage.summary(items);
    s.calls = items.reduce((n, i) => n + i.calls, 0);
    return s;
  }
  function pc(data, at) {
    const cap = `<div class="src-local">${title('Codex', isMac ? L('이 Mac · 토큰 기록', 'Tokens on this Mac') : L('이 PC · 토큰 기록', 'Tokens on this PC'))}<span class="stretch"></span>
    <label><input type="checkbox" data-src-exact ${exact ? 'checked' : ''}>${L('전체 숫자', 'Exact counts')}</label>
    <div class="u-tabs">${['5', '24', '168'].map((k) => `<button data-pc-span="${k}" aria-pressed="${span === k}">${k === '168' ? L('7일', '7d') : k + L('시간', 'h')}</button>`).join('')}</div></div>`;
    if (pending(data)) return cap + busy();
    if (!data || data.status === 'unavailable')
      return (
        cap + tip(L('이 기기의 Codex 기록을 읽을 수 없어요.', 'Could not read Codex records on this device.'))
      );
    const rows = Usage.filter(data.rows || [], null, span, at);
    const warn =
      data.status === 'partial'
        ? tip(
            L(
              '일부 기록을 읽지 못해 확인한 수치만 보여요.',
              'Some records could not be read. Showing the available figures.'
            )
          )
        : '';
    if (!rows.length)
      return (
        cap + warn + tip(L('이 기간에 보고된 사용 기록이 없어요.', 'No usage was reported in this period.'))
      );
    const total = aggregate(rows);
    const groups = [...new Set(rows.map((x) => x.model))].map((model) => {
      const items = rows.filter((x) => x.model === model);
      return { model, items, ...aggregate(items) };
    });
    const key = sort === 'share' ? 'total' : sort;
    groups.sort((a, b) =>
      a[key] == null
        ? b[key] == null
          ? 0
          : 1
        : b[key] == null
          ? -1
          : (ascending ? 1 : -1) * (a[key] - b[key])
    );
    const th = fields
      .map(
        ([k, v]) =>
          `<th scope="col" aria-sort="${sort !== k ? 'none' : ascending ? 'ascending' : 'descending'}"><button data-pc-sort="${k}">${v}${sort === k ? (ascending ? ' ↑' : ' ↓') : ''}</button></th>`
      )
      .join('');
    const valueCells = (g, rowsCount) =>
      fields
        .map(([k]) => {
          const ratio = k === 'share' || k === 'hit',
            v = k === 'share' ? (total.total ? g.total / total.total : null) : g[k];
          const val = ratio ? pct(v == null ? null : 100 * v) : compact(v);
          const partial = g.known[k] && g.known[k] < rowsCount;
          return `<td class="u-col-${k}" title="${h(ratio ? val : number(v))}${partial ? L(' · 일부 보고만 포함', ' · partial data') : ''}">${h(val)}${partial ? '*' : ''}</td>`;
        })
        .join('');
    function row(g, index) {
      const isOpen = expanded === String(g.model),
        label = h(name(g.model));
      let html = `<tr><th scope="row"><button data-pc-row="${h(String(g.model))}" aria-expanded="${isOpen}">${ic(isOpen ? 'down' : 'right', 14)}<b title="${label}">${label}</b></button></th>${valueCells(g, g.items.length)}</tr>`;
      if (isOpen) {
        const size = Usage.hour * (span === '168' ? 6 : span === '24' ? 1 : 0.25);
        const bins = new Map();
        for (const item of g.items) {
          const end = at - Math.floor((at - item.at) / size) * size;
          if (!bins.has(end)) bins.set(end, []);
          bins.get(end).push(item);
        }
        for (const [end, items] of [...bins].sort((a, b) => b[0] - a[0])) {
          html += `<tr class="u-child"><th scope="row"><div>${h(time(end - size, true))} – ${h(time(end))}</div></th>${valueCells(aggregate(items), items.length)}</tr>`;
        }
      }
      return html;
    }
    return (
      cap +
      warn +
      `<div class="u-sheet src-sheet" role="region" aria-label="${L('기기 사용 기록', 'Device usage')}" tabindex="0"><table class="u-table"><thead><tr><th scope="col">${L('모델 · 시간대', 'Model · Time')}</th>${th}</tr></thead><tbody>${groups.map(row).join('')}</tbody><tfoot><tr><th scope="row">${L(isMac ? '이 Mac 합계' : '이 PC 합계', 'Device total')}</th>${valueCells(total, rows.length)}</tr></tfoot></table></div>
   <div class="u-foot"><span>${L('추론은 출력에 포함돼요. 보고 수는 사용량 기록 건수예요.', 'Output includes reasoning. Reports count the usage entries on this device.')}</span><span>${L('— 미보고　 * 일부 보고', '— Not reported　 * Partial data')}</span></div>`
    );
  }
  function render() {
    if (!visible) return;
    const old = meter.querySelector('.u-body'),
      y = old?.scrollTop || 0,
      sheet = meter.querySelector('.u-sheet'),
      x = sheet?.scrollLeft || 0,
      v = sheet?.scrollTop || 0;
    const dayScroll = meter.querySelector('.src-daily')?.scrollTop || 0;
    const focus = meter.contains(document.activeElement)
      ? [...document.activeElement.attributes].find((a) => a.name.startsWith('data-'))
      : null;
    const d = snapshot || {};
    meter.innerHTML = `<header class="u-head src-head"><h2 id="usageTitle">${L('사용량', 'Usage')}</h2>${tabs(true)}
   <div class="u-range"><span class="u-sync">${request ? L('조회 중', 'Updating') : d.at ? L(time(d.at) + ' 확인', 'Checked ' + time(d.at)) : ''}</span>
   <button class="icon" data-sync-sources aria-label="${L('사용량 새로고침', 'Refresh usage')}" ${request || !sources.size ? 'disabled' : ''}>${ic('refresh', 17)}</button>
   <button class="icon" data-usage-close aria-label="${L('사용량 닫기', 'Close usage')}">${ic('close', 17)}</button></div></header>
   <div class="u-body src-body">${
     available
       ? `<div class="src-grid">${account(d.chatgpt, d.codex)}${google(d.antigravity)}</div>
    <div class="src-note">${L(
      '계정과 기기 기록은 겹칠 수 있어 따로 집계해요. 이 앱에서 보낸 요청과 Claude Code 사용량은 ‘이 앱’에서 확인하세요.',
      'Account and device records may overlap, so totals stay separate. See “This app” for Plum Office requests, including Claude Code calls.'
    )}</div>
    ${sources.has('codex') ? pc(d.codex, d.at) : ''}`
       : tip(
           L(
             isMac
               ? '계정 및 기기 조회는 최신 Mac용 Plum Office 앱에서 사용할 수 있어요.'
               : '계정 및 기기 조회는 최신 Plum Office.exe에서 사용할 수 있어요.',
             `To view account and device usage, open the latest Plum Office for ${desktopOS}.`
           )
         )
   }</div>`;
    meter.querySelector('.u-body').scrollTop = y;
    const next = meter.querySelector('.u-sheet');
    if (next) {
      next.scrollLeft = x;
      next.scrollTop = v;
    }
    if (dayScroll && meter.querySelector('.src-daily'))
      meter.querySelector('.src-daily').scrollTop = dayScroll;
    if (focus)
      [...meter.querySelectorAll('[' + focus.name + ']')]
        .find((b) => b.getAttribute(focus.name) === focus.value)
        ?.focus({ preventScroll: true });
  }
  function tabs(active, compare = false) {
    return `<div class="u-tabs src-tabs" role="group" aria-label="${L('사용량 보기', 'Usage view')}"><button data-src="app" aria-pressed="${!active && !compare}">${L('이 앱', 'This app')}</button><button data-src="compare" aria-pressed="${compare}">${L('실행 비교', 'Compare runs')}</button>${available || active ? `<button data-src="external" aria-pressed="${active}">${L('계정·기기', 'Account & device')}</button>` : ''}</div>`;
  }
  function open() {
    visible = true;
    fetchStats();
    render();
    if (!meter.open) meter.showModal();
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (visible && meter.open && !document.hidden) {
        fetchStats();
        render();
      }
    }, 60000);
  }
  function leave() {
    visible = false;
    clearInterval(refreshTimer);
  }
  meter.addEventListener('close', leave);
  function action(d) {
    if ('syncSources' in d) fetchStats(true);
    if ('daily' in d) daily = !daily;
    if (d.pcSpan) {
      span = d.pcSpan;
      expanded = '';
    }
    if (d.pcRow) expanded = expanded === d.pcRow ? '' : d.pcRow;
    if (d.pcSort) {
      ascending = d.pcSort === sort ? !ascending : false;
      sort = d.pcSort;
    }
    if ('srcExact' in d) exact = !exact;
    render();
  }
  return {
    open,
    leave,
    tabs,
    action,
    get available() {
      return available;
    },
    get visible() {
      return visible;
    },
  };
})();
