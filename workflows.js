'use strict';
const Workflows = (() => {
  const maxSaved = 50;
  const list = () => db.workflows || [];
  const effortName = (e) =>
    ({ low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') })[e];
  const title = L('저장한 배정', 'Workflows');
  const names = (steps) => steps.map((s) => teamName(s.team)).join(' · ');
  const label = (step, i) =>
    String(i + 1) + ' · ' + teamName(step.team) + ' / ' + skillLabel(step.team, step.skill);
  const count = (n) => L(n + '회', n + (n === 1 ? ' call' : ' calls'));
  let working;
  function link() {
    return btn(
      'flows',
      ic('flow', 16) +
        title +
        '<span class="stretch"></span>' +
        (list().length ? '<small>' + list().length + '</small>' : '') +
        ic('right', 14),
      'directory flows'
    );
  }
  function saveButton(r) {
    return WorkflowCore.fromTurn(r)
      ? btn('flowCapture', ic('flow') + L('이 배정 저장', 'Save workflow'))
      : '';
  }
  function library() {
    const body = list()
      .map(
        (w) => `
      <div class="wf-item">
        <button class="wf-use" data-do="flowUse:${h(w.id)}">
          <b class="cut">${h(w.name)}</b><small class="cut">${h(names(w.steps))}</small>
        </button>
        <span class="tag blue">${count(w.steps.length)}</span>
        ${ArchiveCore.portable(w) ? icon('flowExport:' + w.id, 'download', L('이 배정만 내보내기', 'Export this workflow') + ' · ' + w.name) : '<span class="tag">' + L('기기 전용', 'Local') + '</span>'}
        ${icon('flowEdit:' + w.id, 'edit', L('배정 편집', 'Edit workflow') + ' · ' + w.name)}
        ${icon('flowDelete:' + w.id, 'trash', L('저장한 배정 삭제', 'Delete workflow') + ' · ' + w.name)}
      </div>`
      )
      .join('');
    popup(
      title,
      `
      <p class="wf-note">${L(
        '반복할 업무의 팀과 모델을 저장하세요. 배정을 선택하면 새 방에서 시작해요. CEO를 다시 호출하거나 이전 자료를 가져오지 않아요.',
        'Keep the teams and models for a recurring task. Open a workflow in a new room without a CEO call or earlier material.'
      )}</p>
      ${
        body ||
        '<div class="wf-empty">' +
          ic('flow', 25) +
          '<b>' +
          L('첫 배정을 만들어 보세요', 'Create your first workflow') +
          '</b><p>' +
          L(
            '여기서 직접 만들거나 결과가 나온 방의 더보기 메뉴에서 배정을 저장하세요.',
            'Build one here or save the plan from a room’s options menu after a run.'
          ) +
          '</p></div>'
      }`,
      btn(
        'flowNew',
        ic('plus') + L('새 배정', 'New workflow'),
        'pl-btn pl-action',
        '',
        list().length >= maxSaved ? 'disabled' : ''
      ),
      'wf-dialog'
    );
  }
  function outline(w) {
    return (
      '<ol class="wf-outline">' +
      w.steps
        .map((step, i) => {
          const deps = step.needs.length
            ? L('받는 단계 ', 'Inputs from ') + step.needs.map((n) => n + 1).join(', ')
            : L('바로 시작', 'Starts immediately');
          return (
            '<li><div><b>' +
            h(label(step, i)) +
            '</b><small>' +
            h(deps) +
            '</small></div><div><span>' +
            h(Connections.services([step.model])) +
            '</span><small>' +
            h(models[step.model]) +
            ' · ' +
            effortName(step.effort) +
            '</small></div></li>'
          );
        })
        .join('') +
      '</ol>'
    );
  }
  function exportOne(id) {
    const selected = list().find((w) => w.id === id);
    if (!selected || !ArchiveCore.portable(selected)) return;
    const steps = WorkflowCore.normalize(selected.steps);
    popup(
      L('이 배정만 내보내기', 'Export this workflow'),
      '<p class="wf-note">' +
        L(
          '저장할 이름과 아래 설정만 JSON에 담아요. 원래 이름, 다른 배정, 대화와 첨부는 빠져요.',
          'The JSON file contains the name you enter and the settings below. It leaves out the original name, other workflows, conversations and references.'
        ) +
        '</p><label class="wf-name">' +
        L('내보낼 이름', 'Export name') +
        '<input id="wfExportName" autocomplete="off" maxlength="60" placeholder="' +
        h(skillLabel(steps.at(-1).team, steps.at(-1).skill)) +
        '" /></label>' +
        outline({ steps }),
      btn('flows', L('취소', 'Cancel'), 'quiet') +
        '<button type="button" class="pl-btn pl-action" id="wfExportSave" disabled>' +
        ic('download', 16) +
        L('JSON 저장', 'Save JSON') +
        '</button>',
      'wf-dialog'
    );
    const field = $('wfExportName'),
      save = $('wfExportSave');
    field.addEventListener('input', () => {
      save.disabled = !field.value.trim();
    });
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !composingKey(e) && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        save.click();
      }
    });
    save.onclick = () => {
      const name = field.value.trim();
      if (!name || name.length > 60) return;
      try {
        const json = ArchiveCore.encode([], [{ name, steps }]);
        modal.close();
        saveArtifact('exportWorkflow', json, 'plum-office-workflow.json', 'application/json');
      } catch (err) {
        toast(err.message);
      }
    };
    field.focus();
  }
  function newStep(i) {
    const model = ui.live.includes('sol') || !ui.live.length ? 'sol' : Connections.leader(ui.live);
    const fallback = Planner.activeTeams()[0];
    const choice =
      Planner.enabled('office', '문서 작성') || !fallback
        ? { team: 'office', skill: '문서 작성' }
        : { team: fallback.id, skill: fallback.skills.find((s) => s.enabled !== false).name };
    return { ...choice, model, effort: 'medium', needs: i ? [i - 1] : [] };
  }
  function begin(id, turn) {
    const entry = list().find((w) => w.id === id);
    const steps = entry ? WorkflowCore.normalize(entry.steps) : WorkflowCore.fromTurn(turn);
    const fromResult = !!turn && !entry;
    if (fromResult && !steps) return;
    working = {
      id: entry?.id,
      name: entry?.name || (fromResult ? skillLabel(steps.at(-1).team, steps.at(-1).skill) : ''),
      steps: steps || [newStep(0)],
      fromResult,
    };
    edit();
    $('wfName').focus();
  }
  function choices(m) {
    const all = Object.keys(Pipeline.models);
    return all
      .map((k) =>
        opt(k, models[k] + (ui.live.length && !ui.live.includes(k) ? L(' · 미연결', ' · offline') : ''), m)
      )
      .join('');
  }
  function editorRow(s, i) {
    const n = String(i + 1);
    const pick = (field, desc, body) =>
      '<label><span>' +
      desc +
      '</span><select aria-label="' +
      n +
      ' · ' +
      desc +
      '" data-wf-field="' +
      field +
      '" data-wf-i="' +
      i +
      '">' +
      body +
      '</select></label>';
    return `<section class="wf-row">
      <div class="wf-grid">
        <strong>${n}</strong>
        ${pick(
          'team',
          L('팀', 'Team'),
          Planner.teams
            .filter((t) => t.id === s.team || t.skills.some((x) => x.enabled !== false))
            .map((t) =>
              opt(
                t.id,
                teamName(t.id) +
                  (t.removed
                    ? L(' · 제거됨', ' · Removed')
                    : t.powered === false
                      ? L(' · 꺼짐', ' · Off')
                      : ''),
                s.team
              )
            )
            .join('')
        )}
        ${pick(
          'skill',
          L('업무 지침', 'Skill'),
          team(s.team)
            .skills.filter((x) => x.enabled !== false || s.skill === x.name)
            .map((x) =>
              opt(
                x.name,
                skillLabel(s.team, x.name) + (x.enabled === false ? L(' · 꺼짐', ' · Off') : ''),
                s.skill
              )
            )
            .join('')
        )}
        ${pick('model', L('모델', 'Model'), choices(s.model))}
        ${pick('effort', L('추론', 'Effort'), WorkflowCore.efforts.map((k) => opt(k, effortName(k), s.effort)).join(''))}
        ${icon('wfRemove:' + i, 'close', L(n + '단계 삭제', 'Remove step ' + n), working.steps.length === 1 ? 'disabled' : '')}
      </div>
      ${
        i
          ? `<div class="wf-deps"><span>${L('결과 받기', 'Wait for')}</span>
        ${working.steps
          .slice(0, i)
          .map(
            (p, j) =>
              '<label><input data-wf-i="' +
              i +
              '" data-parent="' +
              j +
              '" type="checkbox" ' +
              (s.needs.includes(j) ? 'checked' : '') +
              '>' +
              h(j + 1 + ' ' + teamName(p.team)) +
              '</label>'
          )
          .join('')}
        <small>${s.needs.length ? '' : L('바로 시작', 'Starts immediately')}</small>
      </div>`
          : ''
      }
    </section>`;
  }
  function edit(restore, scroll = false) {
    const currentY = restore ? modal.querySelector('.modalBody')?.scrollTop : 0;
    popup(
      working.id ? L('배정 편집', 'Edit workflow') : L('배정 저장', 'Save workflow'),
      `
      <label class="wf-name">${L('배정 이름', 'Workflow name')}<input id="wfName" maxlength="60" autocomplete="off" value="${h(working.name)}"></label>
      <p class="wf-note">${L(
        '체크한 단계에서만 결과를 받아요. 체크하지 않으면 동시에 시작해요. 모든 단계는 마지막 단계에 연결해야 해요.',
        'Check the steps each team needs. Unchecked steps can start together. Every step must contribute to the final one.'
      )}</p>
      ${working.steps.map(editorRow).join('')}
      ${btn('wfAdd', ic('plus', 15) + L('단계 추가', 'Add step'), 'textbtn', '', working.steps.length >= 11 ? 'disabled' : '')}
      <p class="wf-note">${L('이름과 위 설정만 저장해요. 과거 요청·지시문·답변·파일은 포함하지 않아요.', 'Only the name and settings above are saved. Earlier prompts, answers and files stay out.')}</p>
      <p class="danger" role="alert" id="wfError"></p>`,
      btn('flows', L('목록', 'Back'), 'quiet') +
        '<span class="stretch"></span>' +
        btn('wfSave', L('저장', 'Save'), 'pl-btn pl-action'),
      'wf-dialog'
    );
    const area = modal.querySelector('.modalBody');
    area.scrollTop = scroll ? area.scrollHeight : currentY || 0;
    if (restore) modal.querySelector(restore)?.focus({ preventScroll: true });
  }
  function store() {
    try {
      const name = $('wfName').value.trim();
      if (!name) throw Error(L('배정 이름을 입력해 주세요.', 'Name this workflow.'));
      if (!working.id && list().length >= maxSaved)
        throw Error(L('배정은 50개까지 저장할 수 있어요.', 'You can save up to 50 workflows.'));
      const duplicate = list().find(
        (w) => w.id !== working.id && w.name.toLowerCase() === name.toLowerCase()
      );
      if (duplicate) throw Error(L('이미 사용 중인 이름이에요.', 'Another workflow has that name.'));
      const entry = {
        id: working.id || crypto.randomUUID(),
        name,
        steps: WorkflowCore.normalize(working.steps),
      };
      const before = list();
      const d = draft(),
        prior = d.workflow,
        title = current().title;
      const changed = working.id && working.id === prior?.id;
      if (changed) {
        d.workflow = structuredClone(entry);
        if (!current().named && !current().turns.length && !d.ask.trim()) current().title = name;
      }
      db.workflows = [entry, ...before.filter((w) => w.id !== entry.id)];
      flush();
      if (ui.problem) {
        if (changed) {
          d.workflow = prior;
          current().title = title;
        }
        db.workflows = before;
        throw Error(
          L(
            '배정을 저장하지 못했어요. 기기의 여유 공간을 확인하세요.',
            'Could not save. Check local storage.'
          )
        );
      }
      working = null;
      if (changed) {
        modal.close();
        ui.preview = 0;
        render();
        toast(L('현재 초안에 새 배정을 반영했어요.', 'Current draft updated.'));
        return;
      }
      renderSide();
      library();
    } catch (e) {
      $('wfError').textContent = e.message;
      $('wfError').scrollIntoView({ block: 'nearest' });
    }
  }
  document.addEventListener('input', (e) => {
    if (e.target.id === 'wfName') working.name = e.target.value;
  });
  document.addEventListener('change', (e) => {
    const field = e.target.dataset.wfField,
      i = e.target.dataset.wfI;
    if (i === undefined || !working) return;
    const s = working.steps[+i],
      parent = e.target.dataset.parent;
    if (parent !== undefined) {
      s.needs = e.target.checked ? [...s.needs, +parent] : s.needs.filter((n) => n !== +parent);
      return edit('[data-wf-i="' + i + '"][data-parent="' + parent + '"]');
    }
    if (!['team', 'skill', 'model', 'effort'].includes(field)) return;
    s[field] = e.target.value;
    if (field === 'team') {
      s.skill = (team(s.team).skills.find((x) => x.enabled !== false) || team(s.team).skills[0]).name;
      edit('[data-wf-i="' + i + '"][data-wf-field="team"]');
    } else if (field === 'skill') edit('[data-wf-i="' + i + '"][data-wf-field="skill"]');
  });

  function plan(d) {
    const ask = d.ask.trim(),
      workflow = d.workflow;
    const steps = WorkflowCore.normalize(workflow.steps).map((s) => ({
      ...s,
      web: s.skill === '웹 구현',
      reason: team(s.team).skills.find((x) => x.name === s.skill).guide,
    }));
    return {
      ask,
      workflow: { name: workflow.name, steps: WorkflowCore.normalize(workflow.steps) },
      steps,
      source: d.source,
      filename: d.filename,
      mode: 'workflow',
      include: false,
      to: 'new',
      route: {
        target: '',
        title: titleOf(ask),
        category: Rooms.category(ask, steps),
        candidates: [],
        reason: L('저장한 배정으로 새 방을 시작해요.', 'Start a new room with this workflow.'),
      },
    };
  }
  function destination(p) {
    return (
      '<div class="destination"><b class="cut">' +
      h(p.workflow.name) +
      '</b><small>' +
      L('새 방 · 배정 호출 없음', 'New room · no CEO call') +
      '</small>' +
      btn('review', count(p.steps.length) + ic('right', 13), 'textbtn') +
      '</div>'
    );
  }
  function flowGraph(r) {
    return (
      '<ol class="wf-trace">' +
      r.steps
        .map((s, i) => {
          const status = r.answers?.[i]?.status;
          const deps = s.needs.length
            ? s.needs.map((n) => String(n + 1)).join(' + ') + ' → ' + (i + 1)
            : L('바로 시작', 'Start');
          return (
            '<li>' +
            btn(
              (r.answers ? 'pick:' : 'wfInspect:') + i,
              stamp(s.team) +
                '<span class="wf-step">' +
                h(label(s, i)) +
                '<small>' +
                h(deps) +
                '</small></span>' +
                '<span class="stretch"></span>' +
                model(s.model) +
                '<small>' +
                effortName(s.effort) +
                '</small>' +
                (status
                  ? '<span class="tag ' +
                    (status === 'done' ? 'green' : status === 'error' ? 'red' : 'amber') +
                    '">' +
                    stateText[status] +
                    '</span>'
                  : ''),
              (r.answers ? ui.pick : ui.preview) === i ? 'wf-picked' : ''
            ) +
            '</li>'
          );
        })
        .join('') +
      '</ol>'
    );
  }
  function feed(r) {
    const planned = !r.answers;
    const i = Math.min(planned ? ui.preview : ui.pick, r.steps.length - 1);
    const a = r.answers?.[i],
      s = r.steps[i];
    const text = planned ? s.reason : a.error || a.message || stateText[a.status];
    return `<div class="conversation wf-feed"><div class="bubble">${h(r.ask)}</div>
      <div class="by">${ic('flow')}<b class="cut">${h(r.workflow.name)}</b><span class="stretch"></span>
        ${planned ? '' : btn('flowUseCopy', ic('undo', 14) + L('새 자료로 반복', 'Run with new input'), 'quiet', '', ui.busy ? 'disabled' : '')}</div>
      ${planned ? flowGraph(r) : FloorView.inline()}
      <div class="stepinfo"><div class="stephead">${stamp(s.team)}<b>${h(label(s, i))}</b>
        <span class="stretch"></span>${icon((planned ? 'planprompt:' : 'prompt:') + i, 'book', L('지시문 보기', 'View prompt'))}</div>
        <div class="stepbody">${a?.text ? formatted(a.text) : '<p>' + h(text) + '</p>'}</div>
      </div></div>`;
  }
  function preview(p) {
    const offline = p.steps.filter((s) => !ui.live.includes(s.model));
    const disabled = Planner.blocked(p.steps);
    const blocked =
      disabled ||
      p.steps.some((_, i) => {
        const prompt = WorkflowCore.prompt(p, i);
        return prompt.length > 48000 || prompt.includes('\0');
      });
    const services = Connections.services(p.steps.map((s) => s.model));
    const text = offline.length
      ? L(
          '미연결 모델이 있어요. 직접 전달하거나 저장한 배정에서 모델을 변경하세요.',
          'A model is offline. Hand off manually or edit the saved workflow.'
        )
      : L(
          services + '에 요청과 자료가 전송돼요. 앞선 결과는 연결한 단계에만 전달해요.',
          services + ' will receive your request and reference. Only dependent steps get earlier results.'
        );
    return (
      rightHead(
        L('배정 확인', 'Review workflow'),
        '<span class="tag blue">' + count(p.steps.length) + '</span>',
        'flow'
      ) +
      '<div class="rbody review"><h2>' +
      h(p.workflow.name) +
      '</h2>' +
      (list().some((w) => w.id === draft().workflow?.id)
        ? btn(
            'flowEdit:' + draft().workflow.id,
            ic('edit', 14) + L('저장한 배정 편집', 'Edit saved workflow'),
            'textbtn'
          )
        : '') +
      '<p>' +
      L(
        '새 채팅방에서 시작해요. CEO에게 다시 묻거나 자동 검수하지 않아요.',
        'Starts in a new room. No CEO planning or automatic review.'
      ) +
      '</p>' +
      '<div class="planrows">' +
      p.steps
        .map(
          (s, i) =>
            '<div class="planrow"><div class="row"><b>' +
            h(label(s, i)) +
            '</b><span class="stretch"></span>' +
            btn('planprompt:' + i, ic('book', 14) + L('지시문', 'Prompt'), 'quiet') +
            '</div><div class="row">' +
            model(s.model) +
            '<small>' +
            effortName(s.effort) +
            '</small>' +
            (!ui.live.includes(s.model) ? '<small>' + L('미연결', 'Offline') + '</small>' : '') +
            '</div>' +
            '<p>' +
            h(
              s.needs.length
                ? L('먼저 받는 결과 · ', 'Inputs · ') + s.needs.map((n) => label(p.steps[n], n)).join(', ')
                : L('바로 시작', 'Starts immediately')
            ) +
            '</p></div>'
        )
        .join('') +
      '</div>' +
      (p.source
        ? btn('reviewsource', L('자료 확인 · ', 'Reference · ') + chars(p.source.length), 'textbtn')
        : '') +
      '<p class="asideNote">' +
      h(text) +
      '</p>' +
      (disabled
        ? '<p class="danger">' + h(Skills.unavailable(disabled)) + '</p>' + Skills.repair(disabled)
        : blocked
          ? '<p class="danger">' +
            L(
              '자료를 줄여 주세요. 지시문은 최대 48,000자예요.',
              'Reduce the material. Prompts are limited to 48,000 characters.'
            ) +
            '</p>'
          : '') +
      '</div><div class="rfoot">' +
      btn('manual', L('직접 전달', 'Manual'), 'pl-btn', '', blocked ? 'disabled' : '') +
      (offline.length
        ? ''
        : btn(
            'run',
            ic('send') + L('실행 · ', 'Run · ') + count(p.steps.length),
            'pl-btn pl-action',
            '',
            blocked ? 'disabled' : ''
          )) +
      '</div>'
    );
  }

  function use(w) {
    if (!w) return;
    if (draft().workflow?.id && draft().workflow.id === w.id) {
      modal.close();
      populate(
        { workflow: structuredClone(w), mode: 'workflow', to: 'new', include: false },
        !!draft().ask.trim()
      );
      return;
    }
    create({
      mode: 'workflow',
      workflow: { id: w.id, name: w.name, steps: WorkflowCore.normalize(w.steps) },
      to: 'new',
      include: false,
      explicitInclude: false,
    });
  }
  function action(key, id) {
    switch (key) {
      case 'flows':
        library();
        break;
      case 'flowCapture':
        begin('', historyRow());
        break;
      case 'flowNew':
        begin('');
        break;
      case 'flowExport':
        exportOne(id);
        break;
      case 'flowEdit':
        begin(id);
        break;
      case 'wfAdd':
        if (working.steps.length < 11) working.steps.push(newStep(working.steps.length));
        edit(null, true);
        break;
      case 'wfRemove': {
        const n = Number(id);
        if (working.steps.length < 2 || !working.steps[n]) break;
        working.steps.splice(n, 1);
        for (const s of working.steps)
          s.needs = s.needs.filter((i) => i !== n).map((i) => (i > n ? i - 1 : i));
        edit();
        break;
      }
      case 'wfSave':
        store();
        break;
      case 'flowDelete':
        confirmBox(
          L('저장한 배정을 삭제할까요?', 'Delete workflow?'),
          L('기존 채팅방과 결과는 유지돼요.', 'Existing rooms and results will stay on this device.'),
          'flowDeleteOK:' + id,
          L('삭제', 'Delete'),
          true
        );
        break;
      case 'flowDeleteOK':
        db.workflows = list().filter((w) => w.id !== id);
        flush();
        renderSide();
        library();
        break;
      case 'flowUse':
        use(list().find((w) => w.id === id));
        break;
      case 'flowUseCopy':
        use(historyRow()?.workflow);
        break;
      case 'wfInspect':
        ui.preview = Number(id);
        renderFeed();
        break;
      case 'wfExit':
        populate({ mode: Executive.defaultMode(), workflow: undefined, to: 'new', include: false });
        break;
      default:
        return false;
    }
    return true;
  }
  return { link, library, saveButton, plan, destination, feed, preview, action, title, outline };
})();
