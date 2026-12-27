'use strict';
// A retry belongs to the same request and keeps its accounting ID. It must
// never re-run the planner, a successful branch, or a manual/imported task.
const Recovery = (() => {
  function remaining(r, start) {
    const pending = r.steps.map((_, i) => i).filter((i) => i >= start && r.answers[i].status !== 'done');
    return pending.map((i) => {
      const s = r.steps[i];
      return {
        index: i,
        team: teamName(s.team),
        usageTeam: s.team,
        model: s.model,
        effort: s.effort,
        needs: s.needs.map((n) => pending.indexOf(n)).filter((n) => n >= 0),
      };
    });
  }
  function inspect(r) {
    if (!r || !r.flowId || r.awaiting || r.external || r.doc || ui.busy || unresolved(r) || current().archive)
      return;
    const ceo = r.mode === 'ceo';
    if (ceo) {
      if (!r.plan || r.answers[0].status !== 'done' || r.finalIndex !== r.steps.length - 1) return;
    } else if (r.mode !== 'workflow' || !r.workflow) return;
    if (!r.answers.some((a) => ['error', 'canceled'].includes(a.status))) return;
    if (r.answers.at(-1).status === 'done') return;
    if (
      r.steps.some(
        (s, i) => !Array.isArray(s.needs) || s.needs.some((j) => !Number.isInteger(j) || j < 0 || j >= i)
      )
    )
      return;
    const from = ceo ? 1 : 0;
    const pending = remaining(r, from);
    if (
      !pending.length ||
      pending.length > 11 ||
      pending.some((p) => !Planner.enabled(r.steps[p.index].team, r.steps[p.index].skill))
    )
      return;
    const extra = ceo && Approval.reviewEnabled(r);
    const needed = pending.map((s) => s.model);
    if (extra) needed.push(r.cfg.model);
    const offline = needed.some((k) => !ui.live.includes(k));
    const tooLong = pending.some(({ index }) => {
      const prompt = getPrompt(r, index);
      return prompt.length > 48000 || prompt.includes('\0');
    });
    const warning = offline
      ? L('이전에 선택한 모델을 다시 연결하세요.', 'Reconnect the models used by this plan first.')
      : tooLong
        ? L(
            '자료를 줄인 새 요청이 필요해요. 지시문 한도는 48,000자예요.',
            'Start a shorter request. A step would exceed 48,000 characters.'
          )
        : current().turns.some((t) => t !== r && unresolved(t))
          ? L(
              '이 방에서 대기 중인 다른 요청을 먼저 마치세요.',
              'Finish the pending request in this room first.'
            )
          : '';
    return { pending, extra, warning, kept: r.steps.length - pending.length };
  }
  function button(r) {
    const state = inspect(r);
    if (!state) return '';
    return btn(
      'resumeRun',
      ic('refresh', 14) +
        L(
          '남은 ' + state.pending.length + '단계 재시도',
          'Retry ' + state.pending.length + (state.pending.length === 1 ? ' step' : ' steps')
        ),
      'pl-btn pl-action'
    );
  }
  function confirm() {
    const r = historyRow(),
      t = current();
    const state = inspect(r);
    if (!state) return;
    const { pending, extra, warning, kept } = state;
    // Review may ask any enabled service in the original approved plan for a revision.
    const services = Connections.services(extra ? r.steps.map((s) => s.model) : pending.map((s) => s.model));
    const note = L(
      '완료한 ' + kept + '단계는 유지해요. 기존 요청과 자료, 필요한 이전 결과를 ' + services + '에 전달해요.',
      'Keep ' +
        kept +
        ' completed ' +
        (kept === 1 ? 'step' : 'steps') +
        '. Send the saved task, references and required earlier results to ' +
        services +
        '.'
    );
    const max = pending.length + (extra ? 3 : 0);
    const entries = pending
      .map(({ index }) => {
        const s = r.steps[index];
        return (
          '<details><summary>' +
          h(teamName(s.team)) +
          ' · ' +
          h(skillLabel(s.team, s.skill)) +
          ' · ' +
          h(models[s.model]) +
          '</summary><pre>' +
          h(getPrompt(r, index)) +
          '</pre></details>'
        );
      })
      .join('');
    popup(
      L('완료하지 못한 단계만 다시 실행할까요?', 'Retry unfinished steps?'),
      '<p>' +
        h(note) +
        '</p><div class="archive-feed resume-prompts">' +
        entries +
        '</div><p>' +
        L(
          '아래 단계에서 필요한 결과는 실행 중 추가돼요. 이번 재시도로 최대 ' +
            max +
            '회 추가 호출하며 기존 사용량에 합산해요.',
          'Pending results are added as they arrive. Up to ' +
            max +
            ' more ' +
            (max === 1 ? 'call' : 'calls') +
            ' will count toward this request.'
        ) +
        (extra
          ? L(
              ' 검수와 보완에는 앞서 완료한 팀의 서비스도 초안을 받을 수 있어요. 최대 3회 포함.',
              ' Includes up to three review or revision calls. Services used by completed teams may also receive the draft.'
            )
          : '') +
        '</p>' +
        (warning ? '<p class="danger" role="alert">' + h(warning) + '</p>' : ''),
      btn('close', L('취소', 'Cancel'), 'quiet') +
        (warning
          ? ''
          : '<button type="button" id="confirmResume" class="pl-btn pl-action">' +
            L('남은 단계 실행', 'Run remaining steps') +
            '</button>')
    );
    const ok = $('confirmResume');
    if (!ok) return;
    ok.onclick = () => {
      const next = inspect(r);
      if (
        current() !== t ||
        historyRow() !== r ||
        !next ||
        next.warning ||
        next.pending.length !== pending.length
      ) {
        modal.close();
        return;
      }
      ok.disabled = true;
      modal.close();
      for (const s of next.pending) r.answers[s.index] = { status: 'waiting' };
      r.retries = (r.retries || 0) + 1;
      r.issue = '';
      if (r.mode === 'ceo') Executive.resume(t, r);
      else dispatchSteps(t, r);
    };
  }
  return { remaining, button, confirm };
})();
