'use strict';
// The comparison always uses whole requests, including retries. Other tabs may
// filter individual events by time or room, which could cut a request in half.
const CostView = (() => {
  const meter = $('meter'),
    core = CostCore,
    nf = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 8 });
  let context = null,
    selection = [],
    currentRuns = [],
    note = '',
    bad = false;
  const drafts = new Map();
  const fieldNames = {
    calls: L('호출', 'Calls'),
    total: L('전체 토큰', 'Total tokens'),
    raw: L('입력 전체', 'All input'),
    cached: L('입력 중 캐시 읽기', 'Of which cached'),
    output: L('출력 전체', 'All output'),
    reason: L('출력 중 추론', 'Of which reasoning'),
    credits: L('표준 크레딧 환산', 'Standard credit equivalent'),
    api: L('API 단가 환산', 'API equivalent'),
    reported: L('제공자 보고액', 'Provider report'),
    estimated: L('내 단가 추정액', 'Your rate estimate'),
    paid: L('명세서 기록', 'Statement entry'),
  };
  const effort = { low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') };
  const typeName = (m) =>
    ({
      ceo: L('CEO 배정', 'CEO plan'),
      workflow: L('저장한 배정', 'Saved workflow'),
      compare: L('답변 비교', 'Draft comparison'),
      instant: L('빠른 질문', 'Quick answer'),
      quick: L('빠른 질문', 'Quick answer'),
    })[m] || (Object.hasOwn(modes, m) ? modes[m] : L('기타', 'Other'));
  const usd = (k) => ['api', 'estimated', 'reported'].includes(k);
  function fmt(n, unit = '') {
    if (n == null) return '—';
    const prefix = unit === 'USD' ? '$' : unit === 'KRW' ? '₩' : '';
    return (
      prefix +
      (n > 0 && n < 1e-8 ? '＜0.00000001' : nf.format(n)) +
      (unit === 'credits' ? L(' 크레딧', ' cr') : '')
    );
  }
  function time(t) {
    return new Date(t).toLocaleString(LOCALE, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  }
  function choices() {
    const groups = new Map(),
      turns = new Map();
    for (const room of db.items) {
      if (room.archive) continue;
      for (const [i, t] of room.turns.entries()) if (t.flowId) turns.set(t.flowId, { t, n: i + 1 });
    }
    for (const row of context.allRows()) {
      if (typeof row.turn !== 'string' || !row.turn) continue;
      if (!groups.has(row.turn))
        groups.set(row.turn, { id: row.turn, rows: [], at: 0, ...turns.get(row.turn) });
      const g = groups.get(row.turn);
      g.rows.push(row);
      g.at = Math.max(g.at, row.at);
    }
    return [...groups.values()].sort((a, b) => b.at - a.at);
  }
  function graph(g) {
    if (g && g.shape === undefined) {
      const clean = WorkflowCore.fromTurn(g.t);
      g.shape = clean ? JSON.stringify(clean) : null;
    }
    return g?.shape;
  }
  function build(g) {
    if (!g) return null;
    g.rows.sort((a, b) => a.started - b.started);
    const summary = core.summarize(g.rows);
    const r = g.t;
    const complete =
      summary.full &&
      (!r ||
        (!r.awaiting &&
          !r.issue &&
          !r.manual &&
          !r.external &&
          g.rows.length >= r.steps?.length &&
          r.answers?.length === r.steps?.length &&
          !!r.answers?.length &&
          r.answers.every((a) => a?.status === 'done')));
    if (r?.steps?.length > g.rows.length && !r.awaiting && r.answers?.every((a) => a?.status === 'done')) {
      for (const k of [
        'raw',
        'cached',
        'output',
        'total',
        'reason',
        'credits',
        'api',
        'reported',
        'estimated',
      ])
        summary[k] = null;
    }
    let receipt;
    try {
      receipt = core.receipt(localStorage, g.rows);
    } catch {
      receipt = { invalid: true };
    }
    return { ...g, summary, complete, receipt };
  }
  function choose(groups) {
    let a = groups.find((g) => g.id === selection[0]),
      b = groups.find((g) => g.id === selection[1]);
    if (!a && !b) {
      const focus = groups.find((g) => g.id === context.turn) || groups[0];
      if (focus) {
        const alternate = focus.t?.mode === 'workflow' ? 'ceo' : 'workflow';
        const other =
          groups.find(
            (g) => g !== focus && g.t?.mode === alternate && graph(focus) && graph(focus) === graph(g)
          ) || groups.find((g) => g !== focus);
        [a, b] =
          !other || focus.t?.mode === 'ceo' || (focus.t?.mode !== 'workflow' && focus.at < other.at)
            ? [focus, other]
            : [other, focus];
      }
    } else if (!b) b = groups.find((g) => g !== a);
    else if (!a) a = groups.find((g) => g !== b);
    selection = [a?.id, b?.id];
    currentRuns = [build(a), build(b)];
    return currentRuns;
  }
  function selector(g, i, groups) {
    const label = i ? L('비교할 실행', 'Compare with') : L('기준 실행', 'Baseline');
    const desc = (x) =>
      typeName(x.t?.steps?.[0]?.quick ? 'quick' : x.t?.mode) +
      '  ·  ' +
      context.roomLabel(x.rows[0].room) +
      (x.n ? '  #' + x.n : '') +
      '  ·  ' +
      time(x.at);
    return `<label class="cost-picker"><span>${i ? 'B' : 'A'}</span><span class="cost-picker-body"><b>${label}</b>
   <select data-pair="${i}" ${g ? '' : 'disabled'} aria-label="${label}">${g ? groups.map((x) => opt(x.id, desc(x), g.id)).join('') : opt('', L('다음 실행 후 비교 가능', 'Run another request to compare'), '')}</select></span></label>`;
  }
  function reasons(a, b) {
    if (!a || !b)
      return L(
        '실행 기록이 두 건 이상이면 차이를 볼 수 있어요.',
        'Run a second request to see the difference.'
      );
    if (!a.complete || !b.complete)
      return L(
        '진행 중이거나 실패한 단계가 있어요. 두 실행이 완료돼야 차이를 계산해요.',
        'One run has pending or failed steps. Differences require two completed runs.'
      );
    if ([a, b].some((g) => g.receipt?.stale))
      return L(
        '호출 목록이 바뀐 실행의 명세서 금액은 제외했어요. 다시 입력해 주세요.',
        'The calls changed. Re-enter the affected statement amount.'
      );
    if (!a.t || !b.t)
      return L(
        '원래 대화가 없어 입력과 배정이 같은지 확인할 수 없어요.',
        'Original conversation unavailable. Inputs and workflows could not be matched.'
      );
    const matched = graph(a) && graph(a) === graph(b);
    const input =
      typeof a.t.ask === 'string' && a.t.ask === b.t.ask && (a.t.source ?? '') === (b.t.source ?? '');
    if (matched && input)
      return L(
        '요청·자료와 저장 가능한 단계가 같아요. 실제 전달 지시와 응답, 캐시 사용은 달라질 수 있어요.',
        'Request, reference and reusable steps match. Instructions, answers and cache use may differ.'
      );
    return matched
      ? L('팀과 모델 구성이 같아도 입력 내용이 달라요.', 'The steps match but the inputs differ.')
      : L(
          '두 실행의 작업 구성이 다르거나 확인되지 않았어요.',
          'The workflows differ or could not be matched.'
        );
  }
  const statement = (g) => (g?.complete && g.receipt?.amount != null ? g.receipt : null);
  function values(k, g) {
    if (k === 'paid') return statement(g)?.amount ?? null;
    return g?.summary[k] ?? null;
  }
  function change(a, b, unit, valid) {
    if (!valid || a == null || b == null) return '—';
    const { delta, percent } = core.difference(a, b);
    const sign = delta < 0 ? '−' : delta > 0 ? '+' : '';
    const fraction =
      percent == null
        ? ''
        : Math.abs(percent) > 0 && Math.abs(percent) < 0.05
          ? '＜0.1%'
          : Math.abs(percent).toFixed(1) + '%';
    return `<span class="${delta < 0 ? 'cost-less' : delta > 0 ? 'cost-more' : ''}">${sign}${fmt(Math.abs(delta), unit)}${fraction ? ' <small>(' + sign + fraction + ')</small>' : ''}</span>`;
  }
  function item(k, a, b) {
    const valA = values(k, a),
      valB = values(k, b),
      paid = k === 'paid';
    const unit = (g) => (paid ? statement(g)?.unit : usd(k) ? 'USD' : '');
    const allow = a?.complete && b?.complete && unit(a) === unit(b) && !context.ledger.problem;
    const cell = (n, g) => `<td data-amount="${n ?? ''}">${fmt(n, unit(g))}</td>`;
    return `<tr data-metric="${k}" class="${['total', 'credits', 'reported', 'paid'].includes(k) ? 'cost-main' : ''}"><th scope="row">${fieldNames[k]}</th>${cell(valA, a)}${cell(valB, b)}<td>${change(valA, valB, unit(a), allow)}</td></tr>`;
  }
  function callBars(g, label, peak) {
    const metric = g?.summary;
    if (!metric) return '';
    const counts =
      metric.total == null || metric.raw == null || metric.cached == null || metric.output == null
        ? null
        : [metric.raw - metric.cached, metric.cached, metric.output];
    return `<div class="cost-bar"><b>${label}</b><div aria-hidden="true">${counts ? counts.map((n, i) => `<i class="cost-part-${i}" style="width:${(n * 100) / peak}%"></i>`).join('') : ''}</div><span>${fmt(metric.total)}</span></div>`;
  }
  function callDetails(r, index, expanded) {
    const ref = core.reference(r);
    const detailFields = [
      ['raw', fieldNames.raw, r.raw],
      ['cached', fieldNames.cached, r.cached],
      ['write', L('입력 중 캐시 쓰기', 'Of which cache writes'), r.write],
      ['output', fieldNames.output, r.output],
      ['reason', fieldNames.reason, r.reason],
      ['api', fieldNames.api, ref.api],
      ['credits', fieldNames.credits, ref.credits],
      ['reported', fieldNames.reported, r.reported],
      ['estimated', fieldNames.estimated, r.estimated],
    ];
    const priceBasis =
      r.modelSource === 'reported'
        ? L('보고 모델', 'Reported model')
        : r.modelSource === 'requested'
          ? L('요청 모델', 'Requested model')
          : L('모델 미확인', 'Model unconfirmed');
    const tokens =
      r.status === 'done'
        ? fmt(r.total)
        : r.status === 'running'
          ? L('진행 중', 'Running')
          : L('중단', 'Stopped');
    return `<li><details class="cost-call" ${expanded.has(r.id) ? 'open' : ''}>
       <summary data-call-breakdown="${h(r.id)}"><span>${ic('right', 12)}${h(context.teamTitle(r.team))}</span><span>${h(context.modelTitle(r.model))} · ${h(effort[r.effort] || r.effort)}</span><b>${tokens}</b></summary>
       <div class="cost-cells"><div>${L(index + 1 + '번째 호출', 'Call ' + (index + 1))} · ${priceBasis} · ${h(r.model)}</div>
       <dl>${detailFields.map(([k, label, value]) => `<div><dt>${label}</dt><dd data-call-metric="${k}">${fmt(value, usd(k) ? 'USD' : '')}</dd></div>`).join('')}</dl></div>
      </details></li>`;
  }
  function trace(g, i, expanded) {
    if (!g) return '';
    const report = g.summary;
    const tokenCoverage = report.tokensKnown + '/' + report.calls;
    const reportCoverage = report.reports + '/' + report.calls;
    return `<section class="cost-run"><h4>${i ? 'B' : 'A'} · ${typeName(g.t?.steps?.[0]?.quick ? 'quick' : g.t?.mode)} <small>${g.complete ? L('완료', 'Complete') : L('미완료', 'Incomplete')}</small></h4>
   <ol>${g.rows.map((r, j) => callDetails(r, j, expanded)).join('')}</ol>
   <p>${L('토큰 보고 ' + tokenCoverage + ' · 금액 보고 ' + reportCoverage, 'Tokens reported ' + tokenCoverage + ' · Costs reported ' + reportCoverage)}</p></section>`;
  }
  function form(g, i) {
    if (!g) return '';
    const old = g.receipt;
    const data = drafts.get(g.id) || {
      value:
        old?.amount != null
          ? old.amount.toLocaleString('en-US', { maximumFractionDigits: 8, useGrouping: false })
          : '',
      unit: old?.unit || 'USD',
    };
    const label = i ? 'B' : 'A';
    return `<form data-receipt="${i}"><b>${label}</b>
    <select aria-label="${label + ' ' + L('단위', 'unit')}" data-bill-unit="${i}" ${g.complete ? '' : 'disabled'}>${['USD', 'KRW', 'credits'].map((unit) => opt(unit, unit === 'credits' ? L('크레딧', 'Credits') : unit, data.unit)).join('')}</select>
    <input aria-label="${label + ' ' + L('명세서 금액', 'statement amount')}" data-bill-input="${i}" type="text" inputmode="decimal" maxlength="22" placeholder="${L('기록 없음', 'No entry')}" autocomplete="off" value="${h(data.value)}" ${g.complete ? '' : 'disabled'}>
    <button class="pl-btn" type="submit" ${g.complete ? '' : 'disabled'}>${L('저장', 'Save')}</button><button class="quiet" type="button" data-bill-clear="${i}" ${old ? '' : 'disabled'}>${L('지우기', 'Clear')}</button></form>`;
  }
  function paint(preserve = true) {
    if (!context) return;
    const old = meter.querySelector('.u-body');
    const expanded = new Set(
      [...meter.querySelectorAll('.cost-call[open] summary')].map((s) => s.dataset.callBreakdown)
    );
    const bills = old?.querySelector('[data-bills]')?.open;
    const rules = old?.querySelector('[data-method]')?.open;
    const active = document.activeElement;
    const scroll = old?.scrollTop;
    const key =
      active && meter.contains(active)
        ? [...active.attributes].find((a) => a.name.startsWith('data-'))
        : null;
    const caret = active?.matches('[data-bill-input]') ? [active.selectionStart, active.selectionEnd] : null;
    const groups = choices(),
      [a, b] = choose(groups);
    const peak = Math.max(a?.summary.total || 0, b?.summary.total || 0, 1);
    const warn = context.ledger.problem
      ? L('기기 저장소 오류로 차이를 표시하지 않아요.', 'Storage error. Differences are hidden.')
      : reasons(a, b);
    const mixed = statement(a) && statement(b) && statement(a).unit !== statement(b).unit;
    const invalid = [a, b].some((g) => g?.receipt?.invalid);
    meter.innerHTML = `<header class="u-head src-head cost-header"><h2 id="usageTitle">${L('사용량', 'Usage')}</h2>${SourcePanel.tabs(false, true)}
     <div class="u-range"><button class="icon" data-usage-close aria-label="${L('사용량 닫기', 'Close usage')}">${ic('close', 17)}</button></div></header>
     <div class="u-body cost-view"><div class="cost-intro"><h3>${L('실행별 사용량과 비용', 'Usage and cost per run')}</h3><span>${L('이 앱의 전체 기록 · 재시도 포함', 'All Plum Office history · Includes retries')}</span></div>
     ${
       !a
         ? `<div class="u-empty"><div><strong>${context.ledger.ready ? L('아직 비교할 실행이 없어요.', 'No runs to compare yet.') : L('불러오는 중', 'Loading…')}</strong><p>${L('연결된 모델로 실행한 뒤 여기서 확인하세요. 직접 전달은 집계하지 않아요.', 'Run a request with a connected model. Manual handoffs do not create usage records.')}</p></div></div>`
         : `<div class="cost-selectors">${selector(a, 0, groups)}<button class="icon" data-swap aria-label="${L('기준과 비교 바꾸기', 'Swap runs')}" ${b ? '' : 'disabled'}>⇄</button>${selector(b, 1, groups)}</div>
      <p class="cost-status" role="status">${warn}</p>
      <div class="cost-columns"><div class="cost-numbers">
       <div class="cost-legend">${L(['입력¹', '캐시 읽기', '출력'], ['Input¹', 'Cached', 'Output'])
         .map((v, i) => `<span><i class="cost-part-${i}"></i>${v}</span>`)
         .join('')}<small>${L('¹ 캐시 읽기 제외', '¹ Excludes reads')}</small></div>
       ${callBars(a, 'A', peak)}${callBars(b, 'B', peak)}
       <div class="cost-scroll" tabindex="0" role="region" aria-label="${L('수치 비교', 'Run metrics')}"><table><thead><tr><th>${L('항목', 'Metric')}</th><th>A</th><th>B</th><th>B − A</th></tr></thead><tbody>${Object.keys(
         fieldNames
       )
         .map((k) => item(k, a, b))
         .join('')}</tbody></table></div>
       <p>${L('— 은 미보고·일부 누락·비교 불가를 뜻해요. 기준값이 0이면 증감률은 표시하지 않아요.', 'A dash means missing or incomparable data. A zero baseline has no percentage change.')}</p>
       ${[a, b].some((g) => g?.summary.requested) ? `<p class="cost-model-hint">${L('실제 모델 ID가 없는 호출은 요청한 모델을 기준으로 환산해요.', 'Estimates use the requested model when the actual model ID is absent.')}</p>` : ''}
       </div><div class="cost-detail">
        <div class="cost-traces">${trace(a, 0, expanded)}${trace(b, 1, expanded)}</div>
        <details data-bills ${bills ? 'open' : ''}><summary>${L('명세서 금액 기록', 'Record statement amounts')}</summary>
        <p>${L('이 실행에 해당하는 명세서 수치만 적으세요. 월 구독료는 나누지 마세요. 이 기기에만 저장하고 단위가 같을 때만 비교해요.', 'Only enter an amount attributable to this run. Do not divide a subscription fee. Entries stay here and must share a unit for comparison.')}</p>
         ${form(a, 0)}${form(b, 1)}
         <p role="status" id="bill-status" class="${bad ? 'cost-warning' : ''}">${h(note)}</p></details>
         ${mixed ? `<p class="cost-warning">${L('명세서 단위가 달라 차이를 계산하지 않아요.', 'The two entries use different units.')}</p>` : ''}
         ${invalid ? `<p class="cost-warning">${L('기록을 읽을 수 없어요. 저장소를 확인하거나 해당 금액을 지워 주세요.', 'Cannot read a statement entry. Check storage or clear that entry.')}</p>` : ''}
         <details data-method ${rules ? 'open' : ''}><summary>${L('기준 단가와 계산 방법', 'Reference rates and method')}</summary>
         <p>${L('OpenAI 표준 속도 · 일반 텍스트 · 100만 토큰당 입력 / 캐시 읽기 / 출력 순서. 입력에서 읽기를 빼고 추론은 출력에 한 번만 포함해요.', 'OpenAI Standard text rates per million tokens, in order of uncached input / cache read / output. Reasoning is already in output.')}</p>
         <p>${core.date} · ${L('요금표를 저장한 날짜', 'Rate snapshot')}</p>
         ${[...new Set([...(a?.rows || []), ...(b?.rows || [])].map((r) => r.model))]
           .filter((m) => Object.hasOwn(core.rates, m))
           .map(
             (m) =>
               `<p><b>${h(context.modelTitle(m))}</b><br>USD · ${core.rates[m].api.join(' / ')}<br>${L('크레딧', 'Credits')} · ${core.rates[m].credits.join(' / ')}</p>`
           )
           .join('')}
         <p>${L('지원하는 Codex 모델만 계산해요. 실제 모델 ID가 없으면 요청 ID를 기준으로 삼아요. 캐시 쓰기 할증을 가정하지 않으며, 쓰기량이 양수이거나 입력이 272,000개를 넘으면 API 환산을 생략해요. 빠른 속도, 세금, 구독료와 할인은 반영하지 않아요.', 'Only supported Codex models qualify. Missing model IDs use the requested model. No write surcharge is assumed. API estimates exclude explicit writes and inputs over 272,000 tokens. No speed premiums, tax, subscriptions or discounts.')}</p>
         <p>${L('내 단가 추정액은 모든 호출이 직접 입력한 단가로 계산될 때만 표시해요.', 'Your rate estimate requires every call to be estimated at a user rate.')}</p></details>
       </div></div>
       <div class="cost-bottom"><span>${L('환산액은 참고값이에요. 제공자 보고액과 직접 입력한 명세서 기록은 별도로 표시해요.', 'Equivalents are estimates. Provider amounts and manually entered statement values are separate.')}</span><button class="quiet" data-cost-copy>${ic('copy', 15)} ${L('수치 복사', 'Copy figures')}</button></div><span id="cost-notice" role="status"></span>`
     }
     </div>`;
    if (preserve) {
      meter.querySelector('.u-body').scrollTop = scroll || 0;
      if (key) {
        const node = [...meter.querySelectorAll('[' + key.name + ']')].find(
          (b) => b.getAttribute(key.name) === key.value
        );
        node?.focus({ preventScroll: true });
        if (caret) node?.setSelectionRange(...caret);
      }
    }
  }
  function remember(form) {
    const g = currentRuns[Number(form.dataset.receipt)];
    if (!g) return;
    drafts.set(g.id, { unit: form.querySelector('select').value, value: form.querySelector('input').value });
    note = L('저장 전이에요.', 'Unsaved changes.');
    bad = false;
    const notice = $('bill-status');
    notice.textContent = note;
    notice.classList.remove('cost-warning');
  }
  function commit(i, clear) {
    const g = currentRuns[i];
    if (!g) return;
    const form = meter.querySelector('[data-receipt="' + i + '"]');
    const input = form.querySelector('input'),
      unit = form.querySelector('select').value;
    try {
      if (!clear && (!g.complete || !core.validEntry(input.value))) {
        note = L(
          '0~10억 사이의 금액을 소수점 아래 8자리 이내로 입력하세요.',
          'Enter 0 to 1 billion with up to eight decimal places.'
        );
        bad = true;
        paint();
        meter.querySelector('[data-bill-input="' + i + '"]').focus();
        return;
      }
      core.storeReceipt(localStorage, g.rows, clear ? null : input.value, unit);
      drafts.delete(g.id);
      note = clear ? L('지웠어요.', 'Entry cleared.') : L('이 기기에 저장했어요.', 'Saved on this device.');
      bad = false;
    } catch {
      note = L('저장소를 확인하세요. 변경하지 못했어요.', 'Cannot update this entry. Check local storage.');
      bad = true;
    }
    paint();
  }
  async function copyFigures() {
    // Use a fixed vocabulary. No room labels, user text, IDs, dates of activity or provider identifiers.
    const table = [['Metric', 'A', 'B']];
    const labels = {
      paid: 'statementManual',
      api: 'apiEquivalentUSD',
      credits: 'standardCreditEquivalent',
      estimated: 'userRateEstimateUSD',
      reported: 'providerReportedUSD',
      raw: 'inputIncludingCached',
      output: 'outputIncludingReasoning',
    };
    for (const k of Object.keys(fieldNames)) {
      table.push([labels[k] ?? k, ...currentRuns.map((g) => values(k, g) ?? '')]);
    }
    table.push(['statementUnit', ...currentRuns.map((g) => statement(g)?.unit ?? '')]);
    table.push(['reportedCalls', ...currentRuns.map((g) => g?.summary.reports ?? '')]);
    table.push(['requestedModelFallback', ...currentRuns.map((g) => (g ? String(g.summary.requested) : ''))]);
    table.push(['referenceDate', core.date, '']);
    const notice = $('cost-notice');
    if (await writeClipboard(table.map((row) => row.join('\t')).join('\n'))) {
      notice.textContent = L(
        '명세서 기록을 포함한 수치만 복사했어요.',
        'Copied numbers, including statement entries.'
      );
    } else {
      notice.textContent = L('클립보드에 복사하지 못했어요.', 'Could not access the clipboard.');
    }
  }
  meter.addEventListener('click', (e) => {
    if (!context) return;
    const button = e.target.closest('button');
    if (!button || button.disabled) return;
    const d = button.dataset;
    if ('swap' in d) {
      selection.reverse();
      note = '';
      paint();
    }
    if ('billClear' in d) commit(+d.billClear, true);
    if ('costCopy' in d) void copyFigures();
  });
  meter.addEventListener('submit', (e) => {
    if (context && e.target.hasAttribute('data-receipt')) {
      e.preventDefault();
      commit(+e.target.dataset.receipt, false);
    }
  });
  meter.addEventListener('input', (e) => {
    if (context && e.target.form?.matches('[data-receipt]')) remember(e.target.form);
  });
  meter.addEventListener('change', (e) => {
    if (!context || !e.target.hasAttribute('data-pair')) return;
    const i = +e.target.dataset.pair;
    if (selection[1 - i] === e.target.value) selection.reverse();
    else selection[i] = e.target.value;
    note = '';
    paint();
  });
  function leave() {
    context = null;
    selection = [];
    currentRuns = [];
    note = '';
    bad = false;
    drafts.clear();
  }
  meter.addEventListener('close', () => {
    if (!meter.open) leave();
  });
  return {
    open(params) {
      leave();
      context = params;
      paint(false);
    },
    refresh: paint,
    leave,
    get visible() {
      return !!context;
    },
  };
})();
