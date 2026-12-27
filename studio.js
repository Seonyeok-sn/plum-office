'use strict';
let exportId = '';
const inProgress = new Map();
function deskHome() {
  return typeof FloorView === 'undefined' ? '' : FloorView.home();
}
function fastPlan(s) {
  return `<div class="fastplan"><div class="by"><span class="lightIcon">${ic('auto', 20)}</span><b>${L('빠른 답변', 'Quick answer')}</b>${model(s.model)}<span class="tag green">${L('낮은 추론', 'Low effort')}</span></div><p>${L('별도 팀 회의 없이 한 번에 답해요.', 'One model call, with no planning step.')}</p></div>`;
}
// Only use a single explicit upper bound from the current request. A length
// mentioned in a reference, an earlier turn or an agent's plan is not a rule.
function requestedCharacterLimit(request) {
  if (typeof request !== 'string') return null;
  const amounts = request.matchAll(/(?<!\d)(?<!\d[.,])(\d[\d,.]*)\s*(글자|문자|자|characters?\b|chars?\b)/gi);
  const match = amounts.next().value;
  if (!match || !amounts.next().done) return null;
  if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(match[1])) return null;
  const max = Number(match[1].replaceAll(',', ''));
  if (!Number.isSafeInteger(max)) return null;
  const before = request.slice(0, match.index).trimEnd();
  const after = request.slice(match.index + match[0].length).trimStart();
  const upper = match[2].endsWith('자')
    ? /최대\s*[:：]?$/.test(before) || /^(?:이내|이하|까지|를?\s*넘지\s*않)/.test(after)
    : /\b(?:at most|up to|no (?:more|longer) than|max(?:imum)?(?: length)?(?: of)?|within|(?:upper )?limit of|do not exceed)[: ]*$/i.test(
        before
      ) ||
      /\blimit(?:ed)?(?: (?:the |your )?(?:entire |whole |final )?(?:output|answer|reply|response|text|html))? to$/i.test(
        before
      ) ||
      /^(?:max(?:imum)?|at most|or (?:fewer|less))\b/i.test(after);
  if (!upper) return null;

  // A page specification may mention titles and buttons in earlier sentences.
  // Check section names in the sentence with the limit, and multiple-output
  // instructions across the full request.
  const stop = /[.!?。！？;]/;
  const sentence = before.split(stop).at(-1) + ' ' + after.split(stop, 1)[0];
  const ambiguous = [
    // A malformed number, range, approximation or quoted explanation.
    /(?:\d(?:\s*(?:부터|에서|내지|to|or|and|,))?|[+\-~–—…/，]|(?:^|\s)약|\b(?:about|roughly|around|approximately))$/i.test(
      before
    ),
    /^(?:씩|[~–—/]|(?:이내|이하)(?:가|는|로|라는)?\s*(?:아니|아님|뜻|의미|대신|씩)|[”"’']?\s*mean\b)/i.test(
      after
    ),
    /최소|이상|미만|내외|안팎|정도|제외|빼고|불포함|무시|제한\s*없이/.test(request),
    /^(?:이내|이하)?\s*(?:로|는|가)?\s*(?:말고|하지\s*마)/.test(after),
    // Limits for a field, a paragraph, or several deliverables.
    /(?:^|\s)각(?:각|\s)|마다|줄당|개당|\b(?:each|per|every|versions|variants|alternatives)\b/i.test(request),
    /제목|본문|항목|문단|단락|문장|목차|섹션|첫\s*줄|캡션|해시태그|서론|결론|도입부|꼬리말|버튼|부분|구역/.test(
      sentence
    ),
    /(?:(?<!\d)\d+|두|세|네|다섯|여섯|일곱|여덟|아홉|열|여러)\s*(?:개|가지|종|건|편|줄|버전|단어|바이트)|[가-힣](?:별로|당)\s|자\s*씩/.test(
      request
    ),
    /\b(?:at least|min(?:imum)?|between|excluding|excluded|except|without (?:counting|spaces|whitespace|markup|html)|ignore|instead|rather than|do not count|not counting|separate|another)\b/i.test(
      request
    ),
    /\b(?:body|intro(?:duction)?|outro|conclusion|buttons?|footers?|headers?|subtitles?|subjects?|labels?)\b/i.test(
      sentence
    ),
    /\b(?:and|then|also|plus)\s+(?:a |an |the )?(?:summary|description|blurb|draft|post)\b|[.;]\s*(?:the )?summary\b/i.test(
      request
    ),
    /\b(?:titles?|headlines?|headings?|sections?|paragraphs?|sentences?|lines?|rows?|items?|fields?|bullets?|captions?|hashtags?|parts?)\b/i.test(
      sentence
    ),
    /\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten|several|multiple)\s+[a-z]+s\b/i.test(
      before + ' ' + after
    ),
  ];
  return ambiguous.some(Boolean) ? null : max;
}

function measureResult(r, text, limit) {
  // JavaScript string iteration counts Unicode code points, including spaces,
  // line endings and the markup in a website's unmodified source.
  let n = 0;
  for (const _ of text) n++;
  if (!limit) return { label: chars(n), over: false };
  const over = n > limit;
  let label = unit(n) + ' / ' + chars(limit);
  if (over) label += ' · ' + chars(n - limit) + L(' 초과', ' over');
  if (finalStep(r).web) label += L(' · HTML 태그 포함', ' · HTML markup included');
  return { label, over };
}

function resultCounter(r, text, slot = 'result') {
  const limit = requestedCharacterLimit(r.work || r.ask);
  if (!limit && slot !== 'result') return '';
  const { label, over } = measureResult(r, text, limit);
  if (!limit) return '<small id="count">' + h(label) + '</small>';
  const target =
    slot === 'result'
      ? 'id="count" role="status" aria-atomic="true"'
      : slot === 'compare'
        ? ''
        : 'data-count-turn="' + slot + '"';
  const tip = L(
    '공백과 줄바꿈도 포함해 원문을 유니코드 코드 포인트 단위로 셉니다.',
    'Counts Unicode code points in the source, including spaces and line breaks.'
  );
  return (
    '<small ' +
    target +
    ' class="resultLimit' +
    (over ? ' overLimit' : '') +
    '" title="' +
    h(tip) +
    '">' +
    h(label) +
    '</small>'
  );
}

function updateResultCounter(r, turn) {
  const { label, over } = measureResult(r, r.doc, requestedCharacterLimit(r.work || r.ask));
  for (const node of document.querySelectorAll('#count, [data-count-turn="' + turn + '"]')) {
    node.classList.toggle('overLimit', over);
    if (node.textContent !== label) node.textContent = label;
  }
}
function htmlPart(raw) {
  if (typeof raw !== 'string') return '';
  // Prefer the full document. A closing tag can appear literally in a script,
  // example or comment before the actual end of a self-contained page.
  const start = raw.search(/(?:<!doctype\s+html[^>]*>\s*)?<html\b[^>]*>/i);
  if (start < 0) return '';
  const end = /<\/html\s*>/gi;
  let match,
    stop = 0;
  end.lastIndex = start;
  while ((match = end.exec(raw))) stop = match.index + match[0].length;
  return stop ? raw.slice(start, stop) : '';
}
function staticFrame(source, title = L('웹사이트 정적 미리보기', 'Static website preview')) {
  // Parse only in inert template contents. Render into an isolated, scriptless opaque origin.
  const tmp = document.createElement('template');
  tmp.innerHTML = source;
  const drop =
    'script,iframe,frame,frameset,object,embed,applet,portal,link,meta,base,foreignObject,template,audio,video,source,track,noscript,animate,animateMotion,animateTransform,set,math,use';
  for (const el of tmp.content.querySelectorAll(drop)) el.remove();
  for (const el of tmp.content.querySelectorAll('*')) {
    for (const a of [...el.attributes])
      if (
        /^on|^(?:idref|autofocus|contenteditable|srcdoc|srcset|src|href|xlink:href|formaction|action|target|download|ping|poster|data|background|manifest|is|nonce)$/i.test(
          a.name
        )
      )
        el.removeAttribute(a.name);
  }
  const csp =
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'none'; frame-src 'none'";
  const doc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html{background:white;color:#121212}</style></head><body>${tmp.innerHTML}</body></html>`;
  return `<iframe title="${h(title)}" referrerpolicy="no-referrer" sandbox="" srcdoc="${h(doc)}"></iframe>`;
}
function webResult(r) {
  const html = htmlPart(r.doc);
  return (
    rightHead(
      L('웹사이트', 'Website'),
      `<span class="tag green">${r.issue ? L('검수 미완료', 'Review incomplete') : r.external ? L('직접 전달', 'Manual') : L('완료', 'Done')}</span>`,
      'seo'
    ) +
    `<div class="docbar">${tabs({ read: L('미리보기', 'Preview'), edit: L('HTML 편집', 'Edit HTML') }, ui.edit ? 'edit' : 'read', 'view')}<span class="stretch"></span>${compareAgain(r)}${icon('original', 'undo', L('처음 결과로 되돌리기', 'Restore original'), r.doc === original(r) ? 'disabled' : '')}${icon('copy', 'copy', L('코드 복사', 'Copy code'))}${btn('export', ic('file') + L('HTML 저장', 'Save HTML'), 'pl-btn pl-action', '', html ? '' : 'disabled')}</div>
 ${ui.edit ? `<textarea id="doc" class="codeEdit" spellcheck="false" aria-describedby="count" aria-label="${L('HTML 편집', 'Edit HTML')}">${h(r.doc)}</textarea>` : html ? `<div class="webpane">${staticFrame(html)}</div>` : `<div class="rbody"><p>${L('완성된 HTML 문서가 없어 응답 원문을 보여드려요.', 'No complete HTML document. Showing the original reply.')}</p><article class="reading">${Blocks.render(r.doc)}</article></div>`}
 <div class="rfoot">${resultCounter(r, r.doc)}<small class="desktop">${L('정적 보기 · 스크립트와 외부 연결 꺼짐', 'Static preview · scripts and network off')}</small><span class="stretch"></span>${btn('toSource', ic('attach', 14) + L('새 업무에 첨부', 'Use in new request'), 'quiet')}</div>`
  );
}
let exportTimer;
function saveArtifact(op, text, name, mime) {
  if (exportId) {
    toast(L('먼저 열린 저장 창을 닫아 주세요.', 'Finish the current save first.'));
    return;
  }
  if (!text) return;
  if (ArchiveCore.byteLength(text) > ArchiveCore.limit) {
    toast(L('12 MiB를 넘는 자료는 나누어 저장하세요.', 'Split files larger than 12 MiB.'));
    return;
  }
  try {
    if (window.chrome?.webview) {
      exportId = crypto.randomUUID();
      exportTimer = setTimeout(() => {
        exportId = '';
        toast(
          L(
            '저장 결과를 확인하지 못했어요. 파일을 확인하세요.',
            'No response from the save dialog. Check your files.'
          )
        );
      }, 180000);
      window.chrome.webview.postMessage({ op, id: exportId, text });
    } else {
      const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=UTF-8' }));
      const a = document.createElement('a');
      a.download = name;
      a.href = url;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  } catch {
    exportId = '';
    clearTimeout(exportTimer);
    toast(L('파일을 저장할 수 없어요.', 'Could not save the file.'));
  }
}
function saveHtml() {
  const html = htmlPart(historyRow()?.doc || '');
  if (!html) {
    toast(L('전체 HTML 문서가 있어야 해요.', 'A complete HTML document is required.'));
    return;
  }
  if (html.length > 300000) {
    toast(
      L(
        '문서가 너무 길어요. 코드를 복사해 주세요.',
        'This document is too long to save. Copy the code instead.'
      )
    );
    return;
  }
  saveArtifact('exportHtml', html, 'index.html', 'text/html');
}
window.chrome?.webview?.addEventListener('message', (e) => {
  const msg = e.data;
  if (!exportId || msg?.type !== 'exported' || msg.id !== exportId) return;
  clearTimeout(exportTimer);
  exportId = '';
  toast(
    msg.status === 'done'
      ? L('파일을 저장했어요.', 'File saved.')
      : msg.status === 'canceled'
        ? L('저장을 취소했어요.', 'Save canceled.')
        : isMac
          ? L(
              '저장하지 못했어요. 이 Mac에서 쓰기 권한이 있는 폴더를 선택해 주세요.',
              'Could not save. Choose a folder you can write to on this Mac.'
            )
          : L(
              '저장하지 못했어요. 앱 폴더 밖의 로컬 위치를 선택해 주세요.',
              'Could not save. Choose a local folder outside the app.'
            )
  );
});
function slotsFor(r) {
  return r.steps[0].join || r.mode === 'compare' ? 2 : 1;
}
function displayPlan(r) {
  return r.steps[0].join
    ? r.steps
        .slice(0, 2)
        .map((s) => teamName(s.team))
        .join(' + ') +
        ' → ' +
        teamName(r.steps[2].team)
    : r.steps
        .map((s) => (isCompare(r) ? models[s.model] : teamName(s.team)))
        .join(isCompare(r) ? '  +  ' : '  →  ');
}
function shortCuts(r) {
  const list = finalStep(r).web
    ? [
        ['mobile', L('모바일 보완', 'Improve mobile')],
        ['color', L('색상 변경', 'Change colors')],
      ]
    : r.steps[0].quick
      ? [
          ['explain', L('쉽게 설명', 'Simplify')],
          ['short', L('더 짧게', 'Shorten')],
        ]
      : ['research', 'expert', 'growth'].includes(finalStep(r).team)
        ? [
            ['table', L('표로 비교', 'Compare in a table')],
            ['todo', L('할 일로 정리', 'Make a checklist')],
          ]
        : [
            ['short', L('더 짧게', 'Shorten')],
            ['polish', L('문장 다듬기', 'Polish')],
          ];
  return list.map(([id, n]) => btn('quick:' + id, n, 'shortcut')).join('');
}
const quickPhrases = {
  mobile: L(
    '모바일에서도 잘 보이게 웹페이지를 수정하고 전체 HTML을 다시 만들어 줘.',
    'Improve the mobile layout and return the complete HTML.'
  ),
  color: L(
    '웹페이지의 강조색을 파란색으로 바꿔 줘. 수정한 전체 HTML을 줘.',
    'Change the accent color to blue and return the complete HTML.'
  ),
  explain: L('방금 답변을 더 쉽게 풀어 줘.', 'Explain that answer in simpler terms.'),
  table: L('이 내용을 비교표로 정리해 줘.', 'Turn this into a comparison table.'),
  todo: L('실행할 일을 체크리스트로 뽑아 줘.', 'Turn the next steps into a checklist.'),
  short: L('이 내용의 핵심만 세 줄로 요약해 줘.', 'Summarize the key points in three lines.'),
  polish: L(
    '사실과 뜻을 유지하면서 자연스러운 한국어로 문장을 다듬어 줘.',
    'Polish this in natural English without changing facts or meaning.'
  ),
};
function lightPanel(r) {
  const s = r.steps[0],
    native = ui.live.includes(s.model),
    blocked = r.wait || (native && pipe.freeSlots < 1);
  const action = r.creation ? L('방 만들고 실행', 'Create and run') : L('바로 묻기', 'Ask now');
  return (
    rightHead(
      L('빠른 질문', 'Quick question'),
      '<span class="tag blue">' + L('1회', '1 call') + '</span>',
      'auto'
    ) +
    `<div class="rbody quickbox">${destination(r, true)}${fastPlan(s)}
 <div class="fine">${btn('planprompt:0', ic('book') + L('지시문 보기', 'View prompt'), 'quiet')}${r.source ? btn('reviewsource', L('자료 ', 'Reference · ') + chars(r.source.length), 'textbtn') : ''}</div>
 <div class="asideNote">${blocked ? L('다른 작업이 끝나면 질문할 수 있어요.', 'Wait until a slot is free.') : native ? L('‘' + action + '’ 버튼을 누르면 ' + Connections.services([s.model]) + '에 한 번 전송돼요.', '“' + action + '” sends one request to ' + Connections.services([s.model]) + '.') : L('직접 전달로 지시문을 복사하고 받은 답을 붙여 넣을 수 있어요.', 'Use Manual to copy the prompt and paste a reply.')} ${L('웹 검색은 사용하지 않아요.', 'Web search is off.')}</div>
 ${btn('mode:relay', ic('team') + L('여러 팀에 맡기기', 'Use multiple teams'), 'quiet')}</div>
 <div class="rfoot">${historyRow() ? btn('back', L('돌아가기', 'Back'), 'quiet') : ''}<span class="stretch"></span>${btn('manual', L('직접 전달', 'Manual'), 'pl-btn ' + (!native ? 'pl-action' : ''), '', r.wait ? 'disabled' : '')}${native ? btn('run', ic('send') + action, 'pl-btn pl-action', '', blocked ? 'disabled' : '') : ''}</div>`
  );
}
function refreshSubmit() {
  const d = draft(),
    b = $('review');
  if (!b) return;
  const ready = !!d.ask.trim() && !ui.busy && !roomPending();
  const p = ready ? availableSteps() : null;
  updateDestination(p);
  if (p?.ceoPlan) return ExecutiveView.submit(p, b);
  if (!ready && Executive.enabled(d)) {
    b.disabled = true;
    b.dataset.do = 'review';
    b.innerHTML =
      (ui.busy
        ? L('진행 중', 'Running')
        : historyRow()?.awaiting
          ? L('배정 대기', 'Awaiting approval')
          : Executive.policy().pause
            ? L('배정만 받기', 'Plan only')
            : L('CEO에게 전달', 'Send to CEO')) + ic('send', 15);
    b.title = L('질문을 입력한 뒤 CEO에게 전달하세요.', 'Enter a request to send to the CEO.');
    return;
  }
  const roomOnly = p?.creation && !p.work;
  const quick =
    p?.steps[0]?.quick && !p.wait && ui.live.includes(p.steps[0].model) && !p.source && p.ask.length <= 3000;
  b.disabled = !ready;
  b.dataset.do = roomOnly ? 'createRoom' : quick ? 'instant' : 'review';
  b.innerHTML =
    (roomOnly
      ? L('방 만들기 ', 'Create room ')
      : quick
        ? p.creation
          ? L('방 만들고 실행 · 1회 ', 'Create and run · 1 call ')
          : L('바로 묻기 · 1회 ', 'Ask now · 1 call ')
        : (ui.review || !historyRow()) && innerWidth > 820 && ready
          ? L('배정 보기 ', 'View plan ')
          : L('배정 확인 ', 'Review plan ')) + ic(roomOnly ? 'plus' : quick ? 'send' : 'arrow', 15);
  b.setAttribute('aria-keyshortcuts', 'Enter');
  b.title =
    (roomOnly
      ? L('Enter로 모델 호출 없이 방을 만들어요.', 'Press Enter to create a room without a model call.')
      : quick
        ? L('Enter로 질문을 한 번 전송해요.', 'Press Enter to send one request.')
        : L('Enter로 배정을 확인해요.', 'Press Enter to review the plan.')) +
    L(
      ` Shift+Enter로 줄을 바꾸고 ${shortcut('Enter')}로 배정만 확인할 수 있어요.`,
      ` Shift+Enter for a new line. ${shortcut('Enter')} to review before sending.`
    );
  const key = $('submitKey');
  if (key) key.title = b.title;
}
