'use strict';

// The catalog edits local preferences. Only effective text is sent with a request.
// Built-in keys stay stable across edits and language changes.
const Skills = (() => {
  let query = '',
    filter = 'team',
    screen = 'view',
    focusGuide = '';
  const store = () => Planner.store;
  const bindings = (id, name) => store().community.filter((g) => g.team === id && g.skill === name);
  const labelOf = (g) => L(g.titleKo, g.titleEn);
  const disabled = (val) => (val ? ' disabled' : '');
  const button = (action, html, cls = 'sk-link', attrs = '') =>
    `<button type="button" data-skill-action="${h(action)}" class="${cls}" ${attrs}>${html}</button>`;
  const source = (g) => 'https://github.com/' + g.source + '/blob/' + g.ref + '/' + g.path;
  const count = (t) => t.skills.filter((s) => s.enabled).length;
  const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  function unavailable(step) {
    const info = team(step.team),
      row = info?.skills.find((x) => x.name === step.skill);
    if (info?.removed)
      return (
        teamName(step.team) +
        L(' 부서가 제거됐어요. 다른 부서로 변경해 주세요.', ' was removed. Choose another team.')
      );
    if (info && !info.powered)
      return (
        teamName(step.team) +
        L(
          ' 부서가 꺼져 있어요. 팀 관리에서 다시 켜거나 배정을 바꾸세요.',
          ' is off. Enable the team or change your plan.'
        )
      );
    if (row?.packageError)
      return (
        teamName(step.team) +
        L(
          '의 설치 스킬을 읽을 수 없어요. 스킬 관리에서 확인하거나 꺼 주세요.',
          ' has an unavailable installed skill. Check or disable it in Skills.'
        )
      );
    return (
      teamName(step.team) +
      ' · ' +
      skillLabel(step.team, step.skill) +
      L(
        '을 사용할 수 없어요. 스킬을 켜거나 배정을 변경하세요.',
        ' is unavailable. Enable the skill or change the plan.'
      )
    );
  }
  function repair(step) {
    const t = team(step.team),
      index = t?.skills.findIndex((s) => s.name === step.skill);
    return button(
      'open/' + (t?.id || 'design') + '/' + (index >= 0 ? index : 0),
      ic('settings', 15) + L('팀과 스킬 관리', 'Teams and skills'),
      'pl-btn sk-repair'
    );
  }
  function locked(change, writing = false) {
    if (!writing && globalThis.PlumLibrary?.busy) return L('스킬을 저장하는 중이에요.', 'Saving skills.');
    if (inProgress.size)
      return L(
        '실행이 끝나면 설정을 바꿀 수 있어요.',
        'Wait for running requests to finish before making changes.'
      );
    const target = change?.type === 'community' ? store().community.find((g) => g.id === change.id) : change;
    const id = target?.team || target?.id;
    if (
      id &&
      (change.type !== 'archive' || change.archived) &&
      change.type !== 'restore' &&
      !(change.type === 'power' && change.enabled) &&
      !(change.type === 'skill' && change.enabled) &&
      db.items.some(
        (t) =>
          !t.archive &&
          t.turns.some(
            (r) =>
              unresolved(r) &&
              r.steps.some(
                (s, i) =>
                  s.team === id &&
                  (!target.skill || s.skill === target.skill) &&
                  r.answers[i].status !== 'done'
              )
          )
      )
    )
      return L(
        '승인 또는 직접 전달을 기다리는 요청을 완료하거나 취소한 뒤 변경하세요.',
        'Finish or cancel pending approvals and manual handoffs to change settings.'
      );
    return storageLock ? storageNotice() : '';
  }
  function toggle(action, name, on, blocked = false) {
    return button(
      action,
      `<span></span><b>${on ? L('켬', 'On') : L('끔', 'Off')}</b>`,
      'sk-toggle',
      `role="switch" aria-checked="${on}" aria-label="${h(name)}"${disabled(blocked)}`
    );
  }
  function searchMatches() {
    const q = norm(query),
      rows = [];
    for (const t of Planner.teams) {
      if (t.removed) continue;
      if (!q && filter === 'team' && t.id !== dir) continue;
      t.skills.forEach((s, i) => {
        const guides = bindings(t.id, s.name);
        if (
          (filter === 'community' && !guides.length) ||
          (filter === 'personal' && !s.personal && !t.custom) ||
          (filter === 'off' && s.enabled) ||
          (filter === 'on' && !s.enabled)
        )
          return;
        const hit = guides.find((g) =>
          [g.titleKo, g.titleEn, g.en, g.ko, g.source, g.path].some((txt) => norm(txt).includes(q))
        );
        if (
          q &&
          !hit &&
          ![
            t.nameKo,
            t.nameEn,
            teamName(t.id),
            t.role,
            skillLabel(t.id, s.name),
            s.name,
            s.baseGuide,
            s.personal?.guide || '',
            ...PlumLibrary.matches(t.id, s.name).map((p) => p.name),
          ].some((txt) => norm(txt).includes(q))
        )
          return;
        rows.push({ team: t, index: i, skill: s, hit });
      });
    }
    return rows;
  }
  function resultList() {
    const rows = searchMatches(),
      global = !!query || filter !== 'team';
    return `<div class="sk-subhead"><b>${global ? L('전체 검색', 'All teams') : h(teamName(dir))}</b><span>${rows.length}</span></div>
      <div class="sk-results">${
        rows
          .map(({ team: t, index, skill: s, hit }) => {
            const selected = dir === t.id && dirSkill === index;
            const tags = [
              global ? h(teamName(t.id)) : '',
              hit ? h(labelOf(hit)) : '',
              s.personal ? L('내 지침', 'Personal') : '',
              ...PlumLibrary.matches(t.id, s.name).map((p) => h(p.name)),
            ].filter(Boolean);
            const content = `<i class="sk-state${s.enabled ? ' on' : ''}" aria-hidden="true"></i><span>${h(skillLabel(t.id, s.name))}${tags.length ? `<small>${tags.join(' · ')}</small>` : ''}</span>${selected ? ic('right', 13) : ''}`;
            const attr = `aria-pressed="${selected}" aria-description="${s.enabled ? L('켬', 'On') : L('끔', 'Off')}"`;
            return global
              ? button('pick/' + t.id + '/' + index, content, 'sk-result', attr)
              : btn('skill:' + index, content, 'sk-result', '', attr);
          })
          .join('') ||
        `<p class="sk-none">${L('일치하는 스킬이 없어요.', 'No matching skills.')}</p>${button('clear', L('필터 지우기', 'Clear filters'))}`
      }</div>`;
  }
  function sidebar() {
    const slots = store().state.custom.length;
    const removed = Planner.teams.filter((t) => t.removed && !t.custom);
    return `<div class="sk-teams">
       <div class="sk-subhead"><b>${L('부서', 'Teams')}</b>${Planner.teams.filter((t) => !t.removed).length}</div>
       <nav aria-label="${L('부서 선택', 'Choose team')}">${Planner.teams
         .filter((t) => !t.removed)
         .map((t) =>
           btn(
             'team:' + t.id,
             stamp(t.id, 16) +
               `<span class="cut">${h(teamName(t.id))}</span><small>${t.archived ? L('보관', 'Archived') : !t.powered ? L('꺼짐', 'Off') : count(t) + '/' + t.skills.length}</small>`,
             'teamrow' + (dir === t.id ? ' current' : '') + (!t.powered || t.archived ? ' sk-muted' : ''),
             teamName(t.id),
             `aria-pressed="${dir === t.id}"`
           )
         )
         .join('')}</nav>
       ${removed.length ? button('showRemoved', ic('undo', 14) + L('제거한 기본 팀', 'Removed teams') + ' <small>' + removed.length + '</small>', 'sk-add sk-removed') : ''}
        ${button('add', ic('plus', 15) + L('부서 추가', 'Add team') + '<small>' + slots + '/6</small>', 'sk-add', disabled(slots >= 6))}
       </div>`;
  }
  function bar() {
    const ph = L('팀, 스킬, 지침 내용, 출처 검색', 'Search teams, skills, text or sources');
    return `<div class="sk-bar"><label>${ic('search', 17)}<input type="search" id="skillQuery" autocomplete="off" value="${h(query)}" placeholder="${ph}" aria-label="${ph}"></label>
    <select id="skillFilter" aria-label="${L('스킬 필터', 'Skill filter')}">${[
      ['team', L('부서별 보기', 'By team')],
      ['all', L('모든 스킬', 'All skills')],
      ['community', L('내장 참고 지침', 'Built-in guides')],
      ['personal', L('직접 작성', 'My guides')],
      ['on', L('켠 스킬', 'Enabled')],
      ['off', L('끈 스킬', 'Disabled')],
    ]
      .map(([id, label]) => opt(id, label, filter))
      .join('')}</select>
     ${button('community', ic('stack', 15) + L('내장 참고 지침', 'Built-in guides') + ' <strong>' + store().community.filter((g) => g.enabled && Planner.enabled(g.team, g.skill)).length + '/' + store().community.length + '</strong>', 'sk-tag', `aria-pressed="${filter === 'community'}"`)}
     ${button('library', ic('plus', 15) + L('스킬 설치 · 관리', 'Install & manage') + ' <strong>' + PlumLibrary.list().length + '</strong>', 'sk-tag sk-library')}
     </div>`;
  }
  function communityRow(g, active) {
    return `<section class="sk-addon" id="guide-${g.id}">
      <div class="sk-line"><h4>${h(labelOf(g))}</h4>${g.recommended ? ' <small>' + L('추천', 'Default') + '</small>' : ''}<span class="stretch"></span>
      ${toggle('extra/' + g.id, labelOf(g), g.enabled, !active)}</div>
      <p>${h(g[LANG])}</p>
      <div class="sk-meta"><code title="${h(g.path)}">${h(g.source)} · ${g.ref.slice(0, 7)}</code>
       ${button('source/' + g.id, ic('copy', 13) + L('원문 주소', 'Source URL'), 'sk-link', `aria-label="${h(labelOf(g))} · ${L('원문 주소 복사', 'Copy source URL')}"`)}</div>
      </section>`;
  }
  function detail(t, s) {
    const label = skillLabel(t.id, s.name);
    if (t.removed)
      return `<div class="sk-team-title"><h2>${L('제거한 팀', 'Removed team')} · ${h(teamName(t.id))}</h2></div><p>${L('기존 기록은 유지돼요. 저장한 배정을 다시 쓰려면 편집에서 다른 팀으로 바꾸세요.', 'Past work is intact. To run a saved workflow, edit it and choose another team.')}</p>${t.custom ? '' : button('restoreBase/' + t.id, L('기본 설정으로 복원', 'Restore defaults'), 'pl-btn')}`;
    const additions = bindings(t.id, s.name),
      note = s.personal;
    return `<div class="sk-team-title">${stamp(dir, 21)}<h2>${h(teamName(dir))}</h2>${t.archived ? '<small>' + L('보관됨', 'Archived') + '</small>' : ''}
      <span class="stretch"></span>${t.archived ? '' : '<div class="sk-line sk-team-power">' + h(L('팀 사용', 'Team')) + toggle('power', teamName(t.id) + L(' 사용', ' enabled'), t.powered) + '</div>'}${button('edit', ic('edit', 14) + L('부서 편집', 'Edit team'))}</div>
      <p class="sk-role">${h(t.role)}</p>
      ${!t.powered ? `<p class="sk-pause">${L('배정을 중지했어요. 팀을 다시 켜면 기존 업무와 스킬 설정이 돌아와요.', 'Routing is paused. Turning the team on restores its assignments and skill settings.')}</p>` : ''}
      <div class="sk-info">
        <div class="sk-line"><h3>${h(label)}</h3><span class="stretch"></span>
          ${t.archived ? button('restore', ic('undo', 15) + L('복원', 'Restore')) : toggle('skill', label, s.selected, !t.powered)}</div>
        ${s.enabled || !t.powered ? '' : `<p class="sk-pause">${s.packageError ? h(unavailable({ team: t.id, skill: s.name })) : L('이 스킬과 연결된 지침은 배정에서 제외돼요.', 'This skill and its guides are excluded from routing.')}</p>`}
        <p>${h(s.baseGuide)}</p>
        <h5>${L('연결한 스킬', 'Linked skills')}${button('install', ic('plus', 14) + L('추가', 'Add'))}</h5>
        ${
          PlumLibrary.matches(t.id, s.name)
            .map((p) =>
              button(
                'package/' + p.id,
                ic('book', 14) +
                  '<b>' +
                  h(p.name) +
                  '</b><span class="stretch"></span>' +
                  (!p.enabled
                    ? L('끔', 'Off')
                    : s.packageError
                      ? L('확인 필요', 'Check')
                      : s.enabled
                        ? L('적용 중', 'Active')
                        : L('일시 중지', 'Paused')) +
                  ic('right', 13),
                'sk-bound'
              )
            )
            .join('') ||
          button(
            'install',
            ic('plus', 14) +
              L('GitHub 명령·주소 또는 SKILL.md 불러오기', 'Import a GitHub command, link or SKILL.md'),
            'sk-bound sk-empty'
          )
        }
        ${
          additions.length
            ? `<h5>${L('내장 참고 지침', 'Built-in guides')}<span>${L('원문에서 요약한 문구예요.', 'Short summaries of reviewed guides.')}</span></h5>
        ${additions.map((g) => communityRow(g, s.enabled)).join('')}`
            : ''
        }
        ${
          t.custom
            ? ''
            : `<h5>${L('내 지침', 'Personal guide')}
        ${button('personal', ic(note ? 'edit' : 'plus', 14) + (note ? L('편집', 'Edit') : L('직접 추가', 'Add guide')))}</h5>
        ${note ? `<section class="sk-addon"><div class="sk-line"><b>${L('추가 지시', 'Additional instructions')}</b><span class="stretch"></span>${toggle('note', L('내 지침', 'Personal guide'), note.enabled, !s.enabled)}</div><p>${h(note.guide)}</p></section>` : ''}`
        }
        ${s.enabled ? `<details class="sk-effective"><summary>${L('모델에 전달할 지침', 'Effective instructions')}</summary><p>${h(s.guide)}</p></details>` : ''}
      </div>`;
  }
  function form(t, s) {
    if (screen === 'removed')
      return `<div class="sk-editor"><h2>${L('제거한 기본 팀', 'Removed teams')}</h2><p>${L('기본 설정으로 다시 추가해요. 삭제한 개인 지침과 외부 스킬 연결은 복원되지 않아요.', 'Restore a team with its original settings. Personal notes and skill links stay deleted.')}</p>${Planner.teams
        .filter((x) => x.removed && !x.custom)
        .map((x) =>
          button(
            'restoreBase/' + x.id,
            stamp(x.id) +
              h(teamName(x.id)) +
              '<span class="stretch"></span>' +
              ic('undo', 15) +
              L('복원', 'Restore'),
            'sk-bound'
          )
        )
        .join('')}</div>`;
    const adding = screen === 'add',
      personal = screen === 'personal',
      custom = adding || t.custom;
    const header = adding
      ? L('부서 추가', 'Add team')
      : personal
        ? L('내 지침 편집', 'Personal guide')
        : L('부서 편집', 'Edit team');
    return `<div class="sk-editor">
     <div class="sk-team-title">${adding ? ic('team', 20) : stamp(dir, 21)}<h2>${header}</h2>${personal ? '' : '<span class="tag blue">' + L('시험 기능', 'Beta') + '</span>'}</div>
     <p>${personal ? h(teamName(dir) + ' · ' + skillLabel(dir, s.name)) : L('부서명과 역할을 CEO 배정에 사용해요. 추가 부서는 전담 스킬 한 개로 시작해요.', 'The CEO uses team names and roles for routing. Each added team starts with one skill.')}</p>
     ${
       personal
         ? ''
         : `<label>${L('부서명', 'Team name')} <small>${L('최대 20자', 'Up to 20 characters')}</small>
       <input id="skillName" maxlength="20" value="${h(adding ? '' : t.name)}" autocomplete="off"></label>
       <label>${L('담당 역할', 'Role')} <small>${L('최대 120자', 'Up to 120 characters')}</small>
       <input id="skillRole" maxlength="120" value="${h(adding ? '' : t.role)}" autocomplete="off"></label>`
     }
     ${
       personal || custom
         ? `<label>${L('모델에 보낼 지침', 'Instructions for the model')} <small>${L('최대 800자', 'Up to 800 characters')}</small>
       <textarea id="skillGuide" maxlength="800" placeholder="${L('원하는 작업 방식이나 확인 기준을 적거나 붙여 넣으세요.', 'Type or paste a method or checklist.')}">${h(adding ? '' : personal ? s.personal?.guide || '' : s.baseGuide)}</textarea></label>`
         : ''
     }
      <p>${L('이 기기에 저장하고 해당 업무에만 문구를 덧붙여요. 실행 파일이나 계정 정보는 넣지 마세요.', 'Saved on this device. Relevant text goes into model prompts. Keep scripts and credentials out.')}</p>
      <div class="sk-controls">
       ${
         personal
           ? s.personal
             ? button('remove', ic('trash', 14) + L('지침 삭제', 'Delete guide'), 'sk-link danger')
             : ''
           : adding
             ? `<small>${store().state.custom.length}/6 · ${L('보관 부서 포함', 'Including archived')}</small>`
             : t.custom
               ? t.archived
                 ? button('restore', ic('undo', 14) + L('복원', 'Restore'))
                 : button('archive', ic('folder', 14) + L('보관', 'Archive'))
               : button('reset', ic('undo', 14) + L('이 부서 초기화', 'Reset team'))
       }
        ${!adding && !personal ? button('deleteTeam', ic('trash', 14) + L('팀 제거', 'Remove team'), 'sk-link danger') : ''}
      </div></div>`;
  }

  function feedback(message, error = false) {
    const out = $('skillStatus');
    if (!out) return;
    out.classList.toggle('danger', error);
    out.textContent = message;
  }
  function show(restore = '', msg = '', offset = 0) {
    const t = team(dir),
      s = t.skills[dirSkill];
    const edit = screen !== 'view';
    const newDialog = !modal.open || !modal.classList.contains('catalog');
    const side = modal.querySelector('.sk-teams nav')?.scrollTop || 0;
    const oldList = modal.querySelector('.sk-results')?.scrollTop || 0;
    const title = L('팀과 스킬 관리', 'Teams and skills');
    const status = msg || locked() || L('이 기기에 저장 · 모델 호출 없음', 'Saved locally · No model call');
    const footer =
      `<span id="skillStatus" role="status">${h(status)}</span>` +
      (screen === 'removed'
        ? button('cancel', L('돌아가기', 'Back'), 'pl-btn')
        : edit
          ? button('cancel', L('취소', 'Cancel'), 'pl-btn') +
            button('save', L('저장', 'Save'), 'pl-btn pl-action')
          : btn(
              'pin',
              ic('pin', 15) + h(L(skillLabel(t.id, s.name) + ' 적용', 'Use ' + skillLabel(t.id, s.name))),
              'pl-btn pl-action',
              '',
              disabled(!s.enabled)
            ));
    popup(
      title,
      `${bar()}${sidebar()}<div id="skillList">${resultList()}</div>
      <div class="teamInfo">${edit ? form(t, s) : detail(t, s)}</div>`,
      footer,
      'catalog' + (edit ? ' sk-edit' : '')
    );
    const nav = modal.querySelector('.sk-teams nav'),
      list = modal.querySelector('.sk-results');
    if (edit) {
      for (const el of modal.querySelectorAll('.sk-bar,.sk-teams,#skillList')) el.inert = true;
    }
    if (!newDialog) {
      nav.scrollTop = side;
      list.scrollTop = oldList;
    }
    nav.querySelector('.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const detailPane = modal.querySelector('.teamInfo');
    detailPane.scrollTop = offset;
    const target = restore ? modal.querySelector(restore) : null;
    if (target) target.focus({ preventScroll: true });
    else if (edit) ($('skillName') || $('skillGuide') || modal.querySelector('.teamInfo button'))?.focus();
    else if (newDialog && innerWidth > 700) $('skillQuery').focus({ preventScroll: true });
    else modal.querySelector('.sk-result[aria-pressed="true"]')?.focus({ preventScroll: true });
    if (focusGuide) {
      $('guide-' + focusGuide)?.scrollIntoView({ block: 'nearest' });
      focusGuide = '';
    }
  }
  function open(id, skill = 0) {
    dir = team(id) ? id : Planner.teams.find((t) => !t.removed)?.id || 'design';
    dirSkill = team(dir).skills[skill] ? skill : 0;
    filter = 'team';
    query = '';
    screen = 'view';
    show();
  }
  const errors = () => ({
    name: L(
      '이름은 20자까지, 글자·숫자·공백 및 & · - 만 쓸 수 있어요.',
      'Use up to 20 letters, numbers, spaces or & · - for a name.'
    ),
    role: L('역할을 120자 이내 한 줄로 입력하세요.', 'Enter a one-line role of up to 120 characters.'),
    guide: L(
      '지침은 비워 둘 수 없어요. 800자 이내로 입력하세요.',
      'Enter a nonempty guide of up to 800 characters.'
    ),
    duplicate: L(
      '이미 쓰는 부서명이에요. 다른 이름을 입력하세요.',
      'That name is already in use. Try a different one.'
    ),
    limit: L('추가 부서는 보관한 부서까지 6개예요.', 'You can add six teams, including archived teams.'),
  });
  function commit(change, focus = '') {
    const block = locked(change);
    if (block) return feedback(block, true);
    let next;
    try {
      next = store().change(change);
    } catch (e) {
      feedback(errors()[e.message] || L('입력한 내용을 확인하세요.', 'Check the fields.'), true);
      $(e.message === 'guide' ? 'skillGuide' : e.message === 'role' ? 'skillRole' : 'skillName')?.focus();
      return;
    }
    const offset = screen === 'view' ? modal.querySelector('.teamInfo').scrollTop : 0;
    // Persist first so a quota error or another window cannot silently change
    // routing in memory. Never rewrite completed turns to match the new roster.
    try {
      const updated = { ...db, skillSettings: next.state };
      if (change.type === 'remove') {
        updated.prefs = { ...db.prefs };
        delete updated.prefs[change.id];
        updated.favorites = Object.fromEntries(
          Object.entries(db.favorites || {}).filter(([k]) => !k.startsWith(change.id + '/'))
        );
        updated.packages = PlumLibrary.unlink(change.id);
      }
      persist(updated);
      Object.assign(db, updated);
      PlumLibrary.configure(db.packages);
    } catch {
      ui.problem = true;
      statusLine();
      feedback(storageNotice(), true);
      return;
    }
    if (change.type === 'add') {
      dir = next.state.custom.at(-1).id;
      dirSkill = 0;
      filter = 'team';
      query = '';
    }
    if (change.type === 'remove' || change.type === 'restore') {
      dir = change.type === 'restore' ? change.id : next.teams.find((t) => !t.removed)?.id || 'design';
      query = '';
      filter = 'team';
      dirSkill = 0;
    }
    Planner.configure(next.state);
    ui.problem = false;
    screen = 'view';
    render();
    show(focus, L('이 기기에 저장했어요.', 'Saved on this device.'), offset);
  }
  function updateResults() {
    $('skillList').innerHTML = resultList();
    modal
      .querySelector('[data-skill-action="community"]')
      .setAttribute('aria-pressed', String(filter === 'community'));
    modal.querySelector('.sk-results').scrollTop = 0;
  }
  function active() {
    return $('dialog')?.open && $('dialog').classList.contains('catalog');
  }
  document.addEventListener('input', (e) => {
    if (active() && e.target.id === 'skillQuery') {
      query = e.target.value.trim();
      updateResults();
    }
  });
  document.addEventListener('change', (e) => {
    if (active() && e.target.id === 'skillFilter') {
      filter = e.target.value;
      updateResults();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (
      active() &&
      e.target.id === 'skillQuery' &&
      !composingKey(e) &&
      ['Enter', 'ArrowDown'].includes(e.key)
    ) {
      e.preventDefault();
      const first = modal.querySelector('.sk-result');
      if (e.key === 'Enter') first?.click();
      else first?.focus();
    }
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-skill-action]');
    if (!b || b.disabled) return;
    const [action, key, index] = b.dataset.skillAction.split('/');
    if (action === 'open') return open(key, Number(index));
    if (!active() || !modal.contains(b)) return;
    const t = team(dir),
      s = t.skills[dirSkill];
    const personal = { type: 'personal', team: dir, skill: s.name };
    const focus = '[data-skill-action="' + b.dataset.skillAction + '"]';
    switch (action) {
      case 'install':
      case 'library':
      case 'package':
        return SkillManager.open(dir, s.name, action, key);
      case 'power':
        return commit({ type: 'power', id: dir, enabled: !t.powered }, focus);
      case 'showRemoved':
        screen = 'removed';
        return show();
      case 'restoreBase':
        return commit({ type: 'restore', id: key });
      case 'deleteTeam':
        if (confirm(hPlainDelete(t))) commit({ type: 'remove', id: dir });
        return;
      case 'pick':
        dir = key;
        dirSkill = Number(index);
        focusGuide =
          searchMatches().find((row) => row.team.id === key && row.index === dirSkill)?.hit?.id || '';
        show(focus);
        break;
      case 'community':
      case 'clear':
        query = '';
        filter = action === 'clear' || filter === 'community' ? 'team' : 'community';
        $('skillQuery').value = '';
        $('skillFilter').value = filter;
        updateResults();
        $('skillQuery').focus();
        break;
      case 'skill':
        commit({ type: 'skill', team: dir, skill: s.name, enabled: !s.selected }, focus);
        break;
      case 'extra': {
        const g = bindings(dir, s.name).find((g) => g.id === key);
        if (g && s.enabled) commit({ type: 'community', id: g.id, enabled: !g.enabled }, focus);
        break;
      }
      case 'source': {
        const g = bindings(dir, s.name).find((g) => g.id === key);
        if (g) {
          const url = source(g);
          if (await writeClipboard(url)) {
            if (b.isConnected) b.textContent = L('복사됨', 'Copied');
          } else if (b.isConnected) readText(L('원문 주소', 'Source URL'), url);
        }
        break;
      }
      case 'note':
        if (s.enabled && s.personal)
          commit({ ...personal, guide: s.personal.guide, enabled: !s.personal.enabled }, focus);
        break;
      case 'edit':
      case 'personal':
      case 'add':
        screen = action;
        show();
        break;
      case 'cancel': {
        const prev = screen;
        screen = 'view';
        show('[data-skill-action="' + prev + '"]');
        break;
      }
      case 'archive':
      case 'restore':
        commit({ type: 'archive', id: dir, archived: action === 'archive' });
        break;
      case 'reset':
        if (
          confirm(
            L(
              '이 부서의 이름과 역할, 스킬 설정을 초기화하고 직접 쓴 지침을 지울까요?',
              'Restore this team’s name, role and skills and delete its personal guides?'
            )
          )
        )
          commit({ type: 'reset', id: dir });
        break;
      case 'remove':
        if (confirm(L('이 스킬에 직접 쓴 지침을 지울까요?', 'Delete this personal guide?')))
          commit({ ...personal, guide: '' });
        break;
      case 'save':
        if (screen === 'personal')
          commit({ ...personal, guide: $('skillGuide').value || ' ', enabled: s.personal?.enabled ?? true });
        else if (screen === 'add' || screen === 'edit')
          commit({
            type: screen === 'add' ? 'add' : 'team',
            id: dir,
            name: $('skillName').value,
            role: $('skillRole').value,
            guide: $('skillGuide')?.value,
          });
        break;
    }
  });
  function hPlainDelete(t) {
    const reason = t.custom
      ? L(
          '직접 추가한 팀과 지침이 삭제되고 한 자리가 비어요.',
          'This deletes the custom team and its guide, freeing one slot.'
        )
      : L(
          '기본 팀은 나중에 초기 설정으로 복원할 수 있어요.',
          'You can restore the built-in team later with default settings.'
        );
    return (
      L(teamName(t.id) + '을 제거할까요?', 'Remove ' + teamName(t.id) + '?') +
      '\n\n' +
      reason +
      '\n' +
      L(
        '개인 지침, 스킬 연결과 고정 모델을 지워요. 설치 파일과 이전 대화는 유지돼요. 저장 배정에서 이 팀은 사용할 수 없어요.',
        'Personal guides, skill links and pinned models are removed. Installed files and past chats stay. Saved workflows using this team will need attention.'
      )
    );
  }
  function linked(step) {
    const s = team(step.team)?.skills.find((x) => x.name === step.skill);
    if (!s?.packages?.length || !s.enabled) return '';
    const extra = L(
      s.extraChars.toLocaleString(LOCALE) + '자 추가',
      s.extraChars.toLocaleString(LOCALE) + ' extra chars'
    );
    return `<div class="sk-indicator">${ic('book', 14)}<span>${h(s.packages.join(' · '))}</span><small>${extra}</small></div>`;
  }
  return {
    open,
    repair,
    unavailable,
    locked,
    linked,
    refresh() {
      if (active() && screen === 'view') show();
    },
  };
})();
