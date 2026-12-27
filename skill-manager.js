'use strict';

// The picker always uses the inspected candidate object. No pasted command,
// file name, Markdown or repository response is evaluated as code or HTML.
const SkillManager = (() => {
  const lib = PlumLibrary,
    sources = PlumSkillSources;
  let state,
    request,
    serial = 0;
  const active = () => !!state && modal.open && modal.classList.contains('packages');
  const disabled = (off) => (off ? ' disabled' : '');
  const btn = (action, label, cls = 'pk-button', attrs = '') =>
    `<button type="button" data-pkg="${h(action)}" class="${cls}" ${attrs}>${label}</button>`;
  const fmt = (n) => n.toLocaleString(LOCALE);
  const bytes = (n) =>
    n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1048576).toFixed(2) + ' MiB';
  const summary = (p) => fmt(p.count) + L('개 파일', ' files') + ' · ' + bytes(p.bytes);
  const pathLabel = (s) => (s.type === 'local' ? s.path.replace(/^selection-\d+\//, '') : s.path);
  const origin = (s) => (s?.type === 'github' ? s.owner + '/' + s.repo : L('내 기기', 'Local'));
  const teamOptions = () => Planner.teams.filter((t) => !t.removed && !t.archived);
  const off = (t) => t.powered === false || t.archived;
  const scope = (t) =>
    teamName(t.team) + (t.skill ? ' / ' + skillLabel(t.team, t.skill) : L(' 전체', ' · All'));
  const issue = (code) =>
    ({
      input: L(
        '공개 GitHub 주소, 작성자/저장소 또는 skills add 명령 한 줄을 넣으세요. 다른 명령과 옵션은 실행할 수 없어요.',
        'Use a public GitHub URL, owner/repo or one skills add command. Other shell commands and options are unsupported.'
      ),
      empty: L('SKILL.md가 있는 폴더나 파일을 선택하세요.', 'Pick a SKILL.md file or its folder.'),
      missing: L(
        '스킬을 찾지 못했어요. 공개 저장소, 경로와 --skill 이름을 확인하세요.',
        'No matching skill. Check the public repository, path and --skill name.'
      ),
      format: L(
        'SKILL.md 첫 부분에 name과 description이 필요하고 본문은 UTF-8 텍스트여야 해요.',
        'SKILL.md needs a name and description in its front matter and a UTF-8 body.'
      ),
      network: L(
        'GitHub에 연결하지 못했어요. 다시 시도하거나 내려받은 폴더를 여세요.',
        'Could not reach GitHub. Try again or open a downloaded folder.'
      ),
      rate: L(
        'GitHub의 비로그인 요청 한도에 도달했거나 접근이 제한돼요. 나중에 다시 시도하거나 폴더를 여세요.',
        'GitHub limited this request. Try later or open a local folder.'
      ),
      path: L('안전하게 보관할 수 없는 파일 경로가 있어요.', 'A file path cannot be safely stored.'),
      duplicate: L(
        '같은 경로나 출처의 스킬이 겹쳐요. 하나씩 확인하세요.',
        'Duplicate paths or sources. Check them one at a time.'
      ),
      link: L(
        '바로가기나 심볼릭 링크가 포함된 스킬은 가져올 수 없어요.',
        'Linked files and submodules cannot be imported.'
      ),
      integrity: L(
        '선택한 버전과 파일이 일치하지 않아요. 다시 조회하세요.',
        'File check failed. Fetch the selected revision again.'
      ),
      limit: L(
        '저장소가 너무 크거나 스킬 한도를 넘었어요. 스킬당 128개, 총 4 MiB, 파일당 2 MiB, SKILL.md 256 KiB까지예요.',
        'Repository too large or skill limit reached. Up to 128 files, 4 MiB total, 2 MiB per file and 256 KiB for SKILL.md.'
      ),
      reference: L('선택한 참고 문서를 확인하세요.', 'Check the selected reference files.'),
      target: L(
        '연결할 팀과 업무를 선택하세요. 연결 없이 보관하려면 스킬을 꺼 주세요.',
        'Choose a team and assignment. Turn the skill off to store it without links.'
      ),
      overlap: L(
        '같은 업무가 겹쳐요. 팀 전체 또는 개별 업무 중 하나를 선택하세요.',
        'A team-wide link overlaps another link. Choose either all or specific assignments.'
      ),
      length: L(
        '같은 업무에 연결된 지침이 합계 40,000자를 넘어요. 참고 문서를 줄이거나 스킬을 끄고 보관하세요.',
        'Combined skill text exceeds 40,000 characters for this assignment. Remove references or store this skill switched off.'
      ),
      database: L(
        '이 창에서 파일 저장소를 사용할 수 없어요. 저장 공간과 브라우저 권한을 확인하세요.',
        'Skill file storage is unavailable. Check free space and browser settings.'
      ),
      conflict: L(
        '다른 창에서 설정이 바뀌었어요. 새로 열어 확인하세요.',
        'Another window changed the settings. Reopen the app before editing.'
      ),
      timeout: L('응답이 늦어 요청을 멈췄어요. 다시 조회해 주세요.', 'Request timed out. Try again.'),
      manifest: L('스킬 정보를 다시 확인하세요.', 'Check the skill details.'),
      busy: L('저장 중이에요. 잠시만 기다려 주세요.', 'Saving. Please wait.'),
      update: L(
        '새 버전에서 기존 경로를 찾지 못했어요. 설치된 파일은 유지돼요.',
        'This path is missing from the new revision. Your installed copy is unchanged.'
      ),
    })[code] ||
    L('작업을 마치지 못했어요. 다시 시도하세요.', 'Could not complete the operation. Please try again.');
  function status(message, bad = false) {
    const el = $('pkStatus');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('danger', bad);
  }
  function stop() {
    request?.abort();
    request = null;
    serial++;
  }
  function close() {
    stop();
    state = null;
  }
  function isDirty() {
    return state?.dirty && !state.waiting;
  }
  function canLeave() {
    return (
      !state?.saving &&
      (!isDirty() || confirm(L('저장하지 않은 스킬 설정을 버릴까요?', 'Discard unsaved skill changes?')))
    );
  }
  function installBar() {
    const ask = L('설치 명령 또는 GitHub 주소', 'Install command or GitHub URL');
    return `<div class="pk-find">
      ${btn('back', ic('team') + L('팀 관리', 'Teams'), 'pk-button pk-back')}
      <label>${ic('terminal', 18)}<input id="pkCommand" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="2048" placeholder="${ask}" aria-label="${ask}" value="${h(state.query)}"></label>
      ${btn('find', ic('search') + L('조회', 'Find'), 'pl-btn pl-action', disabled(state.saving))}
      ${btn('folder', ic('folder') + L('폴더', 'Folder'), 'pk-button', disabled(state.saving))}
      ${btn('file', ic('file') + 'SKILL.md', 'pk-button', disabled(state.saving))}
      <input type="file" webkitdirectory multiple hidden id="pkFolder" aria-label="${L('스킬 폴더', 'Skill folder')}">
      <input type="file" multiple hidden id="pkFile" accept=".md" aria-label="SKILL.md">
    </div>`;
  }
  function rail() {
    const found = state.view === 'found';
    return `<aside class="pk-rail">
      <div class="pk-tabs">
       ${btn('installed', L('설치됨', 'Installed') + ' <b>' + lib.list().length + '</b>', 'pk-tab', `aria-pressed="${!found}"`)}
       ${btn('found', L('검색 결과', 'Found') + ' <b>' + state.list.length + '</b>', 'pk-tab', `aria-pressed="${found}"` + disabled(!state.list.length))}
      </div>
      <div class="pk-filter"><label>${ic('search', 15)}<input id="pkFilter" type="search" value="${h(state.filter)}" placeholder="${L('이름, 경로, 팀 검색', 'Filter by name, path or team')}" aria-label="${L('스킬 목록 검색', 'Filter skills')}"></label></div>
      <div id="pkRows">${rows()}</div>
    </aside>`;
  }
  function rows() {
    const found = state.view === 'found',
      list = found ? state.list : lib.list();
    const q = state.filter.trim().normalize('NFKC').toLowerCase();
    return (
      list
        .map((p, i) => {
          const s = found ? p : p.source;
          const teams = p.targets?.map(scope).join(', ') || '';
          if (
            q &&
            ![p.name, p.description, s.path, origin(s), teams]
              .join(' ')
              .normalize('NFKC')
              .toLowerCase()
              .includes(q)
          )
            return '';
          const current = found ? state.selected === i : state.prior === p;
          const match =
            found &&
            (s.type === 'github'
              ? lib.previous({ source: s })
              : lib
                  .list()
                  .some((x) => x.source.type === 'local' && x.name === p.name && x.source.path === s.path));
          const on =
            !found &&
            p.enabled &&
            p.targets.some((t) =>
              team(t.team)?.skills.some((x) => (!t.skill || x.name === t.skill) && x.enabled)
            );
          const tag = p.issue
            ? L('확인 필요', 'Check')
            : found
              ? match
                ? L('설치됨', 'Installed')
                : bytes(p.bytes)
              : !p.enabled
                ? L('끔', 'Off')
                : on
                  ? L('켬', 'On')
                  : L('중지', 'Paused');
          const detail = found ? pathLabel(s) : teams || origin(s);
          return btn(
            (found ? 'pick/' : 'show/') + i,
            `<span class="pk-sign${on ? ' is-on' : ''}">${ic(found ? 'file' : 'book')}</span>
         <span class="pk-names"><b dir="auto">${h(p.name)}</b><small title="${h(detail)}">${h(detail)}</small></span>
         <small class="${on ? 'pk-green' : p.issue ? 'danger' : ''}">${h(tag)}</small>`,
            'pk-row',
            `aria-pressed="${current}"` + disabled(state.saving)
          );
        })
        .join('') ||
      `<p class="pk-none">${q ? L('일치하는 항목이 없어요.', 'No matches.') : L('설치한 스킬이 없어요.', 'No installed skills.')}</p>`
    );
  }
  function welcome() {
    const found = state.view === 'found' && state.list.length;
    return `<section class="pk-welcome">
    <div class="pk-welcome-mark">${ic(found ? 'list' : 'terminal', 25)}</div>
    <h3>${found ? L('스킬을 선택하세요', 'Select a skill') : L('공유받은 명령을 붙여 넣으세요', 'Paste a shared install command')}</h3>
    ${
      found
        ? `<p>${h(origin(state.list[0]))} · ${fmt(state.list.length)}${L('개 발견', ' found')}</p>`
        : `<code>npx skills add &lt;owner&gt;/&lt;repo&gt; --skill &lt;name&gt;</code>
    <p>${L('공개 GitHub 주소, skills.sh 링크와 작성자/저장소 형식도 읽어요. 조회를 누르면 GitHub에서 파일을 확인해요.', 'You can also use a public GitHub URL, a skills.sh link or owner/repo. Find reads the files from GitHub.')}</p>`
    }
    <div class="pk-notes">
    <div>${ic('folder', 17)}<p>${L('이미 내려받았다면 폴더를 열어 참고 문서까지 함께 가져오세요. SKILL.md 하나만 선택해도 돼요.', 'Already downloaded it? Open its folder to keep companion files or choose a single SKILL.md.')}</p></div>
    <div>${ic('shield', 17)}<p>${L('이 앱 안에만 설치해요. 명령과 스크립트는 실행하지 않으며 -g, -a, -y 같은 옵션으로 다른 앱의 설정을 바꾸지 않아요.', 'Installs are local to Plum Office. Commands and scripts never run. Flags like -g, -a and -y do not affect other apps.')}</p></div>
    </div></section>`;
  }
  function meta(s) {
    const git = s.type === 'github';
    return `<div class="pk-origin">
      <span title="${h(pathLabel(s))}">${h(origin(s))} · ${h(pathLabel(s))}</span>
      ${git ? btn('source', ic('copy', 13) + h(s.sha.slice(0, 8)), 'pk-mini', `title="${h(s.sha)}" aria-label="${L('버전 고정 주소 복사', 'Copy pinned URL')}"`) + btn('command', ic('terminal', 14) + L('명령 복사', 'Copy command'), 'pk-mini') : ''}
     </div>`;
  }
  function detail() {
    const { prior: p, item, problem, waiting, writing } = state;
    if (waiting)
      return `<div class="pk-welcome"><p role="status">${h(waiting)}</p>${btn('stop', ic('stop') + L('중단', 'Stop'))}</div>`;
    if (problem && !p && !item)
      return `<div class="pk-welcome"><h3>${L('가져오지 못했어요', 'Import failed')}</h3><p class="danger">${h(problem)}</p>${btn('retry', ic('refresh') + L('다시 시도', 'Try again'))}</div>`;
    if (!p && !item) return welcome();
    const shown = item || p;
    const size = item
      ? { count: item.files.length, bytes: item.files.reduce((n, f) => n + f.data.length, 0) }
      : p;
    return `<div class="pk-detail">
      <div class="pk-heading"><h3 dir="auto">${h(shown.name)}</h3>
      ${p && !writing && p.source.type === 'github' ? btn('update', ic('refresh') + L('업데이트 확인', 'Check for updates'), 'pk-mini') : ''}
      ${p && !writing ? btn('delete', ic('trash', 14) + L('제거', 'Uninstall'), 'pk-mini danger') : ''}</div>
      ${meta(shown.source)}
      <p class="pk-description" dir="auto">${h(shown.description)}</p>
      ${
        p && writing
          ? `<div class="pk-update">${h(L('이전 버전을 교체해요. ', 'Replaces the installed copy. '))}${h(p.name)} ${h(p.source.sha.slice(0, 8))} → ${h(shown.source.sha.slice(0, 8) || shown.name)}
        ${btn('cancelUpdate', L('기존 버전 유지', 'Keep installed'), 'pk-mini')}</div>`
          : ''
      }
      ${problem ? `<p class="danger">${h(problem)}</p>` : ''}
      ${
        item
          ? `<section class="pk-files" aria-label="${L('파일과 지침', 'Files and prompt')}">
        <div class="pk-tabs">
        ${[['raw', L('원문', 'Source')], ['prompt', L('전달할 지침', 'Prompt')], ...(state.before ? [['before', L('이전 버전', 'Previous')]] : [])].map(([id, name]) => btn('tab/' + id, name, 'pk-tab', `aria-pressed="${state.tab === id}"`)).join('')}
        <small>${summary(size)}</small></div>
        <div id="pkSource">${sourceView()}</div></section>`
          : ''
      }
      </div>`;
  }
  function sourceView() {
    const { item, tab, before, index, refs } = state;
    if (tab === 'prompt')
      return `<pre tabindex="0" aria-label="${L('전달할 지침', 'Prompt')}">${h(lib.compile(item, refs))}</pre>`;
    const files = tab === 'before' ? before.files : item.files;
    const file = files[index] || files[0];
    const ref = tab !== 'before' && lib.allowed(file);
    const body = lib.text(file);
    const message = L('바이너리 파일은 보관만 해요.', 'Binary files are stored without preview.');
    return `<div class="pk-tree"><select id="pkPath" aria-label="${L('파일 선택', 'Choose file')}">${files.map((f, i) => opt(String(i), (refs.includes(f.path) ? '✓ ' : '') + f.path + ' · ' + bytes(f.data.length), String(index))).join('')}</select>
    ${
      ref
        ? `<label class="pk-check"><input type="checkbox" id="pkRef" ${refs.includes(file.path) ? 'checked' : ''}>${L('지침에 포함', 'Include')}</label>`
        : `<small>${index === 0 ? L('본문 적용', 'Body only') : L('열람 전용', 'Read only')}</small>`
    }</div>
      <pre tabindex="0" aria-label="${h(file.path)}">${h(body ?? message)}</pre>`;
  }
  function scopeRows() {
    const { targets } = state;
    return targets
      .map(({ team: id, skill }, index) => {
        const t = team(id);
        return `<div class="pk-target">
        <div>${stamp(id, 16)}<select aria-label="${L('연결 부서 ', 'Linked team ') + (index + 1)}" data-pkteam="${index}">${Planner.teams
          .filter((t) => !t.removed && (!t.archived || t.id === id))
          .map((x) => opt(x.id, teamName(x.id) + (off(x) ? L(' · 중지', ' · Paused') : ''), id))
          .join('')}</select>
          ${btn('unlink/' + index, ic('close', 14), 'pk-mini', `aria-label="${h(teamName(id) + L(' 연결 해제', ' unlink'))}"`)}</div>
        <select aria-label="${L('적용할 업무 ', 'Assignment ') + (index + 1)}" data-pkskill="${index}">${opt('', L('이 팀의 모든 업무', 'All team assignments'), skill)}${t?.skills.map((x) => opt(x.name, skillLabel(id, x.name) + (!x.selected ? L(' · 꺼짐', ' · Off') : ''), skill)).join('') || ''}</select>
        ${t && (off(t) || !t.skills.some((x) => x.selected && (!skill || x.name === skill))) ? `<small>${L('팀이나 업무를 켜면 적용돼요.', 'Applies when this team and assignment are on.')}</small>` : ''}
      </div>`;
      })
      .join('');
  }
  function control() {
    const { prior: p, item, enabled, targets, refs, waiting } = state;
    if (waiting || (!item && !p)) return '';
    const count = item ? lib.compile(item, refs).length : 0;
    const included = refs.length;
    return `<aside class="pk-control">
      <div class="pk-line"><h4>${L('스킬 사용', 'Use skill')}</h4>
        ${btn('toggle', '<span></span><b>' + (enabled ? L('켬', 'On') : L('끔', 'Off')) + '</b>', 'sk-toggle', `role="switch" aria-checked="${enabled}" aria-label="${h((item || p).name + L(' 사용', ' enabled'))}"` + disabled((!item && !enabled) || state.saving))}</div>
      <h5>${L('연결할 팀과 업무', 'Teams and assignments')}</h5>
      ${scopeRows()}
      ${item ? btn('addTeam', ic('plus', 14) + L('연결 추가', 'Add link'), 'pk-add', disabled(!nextTarget())) : ''}
      ${!targets.length ? `<p>${L('팀에 연결하기 전까지 모델에 보내지 않아요.', 'Nothing is sent until you link an assignment.')}</p>` : ''}
      ${
        item
          ? `<div class="pk-textcount">
        <div class="pk-line"><h5>${L('업무 1회당 추가 분량', 'Text per assignment')}</h5><b class="${count > lib.limit ? 'danger' : ''}">${L(fmt(count) + '자', fmt(count) + ' chars')}</b></div>
        <small>SKILL.md ${L('본문', 'body')}${included ? L(' + 참고 문서 ' + included + '개', ' + ' + included + ' references') : ''}</small>
        ${refs.map((path, i) => btn('unref/' + i, h(path) + ic('close', 12), 'pk-chip', `aria-label="${h(path + L(' 제외', ' remove'))}"`)).join('')}
      </div>`
          : ''
      }
      <div class="pk-safety">${ic('shield', 16)}<p>${L('연결된 업무를 실행하면 본문과 선택한 문서가 모델에 전달돼요. 원문에 민감한 정보나 수상한 지시가 없는지 확인하세요. 동봉 코드는 실행하지 않아요.', 'The model receives the body and selected documents on linked tasks. Check for secrets and unwanted instructions. Bundled scripts never run.')}</p></div>
    </aside>`;
  }
  function nextTarget() {
    const list = teamOptions();
    if (
      state.teamId &&
      state.skill &&
      list.some((t) => t.id === state.teamId) &&
      !state.targets.some((t) => t.team === state.teamId && (!t.skill || t.skill === state.skill))
    )
      return { team: state.teamId, skill: state.skill };
    const unused =
      list.find((t) => !off(t) && !state.targets.some((x) => x.team === t.id)) ||
      list.find((t) => !state.targets.some((x) => x.team === t.id));
    if (unused)
      return { team: unused.id, skill: unused.skills.find((s) => s.enabled)?.name || unused.skills[0].name };
    for (const t of list) {
      const next = t.skills.find(
        (s) => !state.targets.some((x) => x.team === t.id && (!x.skill || x.skill === s.name))
      );
      if (next) return { team: t.id, skill: next.name };
    }
  }
  function actionLabel() {
    if (state.writing) {
      if (state.prior) return L('버전 교체', 'Replace version');
      return state.enabled ? L('설치하고 연결', 'Install & link') : L('꺼진 상태로 설치', 'Install disabled');
    }
    return L('변경 저장', 'Save changes');
  }
  function renderPicker({ focus = '', message = '', bad = false, keep = false } = {}) {
    const { item, prior: p, writing, saving, waiting, dirty } = state;
    const y = keep
      ? ['#pkRows', '.pk-detail', '.pk-control', '.pk-content', '#pkSource pre'].map((sel) => [
          sel,
          modal.querySelector(sel)?.scrollTop || 0,
        ])
      : [];
    const hasData = !!(item || p) && !waiting;
    const foot = `<span id="pkStatus" role="status"></span>
      ${dirty && p && !writing ? btn('discard', L('취소', 'Cancel')) : ''}
      ${hasData && (writing || dirty) ? btn('save', ic(writing ? 'download' : 'check', 15) + actionLabel(), 'pl-btn pl-action', disabled(saving || !item)) : ''}
      ${hasData && !dirty && !writing && item ? btn('use', ic('team', 15) + L('연결한 업무 보기', 'View assignment'), 'pl-btn', disabled(!p?.targets.length)) : ''}`;
    popup(
      L('스킬 설치 · 관리', 'Install & manage skills'),
      `${installBar()}<div class="pk-work">${rail()}
      <div class="pk-content${hasData ? ' has-data' : ''}">${detail()}${control()}</div></div>`,
      foot,
      'packages'
    );
    for (const [sel, pos] of y) {
      const el = modal.querySelector(sel);
      if (el) el.scrollTop = pos;
    }
    if (!keep) modal.querySelector('.pk-row[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    if (saving) {
      modal.querySelector('.modalBody').inert = true;
      modal.querySelectorAll('button').forEach((x) => (x.disabled = true));
    }
    status(
      message ||
        (writing
          ? L('설치 전에 원문과 연결할 업무를 확인하세요.', 'Review the files and linked assignments first.')
          : dirty
            ? L('변경한 설정을 저장하세요.', 'Save to apply your changes.')
            : L('이 기기의 Plum Office에만 저장 · 모델 호출 없음', 'Local to Plum Office · No model call')),
      bad
    );
    const el = focus ? modal.querySelector(focus) : null;
    if (el && !el.disabled) el.focus({ preventScroll: keep });
  }
  function resetItem() {
    Object.assign(state, {
      item: null,
      prior: null,
      before: null,
      problem: '',
      selected: -1,
      targets: [],
      refs: [],
      enabled: false,
      dirty: false,
      writing: false,
      index: 0,
      tab: 'raw',
      waiting: '',
    });
  }
  function search(value) {
    const q = value.trim().toLowerCase();
    let head = '';
    if (q) {
      try {
        const { owner, repo } = sources.parse(value);
        head = `<button type="button" class="teamrow" data-pksource>${ic('download')}${L('스킬 설치 화면에서 열기', 'Open in skill installer')}<small>${h(owner + '/' + repo)}</small></button>`;
      } catch {
        /* Ordinary search. No request goes to GitHub. */
      }
    }
    return (
      head +
      lib
        .list()
        .filter((p) => [p.name, origin(p.source), p.source.path].join(' ').toLowerCase().includes(q))
        .map(
          (p) =>
            `<button type="button" class="teamrow" data-pkopen="${p.id}">${ic('book')}<span class="cut">${h(p.name)}</span><small>${L('설치 스킬', 'Installed skill')}</small></button>`
        )
        .join('')
    );
  }
  function open(teamId, skill, action = 'library', id, query = '') {
    stop();
    state = { teamId, skill, query, list: [], view: 'installed', filter: '', saving: false };
    resetItem();
    const selected =
      action === 'package'
        ? lib.list().find((p) => p.id === id)
        : action === 'library'
          ? lib.matches(teamId, skill)[0] || lib.list()[0]
          : null;
    renderPicker({ focus: '#pkCommand' });
    if (selected) show(selected);
  }
  function back() {
    if (!canLeave()) return;
    const { teamId, skill } = state;
    close();
    Skills.open(
      teamId,
      team(teamId)?.skills.findIndex((s) => s.name === skill)
    );
  }
  function setItem(item, prior, writing = false, before = null) {
    const { teamId, skill } = state;
    const allow = team(teamId) && !team(teamId).removed && !team(teamId).archived;
    const refs =
      prior?.refs.filter((r) => !item || item.files.some((f) => f.path === r && lib.allowed(f))) || [];
    const targets = prior ? prior.targets.map((t) => ({ ...t })) : allow ? [{ team: teamId, skill }] : [];
    const enabled = prior ? prior.enabled : !!targets.length && lib.compile(item, refs).length <= lib.limit;
    Object.assign(state, {
      item,
      prior,
      writing,
      before,
      targets,
      refs,
      enabled,
      index: 0,
      tab: 'raw',
      dirty: false,
    });
  }
  // Ignore late results after switching sources, dismissing the modal or
  // starting another request. Only explicit clicks can initiate remote reads.
  async function operation(message, work, retry) {
    stop();
    const token = serial;
    const controller = new AbortController();
    request = controller;
    state.waiting = message;
    state.retry = retry;
    state.problem = '';
    renderPicker({ focus: '[data-pkg="stop"]' });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 90000);
    try {
      const apply = await work(controller.signal);
      if (!active() || token !== serial) return;
      if (timedOut) throw { code: 'timeout' };
      state.waiting = '';
      apply();
    } catch (e) {
      if (!active() || token !== serial) return;
      state.waiting = '';
      const note = issue(timedOut ? 'timeout' : e.code);
      state.problem = note;
      renderPicker({ focus: state.prior ? '[data-pkg="update"]' : '#pkCommand', message: note, bad: true });
    } finally {
      clearTimeout(timer);
      if (token === serial) request = null;
    }
  }
  function show(p, message = '', bad = false) {
    if (!p || !canLeave()) return;
    if (state.view !== 'installed') state.filter = '';
    state.view = 'installed';
    resetItem();
    setItem(null, p);
    return operation(
      L('저장한 파일을 여는 중…', 'Opening saved files…'),
      async () => {
        await lib.ready();
        const item = await lib.read(p).catch(() => null);
        return () => {
          setItem(item, p);
          if (!item)
            state.problem = L(
              '파일을 열 수 없어요. 스킬을 끄거나 같은 출처에서 다시 가져오세요.',
              'Unable to open the stored files. Switch this skill off or import it again from the same source.'
            );
          renderPicker({
            focus: '[data-pkg="show/' + lib.list().indexOf(p) + '"]',
            message: state.problem || message,
            bad: bad || !item,
          });
        };
      },
      () => show(p)
    );
  }
  function find(files) {
    if (!canLeave()) return;
    const input = state.query.trim();
    if (!files) {
      try {
        sources.parse(input);
      } catch {
        status(issue('input'), true);
        $('pkCommand').focus();
        return;
      }
    }
    state.list = [];
    state.view = 'found';
    state.filter = '';
    resetItem();
    return operation(
      files
        ? L('폴더에서 스킬 확인 중…', 'Finding skills on this device…')
        : L('GitHub에서 SKILL.md 찾는 중…', 'Looking for SKILL.md on GitHub…'),
      async (signal) => {
        const list = files
          ? await sources.local(files, { signal })
          : await sources.discover(input, { signal });
        return () => {
          state.list = list;
          if (list.length === 1) return pick(0);
          renderPicker({
            focus: '#pkFilter',
            message:
              fmt(list.length) +
              L('개를 찾았어요. 열어서 파일을 확인하세요.', ' found. Open a skill to inspect its files.'),
          });
        };
      },
      () => find(files)
    );
  }
  function readCandidate(candidate, signal) {
    let count = 0;
    return sources.read(candidate, {
      signal,
      fetch: (url, options) => {
        if (active() && request?.signal === signal) {
          count++;
          status(
            L('GitHub에서 파일을 확인하는 중', 'Checking files on GitHub') +
              ' · ' +
              count +
              ' / ' +
              candidate.count
          );
        }
        return fetch(url, options);
      },
    });
  }
  function pick(i) {
    const candidate = state.list[i];
    if (!candidate || !canLeave()) return;
    resetItem();
    state.selected = i;
    state.view = 'found';
    return operation(
      L('스킬 파일 확인 중…', 'Checking skill files…'),
      async (signal) => {
        if (candidate.issue) throw { code: candidate.issue };
        const item = await readCandidate(candidate, signal);
        const p = lib.previous(item);
        const before = p ? await lib.read(p).catch(() => null) : null;
        const same = before && p.source.type === 'github' && p.source.sha === item.source.sha;
        return () => {
          setItem(item, p, !same, same ? null : before);
          let note = same
            ? L('이미 설치한 버전이에요.', 'This revision is already installed.')
            : p
              ? L(
                  '기존 설정은 유지하고 선택한 버전으로 교체할 수 있어요.',
                  'Replace the files while keeping your assignments.'
                )
              : '';
          if (!p && !state.enabled && state.targets.length) note = issue('length');
          else if (!p && !state.targets.length)
            note = L(
              '연결 추가로 적용할 업무를 고르세요. 연결하지 않고 보관해도 돼요.',
              'Add a link to choose an assignment or store it disabled.'
            );
          renderPicker({ focus: '[data-pkg="pick/' + i + '"]', message: note });
        };
      },
      () => pick(i)
    );
  }
  function update() {
    const { prior: p, item: before } = state;
    if (!p || !canLeave()) return;
    return operation(
      L('설치 경로와 버전을 확인하는 중…', 'Checking the installed path and version…'),
      async (signal) => {
        const { owner, repo, ref, path, sha } = p.source;
        const list = await sources.discover({ owner, repo, ref, path, skills: [] }, { signal });
        const found = list.find((x) => x.path === path);
        if (!found) throw { code: 'update' };
        if (found.sha === sha && before)
          return () => {
            setItem(before, p);
            renderPicker({
              message: L('같은 버전이에요. 현재 파일을 유지했어요.', 'Up to date. Your files are unchanged.'),
              focus: '[data-pkg="update"]',
            });
          };
        const item = await readCandidate(found, signal);
        return () => {
          setItem(item, p, true, before);
          renderPicker({
            message: L(
              '새 원문을 확인하고 교체를 선택하세요. 설치본은 아직 바뀌지 않았어요.',
              'Review the new source. Nothing changes until you replace the installed version.'
            ),
          });
        };
      },
      update
    );
  }
  function guard(writing, remove) {
    const { prior: p, enabled, targets } = state;
    const changed = [...(p?.enabled ? p.targets : []), ...(enabled && !remove ? targets : [])];
    for (const t of changed) {
      const blocked = Skills.locked({ type: 'package', team: t.team, skill: t.skill }, writing);
      if (blocked) return blocked;
    }
    return Skills.locked(null, writing);
  }
  async function save(remove = false) {
    if (state.saving || state.waiting) return;
    const { item, prior: p, writing, enabled, targets, refs } = state;
    const blocked = guard(false, remove);
    if (blocked) {
      if (p && !writing && !state.dirty) state.enabled = p.enabled;
      return status(blocked, true);
    }
    if (
      remove &&
      (!p ||
        !confirm(
          L(
            p.name + ' 스킬과 이 앱에 저장한 파일, 모든 팀 연결을 지울까요? 원본 폴더와 이전 대화는 남아요.',
            'Uninstall ' +
              p.name +
              ' and remove the stored files and all team links? Your original folder and chat history stay intact.'
          )
        ))
    )
      return;
    state.saving = true;
    renderPicker({ keep: true, message: L('저장 중…', 'Saving…') });
    try {
      const result = await lib.commit({
        item,
        prior: p,
        write: !remove && writing,
        targets,
        refs,
        enabled,
        remove,
        teams: Planner.teams,
        save(next) {
          const reason = guard(true, remove);
          if (reason) throw { detail: reason };
          try {
            persist({ ...db, packages: next });
          } catch {
            ui.problem = true;
            statusLine();
            throw { detail: storageNotice() };
          }
          db.packages = next;
          ui.problem = false;
        },
      });
      Planner.configure(db.skillSettings);
      render();
      if (!active()) return;
      state.saving = false;
      state.dirty = false;
      const notice = !result.cleanup
        ? L(
            '연결을 바꿨지만 이전 버전의 저장 파일을 정리하지 못했어요.',
            'Links saved. Older files could not be removed.'
          )
        : remove
          ? L('Plum Office에서 제거했어요.', 'Uninstalled from Plum Office.')
          : !p
            ? L('이 기기에 설치했어요.', 'Installed on this device.')
            : writing
              ? L('새 버전을 저장했어요.', 'New version saved.')
              : L('설정을 저장했어요.', 'Settings saved.');
      if (remove) {
        resetItem();
        state.filter = '';
        state.view = 'installed';
        if (lib.list().length) return show(lib.list()[0], notice, !result.cleanup);
        return renderPicker({ focus: '#pkCommand', message: notice, bad: !result.cleanup });
      }
      const selected = state.selected;
      resetItem();
      setItem(item, result.entry);
      if (!item)
        state.problem = L('파일을 다시 가져와야 켤 수 있어요.', 'Re-import the files to turn this on.');
      if (state.view === 'found' && state.list.length > 1) state.selected = selected;
      else {
        state.filter = '';
        state.view = 'installed';
      }
      renderPicker({ focus: '[data-pkg="toggle"]', message: notice, bad: !result.cleanup, keep: true });
    } catch (e) {
      if (!active()) return;
      state.saving = false;
      if (p && !writing && !state.dirty) state.enabled = p.enabled;
      renderPicker({
        focus: '[data-pkg="save"]',
        keep: true,
        message: e.detail || issue(e.code || e.message),
        bad: true,
      });
    }
  }
  function changed(selector) {
    state.dirty = true;
    renderPicker({ focus: selector, keep: true });
  }
  function setTab(tab, i = 0) {
    state.tab = tab;
    state.index = i;
    renderPicker({ focus: `[data-pkg="tab/${tab}"]`, keep: true });
    $('pkSource').querySelector('pre').scrollTop = 0;
  }
  function installed() {
    if (!canLeave()) return;
    stop();
    state.filter = '';
    state.view = 'installed';
    resetItem();
    if (lib.list().length) return show(lib.list()[0]);
    renderPicker({ focus: '#pkCommand' });
  }
  function click(action) {
    const [key, n] = action.split('/');
    const i = Number(n);
    switch (key) {
      case 'back':
        return back();
      case 'find':
        return find();
      case 'folder':
        return $('pkFolder').click();
      case 'file':
        return $('pkFile').click();
      case 'stop':
        stop();
        state.waiting = '';
        return renderPicker({ focus: '#pkCommand', message: L('중단했어요.', 'Stopped.') });
      case 'retry':
        return state.retry?.();
      case 'installed':
        return installed();
      case 'found':
        if (!canLeave()) return;
        stop();
        resetItem();
        state.view = 'found';
        state.filter = '';
        return renderPicker({ focus: '#pkFilter' });
      case 'pick':
        return pick(i);
      case 'show':
        return show(lib.list()[i]);
      case 'update':
        return update();
      case 'command':
      case 'source': {
        const current = state.item || state.prior,
          s = current.source;
        const address =
          key === 'command'
            ? 'npx skills add ' + s.owner + '/' + s.repo + ' --skill ' + current.name
            : 'https://github.com/' +
              s.owner +
              '/' +
              s.repo +
              '/blob/' +
              s.sha +
              '/' +
              s.path.split('/').map(encodeURIComponent).join('/');
        const token = serial;
        return writeClipboard(address).then((ok) => {
          if (active() && token === serial)
            status(
              ok
                ? key === 'command'
                  ? L(
                      '기본 브랜치의 설치 명령을 복사했어요.',
                      'Copied the install command for the default branch.'
                    )
                  : L('버전 고정 주소를 복사했어요.', 'Pinned link copied.')
                : address
            );
        });
      }
      case 'tab':
        return setTab(n);
      case 'use': {
        if (!canLeave()) return;
        const t = state.prior.targets[0];
        close();
        return Skills.open(
          t.team,
          team(t.team)?.skills.findIndex((x) => x.name === t.skill)
        );
      }
      case 'addTeam': {
        const target = nextTarget();
        if (!target) return;
        state.targets.push(target);
        if (state.targets.length === 1 && !state.prior) state.enabled = true;
        changed(`[data-pkteam="${state.targets.length - 1}"]`);
        modal.querySelector('.pk-target select:focus')?.scrollIntoView({ block: 'nearest' });
        return;
      }
      case 'unlink':
        state.targets.splice(i, 1);
        if (!state.targets.length) state.enabled = false;
        return changed('[data-pkg="addTeam"]');
      case 'unref':
        state.refs.splice(i, 1);
        return changed('#pkPath');
      case 'toggle':
        if (!state.enabled && !state.targets.length) return status(issue('target'), true);
        state.enabled = !state.enabled;
        if (state.prior && !state.writing && !state.dirty) return save();
        return changed('[data-pkg="toggle"]');
      case 'discard':
        state.dirty = false;
        return show(state.prior);
      case 'cancelUpdate':
        return show(state.prior);
      case 'save':
        return save();
      case 'delete':
        return save(true);
    }
  }
  const dialog = $('dialog');
  dialog.addEventListener('cancel', (e) => {
    if (active() && !canLeave()) e.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open && state) close();
  });
  dialog.addEventListener('click', (e) => {
    const fromSearch = e.target.closest('[data-pksource],[data-pkopen]');
    if (fromSearch && $('lookup')) {
      const id = fromSearch.dataset.pkopen;
      const t = lib.list().find((p) => p.id === id)?.targets[0];
      return open(
        t?.team || '',
        t?.skill || '',
        id ? 'package' : 'install',
        id,
        id ? '' : $('lookup').value.trim()
      );
    }
    if (!active()) return;
    const b = e.target.closest('[data-pkg]');
    if (b && !b.disabled && !state.saving) click(b.dataset.pkg);
    if ((e.target === dialog || e.target.closest('[data-do="close"]')) && !canLeave()) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  dialog.addEventListener('input', (e) => {
    if (!active()) return;
    const el = e.target;
    if (el.id === 'pkCommand') state.query = el.value;
    if (el.id === 'pkFilter') {
      state.filter = el.value;
      $('pkRows').innerHTML = rows();
    }
  });
  dialog.addEventListener('paste', (e) => {
    if (
      active() &&
      e.target.id === 'pkCommand' &&
      /[\r\n]/.test((e.clipboardData?.getData('text/plain') || '').trim())
    ) {
      e.preventDefault();
      status(issue('input'), true);
    }
  });
  dialog.addEventListener('keydown', (e) => {
    if (!active() || composingKey(e) || e.key !== 'Enter') return;
    if (e.target.id === 'pkCommand') {
      e.preventDefault();
      if (!e.repeat) find();
    }
    if (e.target.id === 'pkFilter') {
      e.preventDefault();
      $('pkRows').querySelector('button')?.click();
    }
  });
  dialog.addEventListener('change', (e) => {
    if (!active()) return;
    const el = e.target;
    if (['pkFolder', 'pkFile'].includes(el.id)) {
      const files = Array.from(el.files);
      el.value = '';
      if (files.length) find(files);
    } else if (el.id === 'pkPath') {
      state.index = Number(el.value);
      $('pkSource').innerHTML = sourceView();
      $('pkPath').focus();
    } else if (el.id === 'pkRef') {
      const path = state.item.files[state.index].path;
      state.refs = state.refs.filter((ref) => ref !== path);
      if (el.checked) state.refs.push(path);
      changed('#pkRef');
    } else if (el.hasAttribute('data-pkteam')) {
      const t = team(el.value),
        i = Number(el.dataset.pkteam);
      state.targets[i] = { team: t.id, skill: t.skills.find((s) => s.enabled)?.name || t.skills[0].name };
      changed(`[data-pkteam="${i}"]`);
    } else if (el.hasAttribute('data-pkskill')) {
      const i = Number(el.dataset.pkskill);
      state.targets[i].skill = el.value;
      changed(`[data-pkskill="${i}"]`);
    }
  });
  return Object.freeze({ open, search });
})();
