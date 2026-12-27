'use strict';
const UsagePanel = (() => {
  const el = $('meter'),
    nf = new Intl.NumberFormat(LOCALE);
  let prices = {},
    priceLoadFailed = false,
    priceCorrupt = false;
  try {
    prices = Usage.readPrices(localStorage);
  } catch (error) {
    priceLoadFailed = true;
    priceCorrupt = error instanceof SyntaxError || error.message === 'Invalid model rates';
  }
  let selectedRate = '',
    rateNotice = '',
    rateError = false;
  const priceDrafts = new Map();
  const priceWarning = () =>
    priceCorrupt
      ? L(
          '저장된 단가를 읽을 수 없어요. 단가 설정에서 손상된 값을 지우고 다시 입력하세요.',
          'Saved rates are invalid. Open rates and clear the damaged settings to start again.'
        )
      : L(
          '기기의 단가 설정을 읽지 못해 제공자 보고액만 표시해요.',
          'Could not read rates on this device. Only provider amounts are shown.'
        );
  const names = {
    'gpt-codex-default': L('Codex 기본 모델', 'Codex default'),
    'gpt-6-luna': 'GPT-6 Luna',
    'gpt-6.1-sol': 'GPT-6.1 Sol',
    'gpt-6.1-terra': 'GPT-6.1 Terra',
    'gpt-6-astra': 'GPT-6 Astra',
    'claude-haiku': 'Claude Haiku',
    'claude-sonnet': 'Claude Sonnet',
    'claude-opus': 'Claude Opus',
    'agy-gemini-4-neon': 'Gemini Neon',
    'agy-gemini-4-carbon': 'Gemini Carbon',
    'agy-gemini-helium': 'Gemini Helium',
    'agy-gemini-4-hydrogen': 'Gemini Hydrogen',
  };
  const services = { codex: 'Codex', claude: 'Claude Code', antigravity: 'Antigravity' };
  const serviceTitle = (k) =>
    Object.hasOwn(services, k) ? services[k] : L('서비스 미확인', 'Unknown provider');
  const periods = { all: L('전체 기간', 'All time'), 5: '5H', 24: '24H', 168: '7D' };
  // Group by stable IDs across languages. Historical rows store the display label.
  const teams = () => ['ceo', 'routing', 'quick', ...Planner.activeTeams().map((t) => t.id)];
  const roles = new Map([
    ['ceo', 'CEO'],
    ['routing', L('총괄 검토', 'Routing review')],
    ['quick', L('빠른 답변', 'Quick answer')],
  ]);
  const aliases = new Map([
    ['CEO', 'ceo'],
    ['총괄 · 주제 분류', 'routing'],
    ['Routing review', 'routing'],
    ['빠른 답변', 'quick'],
    ['Quick answer', 'quick'],
  ]);
  let roster;
  function syncRoster() {
    if (roster === Planner.teams[0]) return;
    roster = Planner.teams[0];
    for (const [alias, id] of aliases) if (!['ceo', 'routing', 'quick'].includes(id)) aliases.delete(alias);
    for (const id of roles.keys()) if (!['ceo', 'routing', 'quick'].includes(id)) roles.delete(id);
    for (const t of Planner.teams) {
      roles.set(t.id, teamName(t.id) + (t.removed ? L(' · 이전', ' · Former') : ''));
      if (t.removed) continue;
      aliases.set(teamName(t.id), t.id);
      if (t.nameKo) aliases.set(t.nameKo + (t.nameKo.endsWith('팀') ? '' : '팀'), t.id);
      if (t.nameEn) aliases.set(t.nameEn, t.id);
    }
  }
  const teamKey = (k) => {
    syncRoster();
    return roles.has(k) ? k : aliases.get(k) || k;
  };
  const modelTitle = (k) => (Object.hasOwn(names, k) ? names[k] : k);
  const teamTitle = (k) => roles.get(teamKey(k)) || k;
  const roomLabel = (k) => {
    const room = db.items.find((a) => a.id === k);
    return room ? roomTitle(room) : L('이전 채팅방', 'Former room');
  };
  const callCount = (n) => nf.format(n) + L('회', n === 1 ? ' call' : ' calls');
  const tokens = (n) => nf.format(n) + L(' 토큰', n === 1 ? ' token' : ' tokens');
  const missingCount = (n) => L('미보고 ' + nf.format(n) + '건', nf.format(n) + ' unreported');
  const human = (n, exact = false) => {
    if (n == null) return '—';
    if (exact || n < 1000) return nf.format(n);
    const exp = n >= 1e9 ? 9 : n >= 1e6 ? 6 : 3;
    return Number((n / 10 ** exp).toPrecision(3)) + { 3: 'K', 6: 'M', 9: 'B' }[exp];
  };
  const money = (n, exact = false) =>
    n == null
      ? '—'
      : n === 0
        ? '$0.000'
        : n < 1e-7
          ? '<$0.0000001'
          : '$' +
            n.toLocaleString('en-US', {
              minimumFractionDigits: 3,
              maximumFractionDigits: exact
                ? 8
                : n >= 0.01
                  ? 3
                  : Math.min(7, Math.max(4, 2 - Math.floor(Math.log10(n)))),
            });
  const pct = (n) => (n == null ? '—' : (100 * n).toFixed(1) + '%');
  const dd = (n) => String(n).padStart(2, '0');
  const when = (v, withDate = true, seconds = false) => {
    const d = new Date(v);
    return (
      (withDate ? dd(d.getMonth() + 1) + L('.', '/') + dd(d.getDate()) + ' ' : '') +
      dd(d.getHours()) +
      ':' +
      dd(d.getMinutes()) +
      (seconds ? ':' + dd(d.getSeconds()) : '')
    );
  };
  const columns = [
    [
      'input',
      L('입력', 'Input'),
      L(
        '캐시 읽기와 별도 보고된 쓰기를 뺀 입력',
        'Input excluding cache reads and separately reported writes'
      ),
      '#83aaff',
    ],
    [
      'output',
      L('출력', 'Output'),
      L('추론 토큰을 포함한 전체 출력', 'Total output including reasoning tokens'),
      '#ed906e',
    ],
    [
      'cached',
      L('캐시 읽기', 'Cache read'),
      L('입력 중 이미 캐시에 있던 토큰', 'Input tokens read from the cache'),
      '#66c6ae',
    ],
    [
      'write',
      L('캐시 쓰기', 'Cache write'),
      L('따로 보고된 캐시 쓰기. 미보고 시 —', 'Only separately reported writes are counted.'),
      '#af97ed',
    ],
    ['total', L('합계', 'Total'), L('캐시 포함 입력과 출력의 합', 'Input including cache, plus output')],
    [
      'cost',
      L('비용 ($)', 'Cost ($)'),
      L(
        '제공자 보고액을 우선해요. 직접 저장한 단가가 있는 모델만 추정해요.',
        'Provider amounts take priority. Only models with your saved rates get estimates.'
      ),
    ],
    [
      'coverage',
      L('가격 적용률', 'Coverage'),
      L('가격을 적용한 토큰 수 ÷ 집계한 토큰 수', 'Tokens with a price divided by tokens reported'),
    ],
    [
      'share',
      L('비중', 'Share'),
      L('선택 범위에서 차지하는 토큰 비율', 'Share of reported tokens in this selection'),
    ],
    [
      'hit',
      L('캐시 적중', 'Cache hit'),
      L(
        '캐시 읽기 ÷ 캐시 포함 입력. 캐시가 보고된 호출만 계산',
        'Cache reads divided by total input for calls with cache reports'
      ),
    ],
  ];
  const state = {
    scope: 'all',
    turn: null,
    period: 'all',
    group: 'service',
    sort: 'total',
    order: -1,
    expanded: true,
    unused: false,
    exact: false,
    rate: false,
    page: 0,
    except: new Set(),
  };
  let historyCache,
    roomCache,
    turnCache,
    checkedAt = Date.now();
  let compareUpdate;
  function updated() {
    historyCache = roomCache = turnCache = null;
    checkedAt = Date.now();
    updateBadges();
    document.dispatchEvent(new Event('plum-usage-updated'));
    if (el.open && !SourcePanel.visible) {
      if (CostView.visible) {
        // A ledger event precedes the final document and approval state.
        // Let the scheduler finish that transition before reading the turn.
        clearTimeout(compareUpdate);
        compareUpdate = setTimeout(() => {
          if (el.open && CostView.visible) CostView.refresh();
        }, 0);
      } else render();
    }
  }
  const ledger = Usage.journal(updated);
  // Imported transcripts carry no real calls. Do not treat restored stages or
  // their room labels as local execution history, even for a stale host event.
  const archived = (id) => db.items.some((t) => t.archive && t.id === id);
  function allRows() {
    if (!historyCache) {
      const excluded = new Set(db.items.filter((t) => t.archive).map((t) => t.id));
      historyCache = ledger
        .rows()
        .filter((x) => !excluded.has(x.room))
        .map((x) => Usage.priced({ ...x, team: teamKey(x.team) }, prices));
    }
    return historyCache;
  }
  function turnRows(flowId) {
    if (typeof flowId !== 'string' || !flowId.trim()) return [];
    if (turnCache?.id !== flowId)
      turnCache = { id: flowId, rows: allRows().filter((x) => x.turn === flowId) };
    return turnCache.rows;
  }
  function turnSummary(flowId) {
    const rows = turnRows(flowId);
    if (!rows.length) return null;
    const t = Usage.summary(rows);
    // Partial totals are explicitly marked by missing. Avoid implying incomplete
    // cache/effort reports represent the entire turn in the compact breakdown.
    const full = (k) => (t.known[k] === t.calls ? t[k] : null);
    return {
      calls: t.calls,
      total: t.total,
      raw: full('raw'),
      output: full('output'),
      cached: full('cached'),
      reason: full('reason'),
      missing: t.missing,
    };
  }
  function updateBadges() {
    const total = $('totalUsage'),
      room = $('roomUsage');
    if (!total || !room || !current()) return;
    if (!roomCache) {
      const rows = allRows();
      roomCache = new Map(Usage.groups(rows, 'room').map((g) => [g.name, g]));
      roomCache.set('*', Usage.summary(rows));
    }
    const a = roomCache.get('*'),
      r = current().archive ? null : roomCache.get(current().id);
    total.textContent = ledger.problem
      ? L('저장 확인', 'Check storage')
      : a.calls
        ? human(a.total) + (a.total != null && a.missing ? '*' : '')
        : '';
    total.hidden = !total.textContent;
    room.textContent = r?.calls
      ? L('이 방 ', 'Room ') +
        human(r.total) +
        L(' 토큰', r.total === 1 ? ' token' : ' tokens') +
        (r.total != null && r.missing ? '*' : '')
      : '';
    room.parentElement.hidden = !r?.calls;
    if (r?.calls)
      room.parentElement.title =
        L('현재 채팅방 · ' + r.calls + '회 호출, ', 'Current room · ' + callCount(r.calls) + ', ') +
        (r.total == null
          ? L('토큰 미보고', 'Tokens not reported')
          : tokens(r.total) + (r.missing ? ' · ' + missingCount(r.missing) : '')) +
        L(' · 사용량 상세 보기', ' · View usage details');
  }
  function openTurn(flowId) {
    if (typeof flowId === 'string' && flowId.trim()) show('turn', flowId);
  }
  function show(scope = 'default', turn = null) {
    SourcePanel.leave();
    CostView.leave();
    selectedRate = rateNotice = '';
    rateError = false;
    priceDrafts.clear();
    if (scope === 'default' || (scope === 'room' && current().archive)) scope = 'all';
    Object.assign(state, { scope, turn, period: 'all', page: 0, rate: false });
    state.group = turn ? 'model' : 'service';
    state.except.clear();
    checkedAt = Date.now();
    render();
    if (!el.open) el.showModal();
    el.querySelector('.u-body').scrollTop = 0;
  }
  function tabs(key, list, value, title) {
    return `<div class="u-tabs" role="group" aria-label="${title}">${list.map(([k, label]) => `<button type="button" data-${key}="${k}" aria-pressed="${value === k}">${label}</button>`).join('')}</div>`;
  }
  const flag = (key, text) =>
    `<label><input data-toggle="${key}" type="checkbox" ${state[key] ? 'checked' : ''}>${text}</label>`;
  const metric = (key, label, value, display, tip = '', more = '') =>
    `<div class="u-kpi u-${key}" title="${h(tip)}"><span>${label}</span><strong data-stat="${key}" data-value="${value ?? ''}">${h(display)}</strong>${more}</div>`;
  const iconButton = (key, symbol, label) =>
    `<button type="button" class="icon" data-${key} title="${label}" aria-label="${label}">${ic(symbol, 17)}</button>`;
  function plot(rows, now) {
    const { bins, size } = Usage.chart(rows, state.period, now),
      peak = Math.max(1, ...bins.map((x) => x.total));
    const span =
      size < Usage.hour
        ? L('15분', '15 min')
        : size < 24 * Usage.hour
          ? size / Usage.hour + L('시간', 'h')
          : size / (Usage.hour * 24) + L('일', 'd');
    return `<div class="u-plot"><span>${L('토큰 추이 · ' + span + ' 단위', 'Tokens · ' + span)}</span><div>${bins
      .map((b) => {
        const amount =
          b.missing && b.missing === b.calls
            ? L('토큰 미보고', 'Tokens not reported')
            : tokens(b.total) + (b.missing ? ' · ' + missingCount(b.missing) : '');
        const title =
          when(b.from) +
          ' – ' +
          when(b.to, b.to - b.from >= 86400000) +
          ' · ' +
          callCount(b.calls) +
          ' · ' +
          amount;
        return `<i title="${h(title)}" style="--height:${Math.max(2, (b.total / peak) * 100)}%" class="${b.total ? 'used' : ''}"></i>`;
      })
      .join('')}</div></div>`;
  }
  function totals(t, rows, now) {
    const number = (n) => human(n, state.exact),
      full = (n) => human(n, true);
    const actual = t.known.reported,
      hasEst = t.known.estimated > 0;
    const rate = t.total ? pct(t.coverage) : '—';
    const missing = Math.max(0, t.missing - t.active),
      partial = t.cost != null && t.known.cost < t.calls;
    const costTitle =
      hasEst && actual
        ? L('합산 비용 ($)', 'Combined ($)')
        : hasEst
          ? L('추정액 ($)', 'Estimated ($)')
          : L('보고 비용 ($)', 'Reported ($)');
    const priceNote = partial
      ? L('일부만 반영', 'Partial')
      : hasEst
        ? L('직접 입력한 단가', 'Your rates')
        : actual
          ? L('보고액', 'Reported')
          : L('미산정', 'Unpriced');
    const progress = [
      t.active && L('진행 중 ' + t.active + '건', t.active + ' active'),
      t.failed && L('중단·오류 ' + t.failed + '건', t.failed + ' stopped or failed'),
    ]
      .filter(Boolean)
      .join(' · ');
    const sub = (k) => (t.known[k] && t.known[k] < t.calls ? '<sup class="u-partial">*</sup>' : '');
    return `<div class="u-kpis">
   ${metric('total', L('합계 · 토큰', 'Total tokens'), t.total, number(t.calls ? t.total : 0), t.calls && t.total == null ? L('토큰 미보고', 'Tokens not reported') : tokens(t.total || 0), sub('total'))}
   ${metric('input', L('입력', 'Input'), t.input, number(t.input), L('캐시 제외 ', 'Excluding cache ') + full(t.input) + L(' · 캐시 포함 ', ' · Including cache ') + full(t.raw), sub('input'))}
   ${metric('output', L('출력', 'Output'), t.output, number(t.output), full(t.output) + L(' · 추론 포함', ' · Includes reasoning'), sub('output'))}
   ${metric('cached', L('캐시 읽기', 'Cache read'), t.cached, number(t.cached), full(t.cached), sub('cached'))}
   ${metric('hit', L('캐시 적중', 'Cache hit'), t.hit, pct(t.hit), L('캐시 읽기 ÷ 캐시 포함 입력', 'Cache reads divided by total input'), t.hit == null ? '' : sub('cached'))}
   ${metric('calls', L('호출', 'Calls'), t.calls, full(t.calls), L('이 앱에서 실행을 요청한 횟수', 'Calls requested by this app'))}
   ${metric('rooms', L('채팅방', 'Rooms'), t.rooms, full(t.rooms), L('선택 기간에 호출한 방 수', 'Rooms with calls in this period'))}
   ${metric('cost', costTitle, t.cost, money(t.cost, state.exact), money(t.cost, true) + L(' · 가격 적용률 ', ' · Coverage ') + rate, `<small>${priceNote}</small>`)}
   ${plot(rows, now)}
  </div>
  <dl class="u-breakdown ${hasEst ? '' : 'u-reports-only'}">${[
    [L('제공자 보고액', 'Provider reports'), money(t.reported, state.exact), callCount(actual)],
    ...(hasEst
      ? [
          [
            L('직접 입력한 단가로 추정', 'Your estimates'),
            money(t.estimated, state.exact),
            callCount(t.known.estimated),
          ],
        ]
      : []),
    [
      L('비용 미산정', 'Unpriced'),
      number(t.calls && t.total == null ? null : t.unpriced),
      L('토큰', t.unpriced === 1 ? 'token' : 'tokens'),
    ],
    [
      L('추론 토큰', 'Reasoning'),
      number(t.reason) + (sub('reason') ? '*' : ''),
      t.reason == null ? L('미보고', 'Unreported') : L('출력에 포함', 'In output'),
    ],
    [L('요청 수', 'Requests'), full(t.turns), progress],
    [
      L('토큰 보고 건수', 'Calls with tokens'),
      t.known.total + ' / ' + t.calls,
      missing ? missingCount(missing) : '',
    ],
  ]
    .map(([label, value, sub]) => `<div><dt>${label}</dt><dd>${h(value)} <small>${h(sub)}</small></dd></div>`)
    .join('')}</dl>`;
  }
  function avatar(kind, id) {
    if (kind === 'service') {
      const icon = { codex: 'product', claude: 'chat', antigravity: 'terminal' }[id] || 'usage';
      return `<span class="u-provider u-${h(id)}">${ic(icon, 15)}</span>`;
    }
    if (kind === 'model') {
      const key = Object.keys(Pipeline.models).find((k) => Pipeline.models[k] === id);
      return `<span class="model ${key || ''}">${ic(key || 'usage', 15)}</span>`;
    }
    if (kind === 'room') return ic('chat', 16);
    const t = Planner.teams.find((t) => t.id === id);
    return t ? stamp(t.id, 16) : id === 'quick' ? ic('auto') : logo;
  }
  function identity(kind, name) {
    return kind === 'service'
      ? serviceTitle(name)
      : kind === 'team'
        ? teamTitle(name)
        : kind === 'model'
          ? modelTitle(name)
          : roomLabel(name);
  }
  function valueCell(g, k, overall) {
    const share = overall.total && g.total != null ? g.total / overall.total : null;
    let v = k === 'share' ? share : g[k];
    const partial = g.known[k] > 0 && g.known[k] < g.calls;
    const perc = ['coverage', 'hit', 'share'].includes(k),
      cost = k === 'cost';
    const display =
      !g.calls && !perc && !cost ? '0' : perc ? pct(v) : cost ? money(v, state.exact) : human(v, state.exact);
    const raw = perc ? pct(v) : cost ? money(v, true) : human(v, true);
    const source = cost
      ? g.known.estimated
        ? g.known.reported
          ? L(' · 보고액과 추정액', ' · Reported and estimated')
          : L(' · 직접 입력한 단가로 추정', ' · Estimated using your rates')
        : L(' · 제공자 보고액', ' · Provider report')
      : '';
    const hint = !g.calls
      ? L('호출 없음', 'No calls')
      : v == null
        ? cost
          ? L('미산정', 'Unpriced')
          : L('미보고 또는 해당 없음', 'Not reported or not applicable')
        : raw +
          source +
          (partial ? ' · ' + L(g.known[k] + '건만 반영', 'Includes ' + callCount(g.known[k]) + ' only') : '');
    const bar =
      k === 'share' && share != null
        ? `<i style="--portion:${Math.max(0, Math.min(100, share * 100))}%"></i>`
        : '';
    return `<td class="u-col-${k}" title="${h(hint)}"><span>${h(display)}${partial ? '<sup>＊</sup>' : ''}${bar}</span></td>`;
  }
  const cells = (g, all) => columns.map((c) => valueCell(g, c[0], all)).join('');
  function sortGroups(items) {
    const k = state.sort === 'share' ? 'total' : state.sort;
    return items.sort((a, b) => {
      const x = a[k],
        y = b[k];
      if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
      return state.order * (typeof x === 'string' ? x.localeCompare(y, LOCALE) : x - y);
    });
  }
  function breakdown(rows, t) {
    const kind = state.group,
      sub = kind === 'model' ? 'team' : 'model';
    const pool =
      kind === 'service'
        ? Object.keys(services)
        : kind === 'team'
          ? teams()
          : kind === 'model'
            ? Object.keys(names)
            : db.items.filter((r) => r.turns.length && !r.sample && !r.archive).map((r) => r.id);
    const allowUnused = state.unused && !(state.scope === 'turn' && kind === 'room');
    const groups = sortGroups(Usage.groups(rows, kind, allowUnused ? pool : []));
    const labels = {
      service: L('서비스', 'Service'),
      team: L('담당 팀', 'Team'),
      room: L('채팅방', 'Room'),
      model: L('모델', 'Model'),
    };
    const th = ([k, l, tip, color]) =>
      `<th scope="col" aria-sort="${state.sort === k ? (state.order === 1 ? 'ascending' : 'descending') : 'none'}"><button data-sort="${k}" title="${h(tip)}">${color ? `<i style="background:${color}"></i>` : ''}${l}${state.sort === k ? (state.order === 1 ? ' ↑' : ' ↓') : ''}</button></th>`;
    const row = (g, index, child) => {
      const key = child ? sub : kind,
        open = !child && g.calls && state.expanded !== state.except.has(g.name);
      const label = identity(key, g.name),
        name = h(label);
      const info = key === 'model' && label !== g.name ? name + ' · ' + h(g.name) : name;
      const content = `${child ? '<span class="u-bend">↳</span>' : ic(open ? 'down' : 'right', 13)}${avatar(key, g.name)}<b>${name}</b><small>${g.calls ? callCount(g.calls) : L('미사용', 'Unused')}</small>`;
      return (
        `<tr class="${child ? 'u-child' : !g.calls ? 'u-unused' : ''}"><th scope="row">${child || !g.calls ? `<div title="${info}">${content}</div>` : `<button data-unfold="${h(encodeURIComponent(g.name))}" aria-expanded="${!!open}" title="${info}${L(' 세부 내역', ' details')}">${content}</button>`}</th>${cells(g, t)}</tr>` +
        (open
          ? sortGroups(Usage.groups(g.items, sub))
              .map((x, i) => row(x, i, true))
              .join('')
          : '')
      );
    };
    return `<div class="u-sheet" tabindex="0" role="region" aria-label="${L(labels[kind] + '별 사용량 표', 'Usage by ' + labels[kind].toLowerCase())}"><table class="u-table"><thead><tr><th scope="col">${labels[kind]}</th>${columns.map(th).join('')}</tr></thead>
   <tbody>${groups.map((x, i) => row(x, i, false)).join('')}</tbody>
   <tfoot><tr><th scope="row">${L('합계', 'Total')} · ${periods[state.period]}</th>${cells(t, t)}</tr></tfoot></table></div>`;
  }
  function calls(rows) {
    const list = rows.slice().sort((a, b) => b.at - a.at);
    const pages = Math.max(1, Math.ceil(rows.length / 30));
    state.page = Math.min(state.page, pages - 1);
    const stateNames = {
      running: L('진행 중', 'Running'),
      done: L('완료', 'Done'),
      error: L('오류', 'Error'),
      interrupted: L('중단', 'Interrupted'),
      canceled: L('취소', 'Canceled'),
    };
    const effort = { low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') };
    const headers = L(
      [
        '호출 시각',
        '채팅방',
        '담당 팀',
        '서비스',
        '모델 · 추론',
        '입력',
        '출력',
        '추론 토큰',
        '캐시 읽기',
        '캐시 쓰기',
        '합계',
        '비용 ($)',
        '상태',
      ],
      [
        'Started',
        'Room',
        'Team',
        'Provider',
        'Model · Effort',
        'Input',
        'Output',
        'Reasoning',
        'Cache read',
        'Cache write',
        'Total',
        'Cost ($)',
        'Status',
      ]
    );
    return `<div class="u-sheet" tabindex="0" role="region" aria-label="${L('개별 호출 내역', 'Call history')}"><table class="u-table u-events"><thead><tr>${headers.map((s) => `<th scope="col">${s}</th>`).join('')}</tr></thead><tbody>
  ${list
    .slice(state.page * 30, state.page * 30 + 30)
    .map((x) => {
      const title = roomLabel(x.room);
      const modelNote =
        x.modelSource === 'conflict'
          ? L('모델 불일치 · 요청 ID', 'Model mismatch · Requested ID')
          : x.modelSource === 'reported'
            ? L('보고 ID', 'Reported ID')
            : x.modelSource === 'requested'
              ? L('요청 ID', 'Requested ID')
              : L('기록 ID', 'Recorded ID');
      const viaDefault = x.requestedModel === 'gpt-codex-default';
      const request = viaDefault
        ? L(' · CLI 기본 설정', ' · CLI default')
        : L(' · 요청 ID ', ' · Requested ID ') + x.requestedModel;
      const modelInfo =
        x.model === 'gpt-codex-default'
          ? L('실제 모델 ID 미확인', 'Model ID unavailable')
          : modelNote + ' · ' + x.model + (x.requestedModel && x.requestedModel !== x.model ? request : '');
      const price =
        x.reported != null
          ? L('제공자 보고액', 'Provider report')
          : x.estimated != null
            ? L('직접 입력한 단가로 추정', 'Your estimate')
            : L('미산정', 'Unpriced');
      return `<tr><th scope="row" title="${h(new Date(x.started).toLocaleString(LOCALE))}">${when(x.started, true, true)}</th>
    <td title="${h(title)}">${h(title)}</td><td>${h(teamTitle(x.team))}</td><td>${h(serviceTitle(x.service ?? Usage.serviceOf(x.model)))}</td>
    <td class="u-call-model" title="${h(modelInfo)}">${h(modelTitle(x.model))} <small>${effort[x.effort] || ''}</small> <small class="u-model-id">${h(modelInfo)}</small></td>
    ${['input', 'output', 'reason', 'cached', 'write', 'total'].map((k) => `<td>${human(x[k], true)}</td>`).join('')}<td class="u-call-cost" title="${h(price)}">${h(money(x.cost, true))}${x.cost == null ? '' : '<small>' + h(price) + '</small>'}</td>
    <td>${x.status === 'done' && x.total == null ? L('미보고', 'Unreported') : stateNames[x.status] || '—'}</td></tr>`;
    })
    .join(
      ''
    )}</tbody></table></div>${pages > 1 ? `<div class="u-pages"><button data-page="-1" ${state.page <= 0 ? 'disabled' : ''}>${L('이전', 'Previous')}</button>${state.page + 1} / ${pages}<button data-page="1" ${state.page >= pages - 1 ? 'disabled' : ''}>${L('다음', 'Next')}</button></div>` : ''}`;
  }
  function rateInfo(rows) {
    // Stable IDs matter here. A provider can report a versioned model that
    // differs from a route's display name or from the CLI default alias.
    const ids = [
      ...new Set(
        [
          ...Object.values(Pipeline.models),
          ...Object.keys(prices),
          ...allRows().map((row) => row.model),
        ].filter(Usage.canPriceModel)
      ),
    ];
    if (!ids.includes(selectedRate)) {
      selectedRate =
        rows.find((x) => x.reported == null && x.modelSource !== 'conflict' && ids.includes(x.model))
          ?.model || ids[0];
    }
    const saved = Object.hasOwn(prices, selectedRate);
    const values =
      priceDrafts.get(selectedRate) ||
      (saved
        ? prices[selectedRate].map((n) =>
            n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 8 })
          )
        : ['', '', '']);
    const options = ids
      .map((id) =>
        opt(
          id,
          (Object.hasOwn(prices, id) ? '✓ ' : '') +
            serviceTitle(Usage.serviceOf(id)) +
            ' · ' +
            modelTitle(id),
          selectedRate
        )
      )
      .join('');
    const fields = L(['입력', '캐시 읽기', '출력'], ['Input', 'Cache read', 'Output'])
      .map(
        (label, i) =>
          '<label>' +
          label +
          '<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-rate-field="' +
          i +
          '" required aria-describedby="rateMessage" value="' +
          h(values[i]) +
          '"></label>'
      )
      .join('');
    const note = priceCorrupt
      ? priceWarning()
      : rateNotice ||
        (priceDrafts.has(selectedRate)
          ? L('아직 저장하지 않은 변경 사항이 있어요.', 'Unsaved changes.')
          : saved
            ? L('저장한 단가를 적용하고 있어요.', 'Using your saved rates.')
            : L('저장된 단가가 없어요.', 'No rates saved for this model.'));
    return `<div class="u-info">
   <form class="u-rate-form" data-rate-form novalidate>
    <div class="u-rate-heading"><strong>${L('내 단가 설정', 'Your rates')}</strong><small>${L('USD / 100만 토큰', 'USD / 1M tokens')}</small></div>
    <label>${L('모델', 'Model')}<select data-rate-model aria-describedby="rateId">${options}</select></label>
    <code id="rateId">${h(selectedRate)}</code>
    <div class="u-rate-fields">${fields}</div>
    <div class="u-rate-buttons">
     <button type="button" data-clear-rate class="quiet" ${saved || priceCorrupt ? '' : 'disabled'}>${priceCorrupt ? L('손상된 단가 지우기', 'Clear invalid rates') : L('이 단가 지우기', 'Clear rates')}</button>
     <button type="submit" data-save-rate class="pl-btn pl-action" ${priceCorrupt ? 'disabled' : ''}>${L('단가 저장', 'Save rates')}</button>
    </div>
    <p id="rateMessage" role="status" ${rateError || priceCorrupt ? 'class="rate-error"' : ''}>${h(note)}</p>
   </form>
   <div class="u-rate-rules"><strong>${L('계산 기준', 'How totals work')}</strong>
   <p>${L(
     '제공자가 알린 비용을 우선해요. 직접 저장한 단가는 이 기기의 과거와 새 호출에 모두 적용돼요. 단가를 지우면 해당 모델의 추정액만 사라져요.',
     'Provider costs take priority. Saving rates updates past and future estimates on this device. Clearing them removes only that model’s estimates.'
   )}</p>
   <p>${L(
     '보고된 모델 ID를 쓰고 없으면 요청 ID를 써요. Codex 기본 모델은 실제 ID가 필요해요. ID가 충돌하거나 입력·캐시 읽기·출력 수가 빠지면 계산하지 않아요.',
     'Rates match the reported ID or, if absent, the requested ID. Codex default requires a reported ID. Conflicting IDs or missing input, cache read or output counts leave calls unpriced.'
   )}</p>
   <p>${L(
     '캐시 읽기에는 읽기 단가를, 나머지 입력과 캐시 쓰기에는 입력 단가를 적용해요. 출력에는 추론 토큰이 포함돼요. 합계는 전체 입력과 출력을 한 번씩 더한 값이에요.',
     'Cache reads use the read rate. Other input, including cache writes, uses the input rate. Output includes reasoning. Total tokens count all input and output once.'
   )}</p>
   <p>${L(
     '가격 적용률은 집계한 토큰 중 비용이 있는 비율이에요. 기간은 호출 종료 시각 기준이며 진행 중이면 시작 시각을 써요.',
     'Coverage is the share of reported tokens with a cost. Periods use completion times, or start times for calls still running.'
   )}</p>
   </div></div>`;
  }
  function showRateMessage(text, error = false) {
    rateNotice = text;
    rateError = error;
    const node = el.querySelector('#rateMessage');
    node.textContent = text;
    node.classList.toggle('rate-error', error);
  }
  function editPrices(clear) {
    const inputs = [...el.querySelectorAll('[data-rate-field]')];
    const values = clear ? null : inputs.map((n) => Usage.parsePrice(n.value));
    inputs.forEach((n) => n.removeAttribute('aria-invalid'));
    const invalid = values?.indexOf(null) ?? -1;
    if (invalid !== -1) {
      inputs[invalid].setAttribute('aria-invalid', 'true');
      showRateMessage(
        L(
          '세 단가를 모두 0 이상 숫자로 입력하세요. 소수점 아래 8자리까지 가능해요.',
          'Enter all three rates as non-negative numbers with up to eight decimal places.'
        ),
        true
      );
      inputs[invalid].focus();
      return;
    }
    try {
      if (clear && priceCorrupt) {
        localStorage.removeItem(Usage.rateKey);
        prices = {};
      } else prices = Usage.writePrices(localStorage, selectedRate, values);
    } catch {
      showRateMessage(
        L(
          '단가 변경을 저장하지 못했어요. 기존 계산을 유지해요.',
          'Could not save rates. Previous calculations are unchanged.'
        ),
        true
      );
      return;
    }
    priceDrafts.delete(selectedRate);
    priceLoadFailed = priceCorrupt = rateError = false;
    rateNotice = clear
      ? L('단가와 해당 추정액을 지웠어요.', 'Rates and their estimates cleared.')
      : L('저장했어요. 이전 호출에도 적용했어요.', 'Rates saved and applied to past calls.');
    historyCache = roomCache = turnCache = null;
    render();
    if (clear) el.querySelector('[data-rate-model]').focus({ preventScroll: true });
  }
  el.addEventListener('submit', (e) => {
    if (e.target.matches('[data-rate-form]')) {
      e.preventDefault();
      editPrices(false);
    }
  });
  el.addEventListener('input', (e) => {
    if (!e.target.matches('[data-rate-field]')) return;
    e.target.removeAttribute('aria-invalid');
    priceDrafts.set(
      selectedRate,
      [...el.querySelectorAll('[data-rate-field]')].map((n) => n.value)
    );
    if (!priceCorrupt) showRateMessage(L('아직 저장하지 않은 변경 사항이 있어요.', 'Unsaved changes.'));
  });
  function render(keep = true) {
    const before = el.querySelector('.u-body'),
      y = before?.scrollTop || 0;
    const prev = el.querySelector('.u-sheet'),
      x = prev?.scrollLeft || 0,
      scroll = prev?.scrollTop || 0;
    const active = document.activeElement;
    const caret = active?.matches('[data-rate-field]') ? [active.selectionStart, active.selectionEnd] : null;
    const focus =
      active && el.contains(active) ? [...active.attributes].find((a) => a.name.startsWith('data-')) : null;
    const now = Date.now(),
      room = state.scope === 'room' ? current().id : null;
    const onTurn = state.scope === 'turn',
      source = onTurn ? turnRows(state.turn) : allRows();
    const rows = Usage.filter(source, room, state.period, now),
      t = Usage.summary(rows);
    const scopes = [['all', L('전체 채팅방', 'All rooms')]];
    if (!current().archive) scopes.push(['room', L('현재 방', 'This room')]);
    if (state.turn) scopes.push(['turn', L('이 요청', 'This request')]);
    const label = onTurn
      ? (source.length ? roomLabel(source[0].room) + ' · ' : '') + L('이 요청', 'This request')
      : room
        ? roomLabel(room)
        : '';
    const events = state.group === 'events',
      loading = !ledger.ready;
    const recency = ledger.problem
      ? L('기기에 저장하지 못함', 'Save failed')
      : loading
        ? L('기록 불러오는 중', 'Loading history')
        : t.active
          ? L('호출 중 ' + t.active + '건', t.active + ' active')
          : L('갱신 ', 'Updated ') + when(checkedAt, false, true);
    const groupOptions = [
      ['service', L('서비스별', 'Services')],
      ['team', L('팀별', 'Teams')],
      ['model', L('모델별', 'Models')],
      ['room', L('채팅방별', 'Rooms')],
      ['events', L('호출 기록', 'Calls')],
    ];
    const missing = t.missing
      ? L(
          '토큰 미보고 ' + t.missing + '건은 토큰 합계에서 제외했어요.',
          callCount(t.missing) +
            (t.missing === 1 ? ' is' : ' are') +
            ' missing token counts and excluded from token totals.'
        )
      : '';
    const note = t.active
      ? L('진행 중인 호출은 종료 후 반영돼요.', 'Running calls update when complete.')
      : missing || L('이 기기의 기록 기준', 'Based on this device’s records');
    el.innerHTML = `<header class="u-head src-office"><h2 id="usageTitle">${L('사용량', 'Usage')}</h2>${SourcePanel.tabs(false)}
   ${tabs('scope', scopes, state.scope, L('채팅방 범위', 'Room scope'))}
   <span class="u-sync"><i class="dot ${ledger.problem ? 'error' : t.active ? 'running' : 'good'}"></i>${recency}</span>
   <div class="u-range">${tabs(
     'period',
     ['all', '5', '24', '168'].map((k) => [k, periods[k]]),
     state.period,
     L('조회 기간', 'Time range')
   )}
    ${iconButton('usage-refresh', 'refresh', L('기록 새로고침', 'Refresh history'))}${iconButton('usage-close', 'close', L('사용량 닫기', 'Close usage'))}</div></header>
   <div class="u-body">
   ${ledger.problem ? '<p class="u-warning">' + L('기기 저장소를 확인할 수 없어 기록이 일부 빠질 수 있어요.', 'Device storage is unavailable. Some records may be missing.') + '</p>' : ''}
   ${priceLoadFailed ? '<p class="u-warning">' + priceWarning() + '</p>' : ''}
   ${label ? `<div class="u-room">${ic('chat', 15)}${h(label)}</div>` : ''}
   ${totals(t, rows, now)}
   <div class="u-caption"><span>${
     Object.keys(prices).length
       ? L(
           '이 앱에서 보낸 요청만 집계해요. 직접 입력한 단가로 계산한 금액은 실제 청구액과 다를 수 있어요.',
           'Only Plum Office calls appear here. Estimates use your rates and may differ from your bill.'
         )
       : L(
           '이 앱에서 보낸 요청만 집계해요. 제공자가 비용을 알리지 않은 호출은 단가를 입력하기 전까지 미산정으로 남아요.',
           'Only Plum Office calls appear here. Calls without a provider cost stay unpriced unless you enter rates.'
         )
   }</span>
    <button data-price aria-expanded="${state.rate}">${L('단가와 계산 기준', 'Rates and calculations')} ${ic(state.rate ? 'up' : 'down', 13)}</button></div>
   ${state.rate ? rateInfo(rows) : ''}
   <div class="u-tools">${tabs('group', groupOptions, state.group, L('표 구성', 'Group usage by'))}
   ${events ? '' : `<div class="u-options">${flag('expanded', state.group === 'model' ? L('팀별 세부 행', 'Team details') : L('모델별 세부 행', 'Model details'))}${onTurn && state.group === 'room' ? '' : flag('unused', L('미사용 표시', 'Show unused'))}${flag('exact', L('전체 숫자', 'Exact counts'))}</div>`}</div>
   ${
     !rows.length
       ? `<div class="u-empty">${ic('usage', 22)}<div><strong>${loading ? L('기록을 불러오고 있어요.', 'Loading history…') : L('이 범위에 기록된 호출이 없어요.', 'No calls in this selection.')}</strong>
    <p>${
      state.scope === 'room' || state.period !== 'all'
        ? L('전체 채팅방이나 더 긴 기간을 선택해 보세요.', 'Try all rooms or a longer period.')
        : L(
            '이 앱에서 Codex, Claude Code, Antigravity로 실행한 요청이 여기에 기록돼요.',
            'Calls to Codex, Claude Code and Antigravity from this app will appear here.'
          )
    }</p></div></div>`
       : ''
   }
   ${events ? calls(rows) : breakdown(rows, t)}
   <div class="u-foot"><span>${L('— 미보고 또는 해당 없음　 * 일부 호출만 반영', '— Not reported or not applicable　 * Partial data')}</span><span>${note}</span></div>
   </div>`;
    if (keep) {
      el.querySelector('.u-body').scrollTop = y;
      el.querySelector('.u-sheet').scrollLeft = x;
      el.querySelector('.u-sheet').scrollTop = scroll;
      if (focus) {
        const next = [...el.querySelectorAll('[' + focus.name + ']')].find(
          (b) => b.getAttribute(focus.name) === focus.value
        );
        next?.focus({ preventScroll: true });
        if (caret) next?.setSelectionRange(...caret);
      }
    }
  }
  el.addEventListener('click', (e) => {
    if (e.target === el) {
      const b = el.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) el.close();
      return;
    }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if ('clearRate' in d) {
      editPrices(true);
      return;
    }
    if ('saveRate' in d) return;
    if ('usageClose' in d) {
      el.close();
      return;
    }
    if (d.src === 'external') {
      CostView.leave();
      SourcePanel.open();
      return;
    }
    if (d.src === 'compare') {
      SourcePanel.leave();
      if (!CostView.visible)
        CostView.open({ allRows, roomLabel, teamTitle, modelTitle, ledger, turn: state.turn });
      return;
    }
    if (d.src === 'app') {
      if (SourcePanel.visible || CostView.visible) show('all');
      return;
    }
    if (CostView.visible) return;
    if (SourcePanel.visible) {
      SourcePanel.action(d);
      return;
    }
    if ('usageRefresh' in d) {
      ledger.refresh();
      return;
    }
    if ('scope' in d || 'period' in d || 'group' in d) {
      for (const k of ['scope', 'period', 'group']) if (d[k]) state[k] = d[k];
      state.except.clear();
      state.page = 0;
    } else if ('unfold' in d) {
      const name = decodeURIComponent(d.unfold);
      if (state.except.has(name)) state.except.delete(name);
      else state.except.add(name);
    } else if ('sort' in d) {
      state.order = state.sort === d.sort ? -state.order : -1;
      state.sort = d.sort;
    } else if ('price' in d) state.rate = !state.rate;
    else if (d.page) state.page += Number(d.page);
    if (!('unfold' in d || 'price' in d)) {
      el.querySelector('.u-sheet').scrollTop = 0;
      if ('group' in d) el.querySelector('.u-sheet').scrollLeft = 0;
    }
    render();
  });
  el.addEventListener('change', (e) => {
    if (CostView.visible) return;
    if (SourcePanel.visible) {
      SourcePanel.action(e.target.dataset);
      return;
    }
    if (e.target.matches('[data-rate-model]')) {
      selectedRate = e.target.value;
      rateNotice = '';
      rateError = false;
      render();
      return;
    }
    const k = e.target.dataset.toggle;
    if (!k) return;
    state[k] = e.target.checked;
    if (k === 'expanded') state.except.clear();
    render();
  });
  const timer = () => {
    if (el.open && !SourcePanel.visible && !CostView.visible && state.period !== 'all' && !document.hidden)
      render();
  };
  setInterval(timer, 60000);
  return {
    show,
    openTurn,
    turnSummary,
    updateBadges,
    record(event) {
      if (!archived(event.room)) ledger.record({ ...event, team: teamKey(event.team) });
    },
    moveTurn(id, room) {
      if (!archived(room)) ledger.moveTurn(id, room);
    },
  };
})();
