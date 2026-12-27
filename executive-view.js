'use strict';
const ExecutiveView = (() => {
  const name = (s) => (s.team === 'ceo' ? 'CEO' : teamName(s.team));
  const skill = (s) => skillLabel(s.team, s.skill);
  const calls = (n) => unit(n) + L('회', n === 1 ? ' call' : ' calls');
  const planOnly = L('배정만 받기 · 1회', 'Plan only · 1 call');
  const send = L('CEO에게 전달', 'Send to CEO');
  const approve = L('부서에 전달', 'Approve and run');
  const reset = L('다시 준비', 'Reuse request');
  const limit = (p) =>
    p.cfg.pause
      ? L('배정 1회 후 확인', 'Review after 1 call')
      : L('최대 ', 'Up to ') + calls(p.cfg.limit + 1 + (p.cfg.review ? 3 : 0));
  function detail(p) {
    if (p.creation?.starter) return L('환영 문구 한 줄', 'Welcome message');
    const n = p.input.rooms.length;
    if (p.creation || !n) return L('새 채팅방', 'New room');
    return L('방 제목 ' + n + '개', n + (n === 1 ? ' room title' : ' room titles'));
  }
  function destination(p) {
    if (p.warning)
      return '<div role="alert" class="destination ceoDest danger"><b>' + h(p.warning) + '</b></div>';
    return (
      '<div class="destination ceoDest">' +
      btn(
        'route',
        ic('chat', 15) + '<b class="cut">' + h(p.route.title) + '</b>' + ic('down', 13),
        'where',
        L('방 선택', 'Choose a room')
      ) +
      '<small>' +
      detail(p) +
      '</small>' +
      btn(
        'review',
        h(models[p.cfg.model]) + ' · ' + limit(p) + ic('right', 12),
        'textbtn',
        L('전달할 내용과 호출 범위 확인', 'Review inputs and call limits')
      ) +
      (p.creation ? btn('literal', L('일반 요청으로', 'Use as a regular request'), 'textbtn') : '') +
      '</div>'
    );
  }
  function settings() {
    if (!modes.ceo) return '';
    const p = Executive.policy();
    const check = (id, label, on) =>
      `<label class="ceoCheck"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}>${label}</label>`;
    return `<div class="settings ceoSettings">
   <label>${stamp('ceo')}${L('총괄 CEO', 'CEO planner')}<select id="ceoModel">${modelOptions(p.model, false, 'preserve')}</select></label>
   ${Director.quickChoices(ui.live).length ? '<label>' + ic('auto') + L('빠른 질문', 'Quick question') + '<select id="ceoFast">' + Connections.fastOptions(ui.live, p.fast) + '</select></label>' : ''}
   <label>${L('기본 배정', 'Default routing')}<select id="ceoDefault">${['ceo', 'auto'].map((m) => opt(m, modes[m], Executive.defaultMode())).join('')}</select></label>
   <label>${L('첫 배정 부서 수', 'Initial team limit')}<select id="ceoLimit">${Planner.teams
     .slice(0, 11)
     .map((_, i) =>
       opt(
         String(i + 1),
         L('최대 ' + (i + 1) + '개 팀', 'Up to ' + (i + 1) + (i ? ' teams' : ' team')),
         String(p.limit)
       )
     )
     .join('')}</select></label>
   ${check('ceoPause', L('CEO 배정을 확인한 뒤 부서에 전달', 'Approve the plan before teams start'), p.pause)}
   ${check('ceoRooms', L('기존 방을 찾을 때 최근 방 제목 최대 24개 참고', 'Share up to 24 recent room titles to find related conversations'), p.roomList)}
   ${check('ceoReview', L('필요시 CEO 검수와 보완 1회 허용', 'Allow a CEO review and one revision if needed'), p.review)}
   </div>
   <small>${L(
     '첫 배정은 낮은 추론으로 한 번 실행해요. CEO가 업무별로 모델과 추론량을 정하고, 검수·지원·수정에는 최대 3회 더 사용해요.',
     'Planning uses one low-effort call. The CEO selects a model and reasoning effort for each step. Review, support and revision can add up to three calls.'
   )}</small>`;
  }
  function saveSettings() {
    if (!$('ceoModel')) return;
    const d = draft(),
      next = $('ceoDefault').value;
    db.ceo = {
      model: $('ceoModel').value,
      fast: $('ceoFast')?.value,
      limit: Number($('ceoLimit').value),
      pause: $('ceoPause').checked,
      roomList: $('ceoRooms').checked,
      review: $('ceoReview').checked,
    };
    if (!d.team && ['auto', 'ceo'].includes(d.mode)) d.mode = next;
    try {
      localStorage.setItem('plum.office.defaultMode', next);
    } catch {
      ui.problem = true;
    }
  }
  function summary(p) {
    const count = p.input.rooms.length,
      amount = Math.min(1600, p.source.length),
      max = p.cfg.limit;
    const prior = p.input.rooms.some((x) => x.last);
    const items = [
      L('질문', 'your request'),
      count &&
        L(
          '방 제목 ' + count + '개와 분류',
          count + (count === 1 ? ' room title and category' : ' room titles and categories')
        ),
      prior && L('현재 방의 요청 일부', 'an excerpt from the current room'),
      amount && L('첨부 ' + chars(amount), chars(amount) + ' of attachments'),
    ].filter(Boolean);
    const shared = new Intl.ListFormat(LOCALE, { style: 'long', type: 'conjunction' }).format(items);
    const info = L(
      'CEO가 받을 내용 · ' + items.join(', ') + '. 부서에는 CEO 지시와 해당 업무에 포함된 자료를 전달해요.',
      'The CEO receives ' +
        shared +
        '. Teams receive their instructions and the material included in this request.'
    );
    return `<div class="ceoPrep">
   <div class="by">${stamp('ceo', 20)}<b>CEO</b>${inference(p.steps[0])}<span class="stretch"></span>${btn('settings', L('배정 설정', 'Routing settings') + ic('settings', 14), 'textbtn')}</div>
   <h2>${p.cfg.pause ? L('배정부터 확인해요', 'Review the plan first') : L('CEO가 팀을 구성해요', 'Let the CEO assign teams')}</h2>
   <p>${h(p.route.reason)} ${L(
     '필요한 부서만 골라 최대 ' +
       max +
       '개 팀에 일을 나눠요. 각 단계에 맞는 모델과 추론량을 정해요.' +
       (max > 1 ? ' 최대 ' + Math.min(max, 3) + '개 팀이 동시에 일해요.' : ''),
     'The CEO selects up to ' +
       max +
       (max === 1 ? ' team' : ' teams') +
       ' and sets the model and reasoning effort for each step.' +
       (max > 1 ? ' Up to ' + Math.min(max, 3) + ' teams can work in parallel.' : '')
   )}</p>
   ${p.creation ? '<p><strong>' + h(p.route.title) + '</strong> · ' + h(titleOf(p.work)) + '</p>' : ''}
   <dl><dt>${L('배정 요청', 'Planning')}</dt><dd>CEO · ${calls(1)}</dd>
    <dt>${L('업무 실행', 'Team work')}</dt><dd>${max === 1 ? calls(1) : '1–' + calls(max)}</dd>
    <dt>${L('검수와 보완', 'Review and revision')}</dt><dd>${p.cfg.review ? L('필요시 최대 3회', 'Up to 3 more calls') : L('사용 안 함', 'Off')}</dd></dl>
   <p><b>${h(Connections.services(p.input.live) || L('AI 연결 필요', 'Connect a service'))}</b> · ${info}</p>
   <div class="by">${btn('planprompt:0', ic('book', 14) + L('CEO 요청 보기', 'View CEO prompt'), 'quiet')}${btn('route', ic('chat', 14) + L('채팅방 선택', 'Choose room'), 'quiet')}</div>
  </div>`;
  }
  function submit(p, b) {
    const connected = ui.live.includes(p.cfg.model);
    b.disabled = !!p.warning || p.wait || (!connected && !Connections.supported);
    b.dataset.do = !connected && Connections.supported ? 'connections' : 'ceoSend';
    b.innerHTML =
      (!connected
        ? L('CEO 연결 확인', 'Connect CEO')
        : p.wait
          ? L('방 사용 중', 'Room busy')
          : p.cfg.pause
            ? planOnly
            : send) + ic('send', 15);
    b.title = !connected
      ? L('AI 연결 설정 열기', 'Open AI connections')
      : L(
          `Enter로 CEO에게 전달 · ${shortcut('Enter')}로 내용 확인 · Shift+Enter로 줄바꿈`,
          `Enter sends to the CEO · ${shortcut('Enter')} previews · Shift+Enter adds a line`
        );
    b.setAttribute('aria-keyshortcuts', 'Enter');
    if ($('submitKey')) $('submitKey').title = b.title;
  }
  function preview(p) {
    const off = !ui.live.includes(p.cfg.model) || p.wait || p.warning ? 'disabled' : '';
    return (
      rightHead(L('요청 확인', 'Review request'), '<span class="tag blue">' + limit(p) + '</span>', 'flow') +
      '<div class="rbody">' +
      (p.warning ? '<p class="danger">' + h(p.warning) + '</p>' : '') +
      summary(p) +
      (p.wait
        ? '<p>' +
          L(
            '선택한 방의 작업이 끝나면 요청할 수 있어요.',
            'Wait for the selected room to finish its current request.'
          ) +
          '</p>'
        : '') +
      (!ui.live.includes(p.cfg.model)
        ? '<p>' +
          L(
            'CEO 모델이 연결되지 않았어요. 규칙 배정으로 직접 전달할 수도 있어요.',
            'The CEO model is unavailable. You can use Local rules to hand off prompts manually.'
          ) +
          '</p>' +
          Connections.entry()
        : '') +
      '</div>' +
      '<div class="rfoot ceoActions">' +
      (historyRow() ? btn('back', L('돌아가기', 'Back'), 'quiet') : '') +
      '<span class="stretch"></span>' +
      (!p.cfg.pause ? btn('ceoPlan', planOnly, 'pl-btn', '', off) : '') +
      btn('ceoSend', ic('send') + (p.cfg.pause ? planOnly : send), 'pl-btn pl-action', '', off) +
      '</div>'
    );
  }
  function inference(s) {
    const effort = { low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') }[s.effort];
    const fixed = s.overridden
      ? L('이번 요청만 조정', 'Edited for this task')
      : ['업무 고정', 'Skill pin', 'Pinned model'].includes(s.fixed)
        ? L('업무 고정', 'Pinned model')
        : ['팀 설정', 'Team preference'].includes(s.fixed)
          ? L('팀 설정', 'Team preference')
          : s.fixed;
    return (
      '<span class="ceoInference">' +
      model(s.model) +
      (effort ? '<span>' + L('추론 ' + effort, effort + ' effort') + '</span>' : '') +
      (fixed ? '<span>' + h(fixed) + '</span>' : '') +
      '</span>'
    );
  }
  function meter(flowId) {
    const t = UsagePanel.turnSummary(flowId);
    if (!t) return '';
    const num = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'K' : unit(n));
    const total =
      t.total == null || t.missing === t.calls
        ? L('토큰 미보고', 'Tokens unavailable')
        : num(t.total) +
          (t.missing ? L(' 일부 집계', ' partial') : L(' 토큰', t.total === 1 ? ' token' : ' tokens'));
    const tip = [
      L('이 요청 사용량 · ', 'Request usage · ') + calls(t.calls),
      t.raw != null ? L('입력 ', 'Input ') + unit(t.raw) : '',
      t.cached != null ? L('입력 중 캐시 ', 'Cached input ') + unit(t.cached) : '',
      t.output != null ? L('출력 ', 'Output ') + unit(t.output) : '',
      t.reason != null ? L('출력 중 추론 ', 'Reasoning output ') + unit(t.reason) : '',
      t.missing ? L('미보고 또는 진행 중 ', 'Pending or unreported ') + calls(t.missing) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    return btn('ceoUsage', ic('usage', 14) + calls(t.calls) + ' · ' + total, 'textbtn', tip);
  }
  document.addEventListener('plum-usage-updated', () => {
    const node = document.querySelector('.ceoRequest .ceoMeter');
    if (node) node.innerHTML = meter(node.dataset.turn);
  });
  function feed(r) {
    const i = Math.min(ui.pick || 0, r.steps.length - 1),
      s = r.steps[i],
      a = r.answers[i];
    const note =
      r.issue ||
      r.plan?.reason ||
      a.message ||
      L('CEO가 요청을 확인하고 있어요.', 'The CEO is reviewing your request.');
    const action = ui.busy
      ? ''
      : r.awaiting
        ? '<span class="ceoApproval"><small>' +
          approvalSummary(r) +
          '</small>' +
          (Planner.pending(r)
            ? Skills.repair(Planner.pending(r))
            : btn('ceoApprove', approve, 'pl-btn pl-action')) +
          '</span>'
        : btn('reuse', ic('undo', 14) + reset, 'quiet');
    return (
      '<div class="conversation ceoFeed"><div class="ceoRequestPanel"><div class="ceoRequest">' +
      btn(
        'ceoAsk',
        ic('chat', 15) + '<span class="cut">' + h(r.ask.replace(/\s+/g, ' ').trim()) + '</span>',
        'quiet',
        L('요청 원문 보기', 'View original request')
      ) +
      (r.source ? btn('source', ic('attach', 14), 'quiet', L('전달 자료', 'Shared material')) : '') +
      '<span class="stretch"></span><span class="ceoMeter" data-turn="' +
      h(r.flowId) +
      '">' +
      meter(r.flowId) +
      '</span>' +
      action +
      '</div>' +
      (r.awaiting
        ? '<div class="adjust-plan"><span>' +
          h(approvalSummary(r)) +
          '</span>' +
          btn('editPlan', ic('settings', 15) + L('배정 조정', 'Edit plan'), 'quiet') +
          '</div>'
        : '') +
      '</div>' +
      FloorView.inline() +
      '<div class="ceoDecision ' +
      (r.issue ? 'danger' : '') +
      '">' +
      stamp('ceo') +
      '<span>' +
      h(note) +
      '</span></div>' +
      '<div class="stepinfo"><div class="stephead">' +
      stamp(s.team) +
      '<b>' +
      name(s) +
      '</b><span class="sub">' +
      h(skill(s)) +
      '</span><span class="stretch"></span>' +
      inference(s) +
      '<span class="tag ' +
      (a.status === 'done' ? 'green' : a.status === 'error' ? 'red' : 'amber') +
      '">' +
      stateText[a.status] +
      '</span></div>' +
      '<div class="stepbody">' +
      (s.why ? '<div class="ceoWhy">' + h(s.why) + '</div>' : '') +
      '<p>' +
      h(a.error || s.brief) +
      '</p><div class="by">' +
      btn(
        'prompt:' + i,
        ic('book', 14) + (i ? L('지시문 보기', 'View prompt') : L('전달 범위', 'Shared input')),
        'quiet'
      ) +
      (a.text ? btn('ceoRead:' + i, ic('file', 14) + L('단계 결과 열기', 'View result'), 'quiet') : '') +
      '</div></div></div></div>'
    );
  }
  function approvalSummary(r) {
    return Approval.summary(r);
  }
  function right(r) {
    const done = r.answers.filter((a) => a.status === 'done').length;
    const title = r.issue
      ? L('작업 확인', 'Check request')
      : r.awaiting
        ? L('배정 확인', 'Review plan')
        : r.plan
          ? L('협업 진행', 'Team progress')
          : L('CEO 검토 중', 'CEO planning');
    return (
      rightHead(title, '<span class="tag blue">' + done + ' / ' + r.steps.length + '</span>', 'flow') +
      '<div class="rbody ceoLog">' +
      (r.issue ? '<p class="ceoError">' + h(r.issue) + '</p>' : '') +
      (r.awaiting
        ? '<div class="adjust-plan"><b>' +
          h(L('팀과 전달 내용', 'Teams and prompts')) +
          '</b>' +
          btn('editPlan', ic('settings', 15) + L('배정 조정', 'Edit plan'), 'quiet') +
          '</div>'
        : '') +
      (r.plan
        ? '<h2>' + h(r.plan.goal) + '</h2><p>' + h(r.plan.reason) + '</p>'
        : '<p>' +
          L(
            'CEO가 필요한 부서와 작업 순서, 단계별 모델과 추론량을 정해요.',
            'The CEO selects teams and assigns a model and reasoning effort to each step.'
          ) +
          '</p>') +
      r.steps
        .map((s, i) => {
          const a = r.answers[i],
            status = a.status,
            from = s.needs.map((j) => name(r.steps[j])).join(' · ');
          return (
            '<section class="leadRow ' +
            status +
            '"><div class="by">' +
            stamp(s.team) +
            '<b>' +
            name(s) +
            '</b>' +
            inference(s) +
            '<span class="stretch"></span><small>' +
            stateText[status] +
            '</small></div>' +
            (from ? '<small>' + h(from) + ' → ' + h(skill(s)) + '</small>' : '') +
            (s.why ? '<div class="ceoWhy">' + h(s.why) + '</div>' : '') +
            '<p>' +
            h(a.error || s.brief) +
            '</p>' +
            (r.awaiting ? Skills.linked(s) : '') +
            (a.text
              ? btn(
                  'ceoRead:' + i,
                  ic('file', 14) +
                    (i ? L('단계 결과 열기', 'View step result') : L('배정 내용 보기', 'View plan')),
                  'textbtn'
                )
              : a.message
                ? '<small>' + h(a.message) + '</small>'
                : '') +
            '</section>'
          );
        })
        .join('') +
      '</div><div class="rfoot ceoActions">' +
      (r.awaiting
        ? btn('cancel', L('중단', 'Cancel'), 'quiet') +
          '<span class="stretch"></span><small>' +
          approvalSummary(r) +
          '</small>' +
          (Planner.pending(r)
            ? Skills.repair(Planner.pending(r))
            : btn('ceoApprove', approve, 'pl-btn pl-action'))
        : ui.busy
          ? '<small>' +
            L('동시 실행 최대 3개', 'Up to 3 calls in parallel') +
            '</small><span class="stretch"></span>' +
            btn('cancel', ic('stop', 15) + L('실행 중단', 'Stop'), 'pl-btn')
          : btn('reuse', reset, 'pl-btn') + Recovery.button(r)) +
      '</div>'
    );
  }
  return { destination, settings, saveSettings, submit, preview, feed, right };
})();
