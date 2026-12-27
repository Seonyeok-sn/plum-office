'use strict';
// Edits apply to this pending approval only. They never re-run the planner,
// change the dependency graph, or modify provider preferences.
const Approval = (() => {
  const effortLabels = { low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') };
  function reviewPossible(r) {
    return !!(r.cfg.review && !r.steps[1].quick && (r.plan.review || r.steps.length > 2));
  }
  const reviewEnabled = (r) => reviewPossible(r) && !r.skipReview;
  function services(r) {
    return Connections.services(r.steps.slice(reviewEnabled(r) ? 0 : 1).map((s) => s.model));
  }
  function summary(r) {
    const count = r.steps.length - 1;
    return (
      services(r) +
      ' · ' +
      L('부서 ' + count + '회', count + (count === 1 ? ' call' : ' calls')) +
      (reviewEnabled(r) ? L(' · 검수 시 최대 3회 추가', ' · up to 3 more for review') : '')
    );
  }
  function options(s) {
    if (!s.quick) return modelOptions(s.model, false, 'preserve');
    const quick = Director.quickChoices(ui.live);
    const choices = quick.length ? quick : ui.live.slice();
    if (!choices.includes(s.model)) choices.push(s.model);
    return choices
      .map((k) =>
        opt(
          k,
          models[k] +
            ' · ' +
            Connections.names[Connections.provider(k)] +
            (!ui.live.includes(k) ? L(' · 미연결', ' · offline') : ''),
          s.model
        )
      )
      .join('');
  }
  function row(s, i, r) {
    const name = teamName(s.team),
      parents = s.needs
        .filter((n) => n > 0)
        .map((n) => teamName(r.steps[n].team))
        .join(' + ');
    const task = skillLabel(s.team, s.skill);
    return (
      '<section class="edit-team">' +
      '<h3>' +
      stamp(s.team) +
      '<span>' +
      h(name) +
      '</span><small>' +
      h(task) +
      '</small></h3>' +
      (parents ? '<p class="edit-input">' + h(parents) + ' → ' + h(name) + '</p>' : '') +
      Skills.linked(s) +
      '<div class="edit-grid"><label>' +
      L('모델', 'Model') +
      '<select id="editModel' +
      i +
      '" aria-label="' +
      h(name) +
      L(' 모델', ' model') +
      '">' +
      options(s) +
      '</select></label>' +
      '<label>' +
      L('추론량', 'Effort') +
      '<select id="editEffort' +
      i +
      '" aria-label="' +
      h(name) +
      L(' 추론량', ' effort') +
      '" ' +
      (s.quick ? 'disabled' : '') +
      '>' +
      WorkflowCore.efforts.map((e) => opt(e, effortLabels[e], s.effort)).join('') +
      '</select></label></div>' +
      '<textarea id="editBrief' +
      i +
      '" maxlength="1200" aria-label="' +
      h(name) +
      L(' 지시문', ' instructions') +
      '">' +
      h(s.brief) +
      '</textarea>' +
      '<details><summary>' +
      L('전달할 내용 확인', 'Inspect team prompt') +
      '</summary><pre id="editPreview' +
      i +
      '"></pre></details></section>'
    );
  }
  function open() {
    const r = historyRow(),
      t = current();
    if (ui.busy || t.archive || !r?.awaiting || r.mode !== 'ceo' || !r.plan) return;
    const review = reviewPossible(r);
    popup(
      L('이번 배정 조정', 'Edit this plan'),
      '<p>' +
        L(
          '팀에 보낼 지시만 수정해요. 선행 결과는 실행 중 추가돼요. 적용 후 별도로 승인해야 실행돼요.',
          'Edit the instructions for this request. Earlier results are added as they arrive. Approve separately to run the plan.'
        ) +
        '</p>' +
        (review
          ? '<label class="edit-review"><input type="checkbox" id="editReview" ' +
            (reviewEnabled(r) ? 'checked' : '') +
            '>' +
            L('필요시 검수와 보완 허용', 'Allow review and revision if needed') +
            '</label>'
          : '') +
        r.steps
          .slice(1)
          .map((s, j) => row(s, j + 1, r))
          .join(''),
      '<small id="editRange" role="status"></small>' +
        btn('close', L('취소', 'Cancel'), 'quiet') +
        '<button id="editApply" type="button" class="pl-btn pl-action">' +
        L('배정에 적용', 'Apply to plan') +
        '</button>',
      'edit-plan'
    );
    const apply = $('editApply');
    function prepare() {
      const next = { ...r, steps: r.steps.slice(), skipReview: review && !$('editReview').checked };
      let warning = '';
      for (let i = 1; i < r.steps.length; i++) {
        const s = r.steps[i];
        const model = $('editModel' + i).value,
          effort = $('editEffort' + i).value,
          brief = $('editBrief' + i).value.trim();
        if (
          !ui.live.includes(model) ||
          !WorkflowCore.efforts.includes(effort) ||
          (s.quick && (effort !== 'low' || !Director.quickChoices(ui.live).concat(s.model).includes(model)))
        ) {
          warning = L('연결된 모델과 추론량을 확인하세요.', 'Check the connected model and effort.');
        }
        if (!brief || brief.length > 1200 || brief.includes('\0')) {
          warning = L('팀 지시는 1~1,200자로 적어 주세요.', 'Each brief must be 1 to 1,200 characters.');
        }
        if (model !== s.model || effort !== s.effort || brief !== s.brief) {
          next.steps[i] = { ...s, model, effort, brief, reason: brief, overridden: true, fixed: '', why: '' };
        }
        const prompt = Executive.instruction(next, i);
        $('editPreview' + i).textContent = prompt;
        if (prompt.length > 48000)
          warning = L(
            '전달할 내용이 48,000자를 넘어요. 지시를 줄여 주세요.',
            'A prompt is over 48,000 characters. Shorten the instructions.'
          );
      }
      if (reviewEnabled(next) && !ui.live.includes(r.cfg.model)) {
        warning = L(
          'CEO 모델을 다시 연결하거나 검수를 끄세요.',
          'Reconnect the CEO model or turn off review.'
        );
      }
      $('editRange').textContent = warning || summary(next);
      $('editRange').classList.toggle('danger', !!warning);
      apply.disabled = !!warning;
      return warning ? null : next;
    }
    modal.querySelector('.modalBody').addEventListener('input', prepare);
    prepare();
    apply.onclick = () => {
      if (current() !== t || historyRow() !== r || !r.awaiting || ui.busy) {
        modal.close();
        return;
      }
      const next = prepare();
      if (!next) return;
      r.steps = next.steps;
      r.skipReview = next.skipReview;
      modal.close();
      render();
      flush();
      toast(
        ui.problem
          ? L('배정은 변경했지만 이 기기에 저장하지 못했어요.', 'Plan updated in memory. Local save failed.')
          : L('적용했어요. 내용을 확인하고 부서에 전달하세요.', 'Plan updated. Review it before sending.')
      );
    };
  }
  return { summary, reviewEnabled, services, open };
})();
