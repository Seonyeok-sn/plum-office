'use strict';
// JSON imports remain inert. They never enter routing, prompt construction or usage totals.
const Archive = (() => {
  const title = L('로컬 자료', 'Local data');
  const subtitle = L('읽기 전용', 'Read-only');
  const button = () =>
    btn(
      'archive',
      ic('backup') + title + '<span class="stretch"></span>' + ic('right', 14),
      'directory data-button'
    );
  const canSave = () => db.items.filter((t) => t.turns.length);
  const count = (rooms, workflows) =>
    L(
      '채팅방 ' + rooms + '개 · 저장한 배정 ' + workflows + '개',
      rooms +
        (rooms === 1 ? ' room' : ' rooms') +
        ' · ' +
        workflows +
        (workflows === 1 ? ' workflow' : ' workflows')
    );
  function explain(message) {
    popup(
      title,
      '<p role="alert">' + h(message) + '</p>',
      btn('archive', L('돌아가기', 'Back'), 'pl-btn pl-action')
    );
  }
  const shared = () => (db.workflows || []).filter(ArchiveCore.portable);
  function open() {
    const n = canSave().length,
      w = shared().length;
    const action = (key, label, enabled) => btn(key, label, 'pl-btn', '', enabled ? '' : 'disabled');
    popup(
      title,
      `
      <section class="archive-group">
        <h3>${L('내보내기', 'Export')} <small>${count(n, w)}</small></h3>
        <p>${L(
          '전송한 요청과 단계별 답변, 편집한 결과를 일반 JSON 파일로 저장해요. 저장한 배정에는 이름과 설정만 들어가요. 초안, 연결 설정, 사용량은 빠져요.',
          'Save submitted requests, step replies and edited results as plain JSON. Workflows include names and settings only. Drafts, connections and usage are excluded.'
        )}</p>
        ${Planner.store?.state.custom.length ? '<p class="archive-notice">' + L('부서와 스킬 설정, 추가 부서를 쓰는 배정은 이 기기에만 남아요. 대화 속 추가 부서는 이름만 기록해요.', 'Team and skill settings and workflows using custom teams stay on this device. Transcripts keep custom teams as labels only.') + '</p>' : ''}
        <label><input type="checkbox" id="keepSource">${L('첨부한 참고 자료와 이전 대화 맥락 포함', 'Include reference text and earlier context')}</label>
        <p class="archive-notice">${L(
          '암호화되지 않아요. 첨부 자료를 빼도 제목이나 답변에 민감한 내용이 남을 수 있어요.',
          'Files are not encrypted. Titles and answers can contain private text even when references are excluded.'
        )}</p>
        <div class="archive-actions">${action('exportRoom', L('현재 방만', 'This room'), current().turns.length)}${action('exportFlows', L('저장한 배정만', 'Workflows only'), w)}${action('exportAll', L('전체 내보내기', 'Export all'), n + w)}</div>
      </section>
      <section class="archive-group">
        <h3>${L('가져오기', 'Import')}</h3>
        <p>${L(
          'Plum Office JSON 파일을 확인한 뒤 새 항목만 추가해요. 기존 방을 덮어쓰지 않아요. 가져온 방은 읽기 전용이며 자동 배정에서 제외돼요.',
          'Review a Plum Office JSON file and add new items only. Existing rooms are preserved. Imported rooms are read-only and excluded from routing.'
        )}</p>
        <div class="archive-actions">${action('importFile', ic('folder', 15) + L('파일 선택', 'Choose file'), true)}<small>JSON · 12 MiB</small></div>
      </section>`,
      btn('close', L('닫기', 'Close'), 'pl-btn pl-action'),
      'archive-dialog'
    );
  }
  function write(scope) {
    try {
      const rooms = scope === 'exportFlows' ? [] : scope === 'exportRoom' ? [current()] : canSave();
      const workflows = scope === 'exportRoom' ? [] : shared();
      const json = ArchiveCore.encode(rooms, workflows, !!$('keepSource')?.checked);
      modal.close();
      saveArtifact('exportBackup', json, 'plum-office.json', 'application/json');
    } catch (err) {
      explain(err.message);
    }
  }
  function preview(decoded) {
    const changes = () =>
      ArchiveCore.additions(decoded, db.items, db.workflows || [], makeTask, () => crypto.randomUUID());
    const { rooms, routes } = changes();
    if (!rooms.length && !routes.length)
      return explain(L('같은 내용이 이미 이 기기에 있어요.', 'All items are already on this device.'));
    const names = rooms.map((t) => t.title);
    const roomList = rooms.length
      ? '<ul class="archive-list">' +
        names
          .slice(0, 12)
          .map((n) => '<li class="cut">' + h(n) + '</li>')
          .join('') +
        (names.length > 12 ? '<li>+' + (names.length - 12) + '</li>' : '') +
        '</ul>'
      : '';
    const review = routes
      .map(
        (w) =>
          '<details class="wf-import"' +
          (routes.length === 1 ? ' open' : '') +
          '><summary><b>' +
          h(w.name) +
          '</b><small>' +
          h(Connections.services(w.steps.map((step) => step.model))) +
          ' · ' +
          L(w.steps.length + '단계', w.steps.length + (w.steps.length === 1 ? ' step' : ' steps')) +
          '</small></summary>' +
          Workflows.outline(w) +
          '</details>'
      )
      .join('');
    const intro = L('새 항목을 추가할까요?', 'Add these items?');
    popup(
      intro,
      '<p>' +
        h(count(rooms.length, routes.length)) +
        '</p>' +
        roomList +
        review +
        '<p>' +
        L(
          '이 기기에만 저장해요. 가져온 방을 읽거나 배정을 확인하는 동안 모델을 호출하지 않아요.',
          'Stored on this device. Importing rooms and reviewing workflows make no model calls.'
        ) +
        '</p>',
      btn('archive', L('취소', 'Cancel'), 'quiet') +
        '<button type="button" id="importConfirm" class="pl-btn pl-action">' +
        L('추가', 'Import') +
        '</button>'
    );
    $('importConfirm').onclick = () => {
      try {
        const add = changes();
        const next = {
          ...db,
          items: [...add.rooms, ...db.items],
          workflows: [...add.routes, ...(db.workflows || [])],
        };
        if (add.rooms.length) next.current = add.rooms[0].id;
        // Publish the new state only after quota checks and the atomic storage write.
        persist(next);
        clearTimeout(saveTimer);
        db = next;
        ui.problem = false;
        if (add.rooms.length) openTask(add.rooms[0]);
        else {
          renderSide();
          Workflows.library();
        }
        toast(L('자료를 추가했어요.', 'Imported successfully.'));
      } catch {
        explain(
          L(
            '저장할 수 없어 추가하지 않았어요. 다른 창에서 변경했는지, 저장 공간이 있는지 확인하세요.',
            'Nothing was imported. Check local storage or changes in another window.'
          )
        );
      }
    };
  }
  const fileInput = document.getElementById('archiveFile');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    const panel = $('keepSource');
    if (!file || !panel || !modal.open) return;
    try {
      if (file.size > ArchiveCore.limit)
        throw Error(L('12 MiB 이내의 파일을 선택해 주세요.', 'Choose a file up to 12 MiB.'));
      let raw;
      try {
        raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      } catch {
        throw Error(L('UTF-8 JSON 파일을 선택해 주세요.', 'Choose a UTF-8 JSON file.'));
      }
      if (modal.open && panel.isConnected) preview(ArchiveCore.decode(raw));
    } catch (err) {
      if (modal.open && panel.isConnected) explain(err.message);
    }
  });
  function action(key) {
    switch (key) {
      case 'archive':
        open();
        break;
      case 'exportRoom':
      case 'exportFlows':
      case 'exportAll':
        write(key);
        break;
      case 'importFile':
        fileInput.click();
        break;
      case 'markdown':
        saveArtifact('exportMarkdown', chosenDoc(), 'result.md', 'text/markdown');
        break;
      default:
        return false;
    }
    return true;
  }
  function feed(r) {
    return `<div class="conversation archive-feed">
      <div class="bubble"><div>${h(r.ask)}</div>${r.source ? btn('source', ic('attach', 15) + L('자료 보기', 'View reference'), 'filelink') : ''}</div>
      <div class="by">${ic('backup', 18)}<b>${L('가져온 대화', 'Imported conversation')}</b><span class="tag blue">${subtitle}</span></div>
      <p>${L('자동 배정과 사용량에 포함되지 않아요.', 'Excluded from routing and usage totals.')}</p>
      ${r.steps
        .map(
          (s, i) => `<details>
        <summary>${stamp(s.team)} <b>${h(teamName(s.team))}</b> ${h(skillLabel(s.team, s.skill))} · ${h(models[s.model])} · ${h(stateText[r.answers[i].status])}</summary>
        <pre>${h(r.answers[i].text)}</pre>
      </details>`
        )
        .join('')}
    </div>`;
  }
  function result(r) {
    const web = finalStep(r).web;
    const text = r.doc
      ? h(r.doc)
      : L(
          '이 요청에 저장된 최종 결과가 없어요. 왼쪽에서 단계별 답변을 확인하세요.',
          'No final result was saved. Open the task to review the individual replies.'
        );
    return (
      rightHead(
        web ? L('HTML 원문', 'HTML source') : L('저장된 결과', 'Saved result'),
        '<span class="tag blue">' + subtitle + '</span>'
      ) +
      '<div class="rbody archive-content"><pre>' +
      text +
      '</pre></div><div class="rfoot">' +
      (r.doc
        ? icon('copy', 'copy', L('결과 복사', 'Copy result')) +
          (!web ? icon('markdown', 'download', L('Markdown 저장', 'Save Markdown')) : '') +
          '<span class="stretch"></span>' +
          btn('toSource', ic('attach', 14) + L('새 요청에 첨부', 'Use in a new request'), 'pl-btn')
        : '') +
      '</div>'
    );
  }
  return { button, action, feed, result };
})();
