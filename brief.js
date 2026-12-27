'use strict';
// This panel follows one selected request. Opening it never loads project or account data.
const Brief = (() => {
  const panel = document.getElementById('brief'),
    shade = document.getElementById('closeBrief');
  let shown,
    expanded = true,
    frame = 0;
  const selection = () => (ui.review ? draft() : historyRow() || draft());
  const archived = (r) => current()?.archive || r.mode === 'archive';
  const toggle = () =>
    `<button type="button" id="briefButton" class="barbtn" aria-controls="brief" aria-expanded="${!panel.hidden}" title="${L('요약 열기 또는 닫기', 'Toggle summary')}" aria-label="${L('요약', 'Summary')}">${ic('list', 18)}<span>${L('요약', 'Summary')}</span></button>`;
  const line = (icon, body, tail = '', action = '', title = '', tone = '') => {
    const tag = action ? 'button' : 'div';
    return `<${tag} class="brief-row ${tone}"${action ? ' type="button" data-brief="' + h(action) + '"' : ''} ${title ? 'title="' + h(title) + '"' : ''}>${icon}<span class="brief-text">${body}</span>${tail}</${tag}>`;
  };
  const head = (title, total, note = '') =>
    `<h3>${title}${total != null ? `<b>${total}</b>` : ''}<span>${note}</span></h3>`;
  const faint = (text) => `<p class="brief-empty">${h(text)}</p>`;
  const tail = (text) => `<small>${h(text)}</small>`;
  const effort = (s) =>
    ({ low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') })[s.effort];
  function assignments(r) {
    const stages = r.steps.map((s, i) => ({ s, a: r.answers[i], i }));
    const tally = Object.keys(stateText)
      .flatMap((st) => {
        const n = stages.filter(({ a }) => a.status === st).length;
        return n ? [stateText[st] + ' ' + n] : [];
      })
      .join(' · ');
    const hidden = hideName(r);
    const group =
      '<span class="brief-group">' + stages.map(({ s }) => stamp(s.team, 14)).join('') + '</span>';
    const rows = stages.map(({ s, a, i }) => {
      const model = hidden
        ? L('답변 ', 'Answer ') + indexLetter(i)
        : [models[s.model], effort(s)].filter(Boolean).join(' · ');
      const label =
        h(s.quick ? L('빠른 답변', 'Quick answer') : teamName(s.team)) +
        '<em> · ' +
        h(model) +
        '</em><sub>' +
        h(skillLabel(s.team, s.skill)) +
        '</sub>';
      return line(
        stamp(s.team, 15),
        label,
        '<small class="brief-' + h(a.status) + '">' + h(stateText[a.status]) + '</small>',
        'step:' + i,
        L('단계 상세 보기', 'View step details')
      );
    });
    return (
      head(
        L('작업 단계', 'Steps'),
        stages.length,
        r.awaiting ? L('배정 확인 대기', 'Awaiting approval') : ''
      ) +
      line(
        group,
        h(tally),
        ic(expanded ? 'down' : 'right', 15),
        'agents',
        L('단계별 작업 보기', 'Toggle steps')
      ) +
      (expanded ? '<div class="brief-indent">' + rows.join('') + '</div>' : '')
    );
  }
  function summary(src) {
    const r = src === draft() ? null : src,
      out = [];
    if (!r && !src.ask.trim() && !src.source)
      return faint(
        L(
          '요청을 작성하거나 채팅방에서 대화를 선택하면 여기에 요약이 표시돼요.',
          'Write a request or select a conversation to see its summary here.'
        )
      );
    if (src.ask.trim()) {
      out.push(
        head(
          r ? L('선택한 요청', 'Selected request') : L('작성 중', 'Draft'),
          null,
          r ? L('요청 ', 'Request ') + (turn + 1) : L('전송 전', 'Not sent')
        )
      );
      out.push(
        line(
          ic('chat'),
          h(titleOf(src.ask)),
          ic('right', 14),
          'ask',
          L('요청 원문 보기', 'View original request')
        )
      );
    }
    if (r) {
      if (r.issue) out.push(faint(r.issue));
      if (r.doc?.trim()) {
        const web = finalStep(r)?.web && (archived(r) || htmlPart(r.doc));
        const text = web
          ? archived(r)
            ? L('원문 보기', 'View source')
            : L('웹사이트 미리보기', 'Preview website')
          : L('답변 열기', 'Open answer');
        out.push(
          head(L('결과물', 'Result')),
          line(ic(web ? 'seo' : 'file', 16), text, tail(chars(r.doc.length)), 'result:0')
        );
      }
      const usage = !archived(r) && !hideName(r) && UsagePanel.turnSummary(r.flowId);
      if (usage) {
        const total =
          usage.total == null
            ? L('토큰 미보고', 'Tokens not reported')
            : unit(usage.total) +
              L(' 토큰', usage.total === 1 ? ' token' : ' tokens') +
              (usage.missing ? L(' · 일부 집계', ' · partial') : '');
        out.push(
          line(
            ic('usage'),
            h(usage.calls + L('회 호출 · ', usage.calls === 1 ? ' call · ' : ' calls · ') + total),
            ic('right', 14),
            'usage',
            L('이 요청 사용량 상세 보기', 'View usage for this request'),
            'brief-meter'
          )
        );
      }
      if (r.steps.length) out.push(assignments(r));
    }
    if (src.source)
      out.push(
        head(L('참고 자료', 'Reference material')),
        line(
          ic('attach'),
          h(src.filename || L('참고 자료', 'Reference material')),
          tail(chars(src.source.length)),
          'source:0'
        )
      );
    return out.join('');
  }
  function draw() {
    if (panel.hidden) return;
    const src = selection(),
      changed = shown !== src;
    if (changed) {
      expanded = true;
      shown = src;
    }
    const body = panel.querySelector('.brief-body'),
      top = changed ? 0 : body.scrollTop;
    const focus =
      !changed && panel.contains(document.activeElement) ? document.activeElement.dataset.brief : null;
    const html = summary(src);
    if (changed || body._content !== html) {
      body.innerHTML = html;
      body._content = html;
      body.scrollTop = top;
      body.querySelector('[data-brief="agents"]')?.setAttribute('aria-expanded', String(expanded));
      if (focus) body.querySelector('[data-brief="' + focus + '"]')?.focus({ preventScroll: true });
    }
  }
  function update() {
    if (!panel.hidden && !frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw();
      });
  }
  document.addEventListener('plum-usage-updated', update);
  function display(show) {
    if (show && innerWidth <= 1010 && ui.side) {
      ui.side = false;
      chromeUI();
    }
    document.body.classList.toggle('brief-open', show);
    panel.hidden = shade.hidden = !show;
    $('briefButton').setAttribute('aria-expanded', String(show));
    if (!show) {
      shown = null;
      panel.replaceChildren();
      $('briefButton').focus({ preventScroll: true });
      return;
    }
    panel.innerHTML = `<div class="brief-head"><h2>${L('요약', 'Summary')}</h2><span class="stretch"></span>
    <button data-brief="close" class="icon" aria-label="${L('요약 닫기', 'Close summary')}" title="${L('요약 닫기', 'Close summary')}">${ic('close', 18)}</button></div><div class="brief-body"></div>`;
    draw();
    panel.querySelector('[data-brief="close"]').focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('#briefButton')) return display(panel.hidden);
    if (panel.hidden) return;
    if (e.target === shade) return display(false);
    const el = e.target.closest('#brief [data-brief]');
    if (!el) return;
    const [action, num] = el.dataset.brief.split(':'),
      i = Number(num);
    if (action === 'close') return display(false);
    // A room change can happen before the next animation frame.
    if (shown !== selection()) return draw();
    if (action === 'ask') return readText(L('요청 원문', 'Original request'), shown.ask);
    if (action === 'source' && shown.source)
      return readText(h(shown.filename || L('참고 자료', 'Reference material')), shown.source);
    if (shown === draft()) return;
    const r = shown;
    if (action === 'agents') {
      expanded = !expanded;
      return draw();
    }
    if (action === 'usage' && !archived(r) && !hideName(r)) return UsagePanel.openTurn(r.flowId);
    if (action === 'step') {
      const s = r.steps[i],
        a = r.answers[i];
      if (!s || !a) return;
      const name = hideName(r)
        ? L('답변 ', 'Answer ') + indexLetter(i)
        : models[s.model] + L(' · 추론 ', ' · Reasoning: ') + (effort(s) || L('기본', 'Default'));
      const content = [
        name + ' · ' + stateText[a.status],
        skillLabel(s.team, s.skill),
        s.why || s.reason,
        s.brief,
        a.error || a.text || a.message,
      ]
        .filter(Boolean)
        .join('\n\n');
      readText(h(teamName(s.team)), content);
    }
    if (action === 'result' && r.doc?.trim()) {
      if (archived(r))
        return readText(
          finalStep(r)?.web ? L('웹사이트 원문', 'Website source') : L('저장된 결과물', 'Saved result'),
          r.doc
        );
      if (ui.busy) return readText(L('저장된 결과물', 'Saved result'), r.doc);
      display(false);
      ui.focus = 'right';
      renderTool();
      renderRight();
    }
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (panel.hidden || composingKey(e) || document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        display(false);
      }
    },
    true
  );
  return { toggle, update };
})();
