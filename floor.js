'use strict';
// The plan, labels and job list all use the same task snapshot.
const FloorView = (() => {
  function label(id) {
    if (id === 'ceo') return 'CEO';
    // A new team can reuse an old name, never its history.
    return teamName(id) + (team(id)?.removed ? L(' · 제거됨', ' · Removed') : '');
  }
  const dialog = document.getElementById('building');
  const routeWork = new Map(),
    seen = new Map();
  const priority = { running: 0, manual: 1, error: 2, waiting: 3, done: 4, canceled: 5, skipped: 6 };
  const names = {
    running: L('진행 중', 'Running'),
    manual: L('직접 전달', 'Manual'),
    waiting: L('대기', 'Queued'),
    done: L('완료', 'Done'),
    error: L('오류', 'Error'),
    skipped: L('생략', 'Skipped'),
    canceled: L('중단', 'Stopped'),
  };
  let selected = '';
  const focusByTurn = new WeakMap();
  function activity(mode) {
    const jobs = [];
    for (const t of db.items) {
      if (t.archive) continue;
      const r = inProgress.get(t.id) || t.turns.find(unresolved);
      if (r && r.mode !== 'archive') jobs.push({ t, r });
    }
    if (dialog.open) {
      // The CEO may move a provisional task into a matching room. A single
      // turn can only have one owner, even if its old room still exists.
      for (const [t, r] of seen)
        if (t.archive || r.mode === 'archive' || !db.items.includes(t) || !t.turns.includes(r))
          seen.delete(t);
      for (const { t, r } of jobs) seen.set(t, r);
      for (const [t, r] of seen) if (!jobs.some((job) => job.t === t)) jobs.push({ t, r });
    }
    const active = historyRow();
    const scoped =
      mode === 'inline'
        ? !current()?.archive && active && OfficePlan.isGraph(active)
          ? [{ t: current(), r: active }]
          : jobs.filter((j) => j.t === current())
        : jobs;
    for (const job of scoped) {
      const { r } = job;
      if (!OfficePlan.isGraph(r)) continue;
      const pick = focusByTurn.get(r);
      if (
        active === r &&
        r.steps[ui.pick] &&
        (ui.pick === pick || (!inProgress.has(job.t.id) && (ui.pick > 0 || r.mode === 'workflow')))
      )
        job.pick = ui.pick;
    }
    return scoped;
  }
  function state(jobs, id) {
    const list = [];
    for (const { t, r } of jobs)
      r.steps.forEach((s, i) => {
        if (s.team === id) list.push({ t, r, s, i, state: r.answers[i].status });
      });
    list.sort(
      (a, b) => priority[a.state] - priority[b.state] || (a.state === 'done' ? b.i - a.i : a.i - b.i)
    );
    return list;
  }
  function room(id, jobs, plan) {
    const list = state(jobs, id),
      first = list[0],
      active = first?.state || (id === 'ceo' && routeWork.size ? 'running' : 'idle');
    const status = names[active] || '';
    const task = first
      ? id !== 'ceo' && first.s.quick
        ? L('빠른 답변', 'Quick answer')
        : skillLabel(first.s.team, first.s.skill)
      : active === 'running'
        ? L('배정 검토', 'Routing review')
        : '';
    const desc =
      label(id) +
      ' · ' +
      (task ? task + ' · ' + status : id === 'ceo' ? L('업무 배정', 'Assign work') : team(id).role);
    const icon = id === 'ceo' ? 'astra' : id.startsWith('custom') ? 'team' : id;
    return {
      active,
      html: `<button type="button" class="bay bay-${h(active)}" style="--bay:${color[id] || '#ffcc79'};${OfficePlan.style(id, plan)}" data-bay="${h(id)}" aria-pressed="${id === selected}" title="${h(desc)}" aria-description="${h(desc)}">
   <span class="bay-name">${ic(icon, 16)}<span class="cut">${h(label(id))}</span>${status ? '<i></i>' : ''}</span>
   ${task ? `<span class="bay-task"><small>${h(status)}</small><span class="cut">${h(task)}${list.length > 1 ? ' +' + (list.length - 1) : ''}</span></span>` : ''}</button>`,
    };
  }
  function dispatchTrace({ t, r, pick }) {
    // Use the same incoming edges as the drawing. A ready team is labelled as
    // waiting, never as a completed handoff just because the CEO listed it.
    const links = new Map();
    const chosen =
      pick ??
      (r.answers.some((a) => a.status === 'running')
        ? null
        : r.answers.findLastIndex((a) => a.status === 'done'));
    r.steps.forEach((s, i) => {
      if (chosen == null ? r.answers[i]?.status !== 'running' : chosen !== i) return;
      const parents = OfficePlan.parents(r, i);
      if (!parents.length) return;
      const from = parents.map((n) => label(r.steps[n].team)).join(' + ');
      if (!links.has(from)) links.set(from, []);
      links.get(from).push(label(s.team));
    });
    const trace = [...links]
      .map(([from, to]) => `<span>${h(from)} ${ic('arrow', 14)} ${h(to.join(' + '))}</span>`)
      .join('');
    const chips = r.steps
      .map((s, i) => {
        const status = r.answers[i]?.status || 'waiting';
        const name = label(s.team),
          desc = [name, skillLabel(s.team, s.skill), names[status], s.brief].filter(Boolean).join(' · ');
        return `<button type="button" data-stage="${h(t.id)}" data-step="${i}" class="track-step bay-${h(status)}" aria-description="${h(desc)}" title="${h(desc)}" aria-pressed="${pick === i}">
    <i></i>${h(name)}${s.team === 'ceo' ? '<span class="cut">' + h(skillLabel(s.team, s.skill)) + '</span>' : ''}<small>${names[status]}</small></button>`;
      })
      .join('');
    return `<div class="floor-job graph-job"><b class="cut" title="${h(roomTitle(t))}">${h(roomTitle(t))}</b>
   ${trace ? '<div class="floor-transfers">' + trace + '</div>' : ''}
   <div class="floor-steps">${chips}</div></div>`;
  }
  function route({ t, r }) {
    const step = (s, i) =>
      `<button data-stage="${h(t.id)}" data-step="${i}" class="track-step bay-${h(r.answers[i].status)}" title="${h(skillLabel(s.team, s.skill))}"><i></i>${s.quick ? L('빠른 답변', 'Quick answer') : h(label(s.team))} <small>${names[r.answers[i].status]}</small></button>`;
    const link = ic('arrow', 14);
    return `<div class="floor-job"><b class="cut" title="${h(roomTitle(t))}">${h(roomTitle(t))}</b><div>${r.steps.map((s, i) => (i ? (i === 1 && (isCompare(r) || r.steps[0].join) ? '<span>+</span>' : link) : '') + step(s, i)).join('')}</div></div>`;
  }
  function snapshot(mode) {
    const jobs = activity(mode);
    const running = jobs.reduce(
      (n, j) => n + j.r.answers.filter((a) => a.status === 'running').length,
      mode === 'inline' ? 0 : routeWork.size
    );
    const manual = jobs.filter((j) => j.r.answers.some((a) => a.status === 'manual')).length;
    const waiting = jobs.filter((j) => j.r.awaiting).length;
    const graph = jobs.length === 1 && OfficePlan.isGraph(jobs[0].r) ? jobs[0].r : null;
    const chips = [
      running && L('진행 중 ' + running, running + ' running'),
      manual && L('직접 전달 ' + manual, manual + ' manual'),
      waiting &&
        L('승인 대기 ' + waiting, waiting === 1 ? 'Awaiting approval' : waiting + ' awaiting approval'),
    ].filter(Boolean);
    if (graph) {
      const teams = new Set(graph.steps.map((s) => s.team).filter((id) => id !== 'ceo')).size;
      const done = graph.answers.filter((a) => a.status === 'done').length;
      if (teams) chips.unshift(teams + L('팀', teams === 1 ? ' team' : ' teams'));
      if (done)
        chips.push(L('완료 ' + done + '/' + graph.steps.length, done + '/' + graph.steps.length + ' done'));
      if (graph.answers.some((a) => a.status === 'error')) chips.push(L('오류', 'Error'));
    }
    const status = chips.join(' · ') || (jobs.length ? L('업무 기록', 'History') : L('대기 중', 'Idle'));
    // Live steps take precedence if several open runs and a historical run
    // together reference more than the six available custom desks.
    const participants = jobs.flatMap(({ r, pick }) =>
      r.steps.map((s, i) => ({
        id: s.team,
        rank: Math.min(priority[r.answers[i]?.status] ?? 7, pick === i ? 0.5 : 7),
      }))
    );
    const plan = OfficePlan.layout(
      Planner.teams,
      participants.sort((a, b) => a.rank - b.rank).map((s) => s.id)
    );
    if (selected && !plan.ids.includes(selected)) selected = '';
    const rooms = Object.fromEntries(plan.ids.map((id) => [id, room(id, jobs, plan)]));
    const links = selected ? state(jobs, selected) : [];
    const member = selected && selected !== 'ceo' ? team(selected) : null;
    const role = member?.removed
      ? L('제거한 부서의 이전 업무예요.', 'This work belongs to a removed team.')
      : member?.role;
    const detail = selected
      ? `<div class="floor-info"><strong>${h(label(selected))}</strong><span>${selected === 'ceo' ? L('요청을 받아 채팅방과 담당 팀을 정해요.', 'The CEO assigns the request to a room and selects the teams.') : h(role)}</span>
   ${member && !member.removed && !ui.busy ? `<button data-library="${h(selected)}">${L('업무 지침', 'Instructions')} ${ic('right', 13)}</button>` : ''}
   <button data-unselect aria-label="${L('선택 해제', 'Clear selection')}">${ic('close', 15)}</button></div>`
      : '';
    const relevant = links.length ? jobs.filter((j) => links.some((x) => x.r === j.r)) : jobs;
    const heading = `<i class="dot ${running ? 'running' : manual || waiting ? 'warn' : ''}"></i>${status}`;
    const layer = OfficePlan.overlay(rooms, jobs, plan);
    const details =
      detail + relevant.map((j) => (OfficePlan.isGraph(j.r) ? dispatchTrace(j) : route(j))).join('');
    return { heading, layer, rooms, details, plan };
  }
  const parts = new WeakMap();
  function mapView(mode, { layer, rooms, plan }) {
    return `<div class="office-map${plan.key ? ' has-studio' : ''}" data-studio="${plan.key}" data-rooms="${plan.ids.join(' ')}">${OfficePlan.draw(mode, layer, plan)}${plan.ids.map((id) => rooms[id].html).join('')}</div>`;
  }
  function view(mode) {
    const next = snapshot(mode);
    return `<section class="floor-view floor-${mode}" data-floor="${mode}"><div class="floor-inner">
   <div class="floor-heading"><strong>${L('사무실', 'Office')}</strong><span role="status">${next.heading}</span>
    ${mode === 'dialog' ? '<button class="icon" aria-label="' + L('사무실 닫기', 'Close office') + '" data-exit-floor>' + ic('close', 18) + '</button>' : mode === 'inline' ? btn('building', ic('expand', 16), 'icon', L('사무실 크게 보기', 'Expand office')) : ''}</div>
   ${mapView(mode, next)}
   <div class="floor-details">${next.details}</div>
  </div></section>`;
  }
  function update() {
    const root = dialog.open ? dialog : document;
    for (const panel of root.querySelectorAll('[data-floor]')) {
      const mode = panel.dataset.floor;
      if (mode === 'dialog' && !dialog.open) continue;
      const focus = panel.contains(document.activeElement) ? document.activeElement.dataset : null;
      const next = snapshot(mode),
        last = parts.get(panel);
      // Never replace the shell, furniture or unchanged indicators during model progress.
      if (last?.heading !== next.heading) panel.querySelector('.floor-heading span').innerHTML = next.heading;
      const map = panel.querySelector('.office-map');
      if (map.dataset.rooms !== next.plan.ids.join(' ')) {
        map.outerHTML = mapView(mode, next);
      } else {
        if (last?.layer !== next.layer) map.querySelector('.plan-live').innerHTML = next.layer;
        for (const id of next.plan.ids) {
          if (last?.rooms[id]?.html !== next.rooms[id].html)
            map.querySelector('[data-bay="' + id + '"]').outerHTML = next.rooms[id].html;
        }
      }
      if (last?.details !== next.details) panel.querySelector('.floor-details').innerHTML = next.details;
      parts.set(panel, next);
      const restore = focus?.bay
        ? panel.querySelector('[data-bay="' + focus.bay + '"]')
        : focus?.stage
          ? [...panel.querySelectorAll('[data-stage]')].find(
              (b) => b.dataset.stage === focus.stage && b.dataset.step === focus.step
            )
          : null;
      if (restore && restore !== document.activeElement) restore.focus({ preventScroll: true });
    }
  }
  function open() {
    selected = '';
    seen.clear();
    const r = historyRow();
    if (r && !ui.review && !current().archive && r.mode !== 'archive') seen.set(current(), r);
    dialog.showModal();
    dialog.innerHTML = view('dialog');
    dialog.querySelector('[data-exit-floor]').focus({ preventScroll: true });
  }
  function follow(t, r, i) {
    if (t.archive || r.mode === 'archive' || !r.steps[i] || !t.turns.includes(r)) return;
    if (dialog.open) dialog.close();
    selected = '';
    if (OfficePlan.isGraph(r)) focusByTurn.set(r, i);
    if (t !== current() || historyRow() !== r || ui.review) openTask(t, t.turns.indexOf(r));
    ui.pick = i;
    if (ui.focus === 'right' && !unresolved(r)) {
      ui.focus = '';
      renderTool();
    }
    renderFeed();
    const step = $('feed').querySelector('.stepinfo');
    if (step) step.scrollIntoView({ block: 'nearest' });
  }
  dialog.addEventListener('close', () => {
    selected = '';
    seen.clear();
    dialog.replaceChildren();
    update();
  });
  document.addEventListener('click', (event) => {
    if (event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        dialog.close();
      return;
    }
    const target = event.target.closest('[data-floor] button,[data-floor] .plan-hit');
    if (!target) return;
    const d = target.dataset,
      mode = target.closest('[data-floor]').dataset.floor;
    if (d.hop) {
      const job = activity(mode)[Number(d.hop)];
      if (job) follow(job.t, job.r, Number(d.step));
      return;
    }
    if ('exitFloor' in d) {
      dialog.close();
      return;
    }
    if ('unselect' in d) {
      selected = '';
      update();
      return;
    }
    if (d.library) {
      if (dialog.open) dialog.close();
      selected = '';
      directory(d.library);
      return;
    }
    if (d.bay) {
      const matches = state(activity(mode), d.bay);
      if (
        matches.length === 1 ||
        (matches.length && matches.every((x) => x.r === matches[0].r && OfficePlan.isGraph(x.r)))
      ) {
        const { t, r, i } = matches[0];
        follow(t, r, i);
        return;
      }
      const panel = target.closest('[data-floor]');
      selected = selected === d.bay ? '' : d.bay;
      update();
      if (selected) panel.querySelector('.floor-info')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (d.stage) {
      const entry = activity(mode).find((j) => j.t.id === d.stage);
      if (!entry) return;
      const { t, r } = entry,
        i = Number(d.step);
      follow(t, r, i);
    }
  });
  function record(e) {
    if (db.items.some((t) => t.archive && t.id === e.room)) return;
    if (!['총괄 · 주제 분류', 'Routing review', 'routing'].includes(e.team)) return;
    if (e.status === 'running') routeWork.set(e.id, e.room);
    else routeWork.delete(e.id);
    update();
  }
  return { home: () => view('home'), inline: () => view('inline'), open, update, record };
})();
