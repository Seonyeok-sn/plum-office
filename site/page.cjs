'use strict';
const { icon, logo, blueprint } = require('./blueprint.cjs');
const { benchmark } = require('./benchmark.cjs');
const { skills } = require('./skills.cjs');
const filename = (f) => f.name;
const size = (f) => (f.bytes / 1048576).toFixed(2) + ' MiB';

function tour({ t, rel, lang, attachment }) {
  const short = [
    t('인계', 'Handoff'),
    t('승인', 'Plan'),
    t('모델', 'Model'),
    t('스킬', 'Skills'),
    t('비교', 'Usage'),
  ];
  const scenes = [
    [
      'handoff',
      t('팀이 일하는 과정', 'Watch the handoff'),
      t(
        '디자인팀과 마케팅팀, SEO팀이 각자 준비한 내용을 제품개발팀이 받아 하나의 웹페이지로 만듭니다.',
        'Design, Marketing and SEO work in parallel. Product combines their contributions into a single web page.'
      ),
      t(
        '도면에 표시된 세 팀의 인계 경로와 작업 중인 제품개발팀',
        'Office floor showing three handoff paths to Product'
      ),
    ],
    [
      'approval',
      t('보내기 전 확인', 'Approve the plan'),
      t(
        'CEO가 요청을 읽고 부서와 모델을 추천합니다. 각 부서에 보낼 내용과 예상 호출 수를 확인한 뒤 진행하세요.',
        'The CEO reads your request and proposes teams and models. Check what each team will see and the expected call count before continuing.'
      ),
      t(
        '부서별 담당 업무와 전달 범위를 확인하는 화면',
        'Approval view with assignments and the information each team will receive'
      ),
    ],
    [
      'editor',
      t('담당 모델 바꾸기', 'Adjust each step'),
      t(
        '간단한 설명은 가벼운 모델에, 마지막 편집은 원하는 모델에 맡기세요. 지시문과 추론량을 바꿔도 다시 배정할 필요가 없습니다.',
        'Use a lighter model for a short brief and your preferred editor for the final pass. Revise the instructions or effort without another planning call.'
      ),
      t(
        '팀별 지시문과 모델, 추론량을 바꿀 수 있는 편집기',
        'Editor with model, effort and team instructions'
      ),
    ],
    [
      'skills',
      t('팀과 스킬 관리', 'Teams and skills'),
      t(
        '공유받은 설치 명령이나 GitHub 주소를 붙여 넣으세요. SKILL.md 원문과 참고 문서를 읽고, 필요한 팀의 업무에만 연결할 수 있습니다.',
        'Paste a shared command or GitHub link. Inspect SKILL.md and its references, then choose which teams and assignments receive the text.'
      ),
      t(
        '로컬 스킬의 원문과 파일 목록, 디자인팀 업무에 연결하는 화면',
        'A local SKILL.md in the installer with a link to Interface design'
      ),
    ],
    [
      'comparison',
      t('두 실행 비교', 'Compare two runs'),
      t(
        '같은 업무를 다시 했다면 두 번의 사용량을 비교하세요. 제공자가 보낸 금액과 기준 단가로 환산한 값을 따로 볼 수 있습니다.',
        'Compare two runs side by side. See token counts and estimates separately from any amount reported by a provider.'
      ),
      t(
        '첫 배정과 재사용의 토큰 및 환산액을 나란히 비교하는 화면',
        'Comparison of the initial and saved workflows, with token and cost details'
      ),
    ],
  ];
  return `<section id="tour" class="tour section frame" aria-labelledby="tour-title">
   <div class="section-key">01 <span>/</span> ${t('앱 둘러보기', 'Product tour')}</div>
   <div class="tour-grid"><div class="tour-controls"><h2 id="tour-title">${t('팀과 모델을 <br>직접 조정하세요.', 'Stay in control <br>of every step.')}</h2>
   <div class="tour-static">${scenes.map(([name, label, detail]) => `<a href="${rel}assets/${name}-${lang}.png"><strong>${label} ↗</strong><span>${detail}</span></a>`).join('')}</div>
   <div class="scene-list js-only" role="group" aria-label="${t('앱 화면 선택', 'Select an app view')}">
    ${scenes.map(([name, label, detail], i) => `<button data-scene="${name}" data-title="${label}" aria-pressed="${!i}" aria-controls="shot-${name}"><span><b>0${i + 1}</b><span>${label}</span><span class="short-title">${short[i]}</span>${icon('next', 17)}</span><span class="scene-caption">${detail}</span></button>`).join('')}
   </div><p id="tour-mobile" aria-live="polite">${scenes[0][2]}</p></div>
   <div class="viewer" data-closeup="true">
    <div class="view-actions js-only">
      <span><i></i>${t('실제 앱 화면', 'Inside the app')}</span>
      <div role="group" aria-label="${t('표시 범위', 'Screenshot framing')}">
       <button data-closeup-choice="true" aria-pressed="true">${t('주요 부분', 'Detail')}</button>
       <button data-closeup-choice="false" aria-pressed="false">${t('전체', 'Full view')}</button>
      </div>
      <button data-open-shot>${icon('expand', 15)} ${t('확대', 'Enlarge')}</button>
    </div>
    ${scenes
      .map(
        (
          [name, label, detail, alt],
          i
        ) => `<a id="shot-${name}" class="shot" href="${rel}assets/${name}-${lang}.png" data-image="${name}" ${!i ? '' : 'hidden'} aria-label="${t('크게 보기', 'Enlarge')} · ${alt}">
     <img src="${rel}assets/${name}-detail-${lang}.png" alt="${alt}" width="1500" height="942" loading="lazy" decoding="async"><span>${icon('expand', 17)}</span></a>`
      )
      .join('')}
     <div class="shot-credit">${t('모의 대화와 실측 기록을 재생한 앱 화면입니다.', 'App views use sample conversations and recorded usage.')}</div>
   </div></div>
   <section class="editions" id="examples" aria-labelledby="edition-title">
      <div class="edition-head"><h3 id="edition-title">${t('한밤책방 낭독회, 두 가지 디자인', 'One reading night, two designs')}</h3>
      <p>${t('같은 행사 내용을 두 가지 스타일로 다시 만들었습니다. 아래 사용량 실험의 원본은 따로 보관했습니다.', 'Two new takes on the same event. The usage study below keeps the original responses.')}</p></div>
      <div class="edition-grid">${['night', 'paper']
        .map((type, i) => {
          const name = i
            ? t('활판 포스터', 'Letterpress poster')
            : t('달빛 아래 책방', 'Bookshop by moonlight');
          const file = 'assets/reading-' + type + '-' + lang;
          return `<article><a class="edition-open" href="${rel}${file}.html" target="_blank" rel="noopener">
        <img src="${rel}${file}.png" alt="" loading="lazy" width="1360" height="844">
        <h4>${name} ${icon('external', 16)}</h4></a>
        <a class="edition-save" href="${rel}${file}.html" ${attachment(file + '.html')} aria-label="${name} HTML ${t('저장', 'download')}">${icon('download', 16)} HTML</a></article>`;
        })
        .join('')}</div>
    </section>
   <dialog id="lightbox" aria-label="${t('확대한 앱 화면', 'Enlarged app view')}">
    <div class="light-tools"><strong aria-live="polite"></strong><button class="icon-button" data-fit aria-label="${t('세부 확대', 'Zoom in')}" aria-pressed="false">${icon('zoom')}</button><button data-prev aria-label="${t('이전 화면', 'Previous view')}" class="icon-button">${icon('next')}</button><button data-next aria-label="${t('다음 화면', 'Next view')}" class="icon-button">${icon('next')}</button><button data-close class="icon-button" aria-label="${t('닫기', 'Close')}" autofocus>${icon('close', 20)}</button></div>
    <div class="light-body" tabindex="0" role="group" aria-label="${t('확대한 이미지', 'Enlarged image')}"><img alt=""></div>
   </dialog>
 </section>`;
}

function downloads({ t, version, rel, win, mac, source, lang, attachment }) {
  const rows = [
    [
      win,
      'windows',
      'win',
      'Windows x64',
      t('발행자 서명 없음', 'Unsigned'),
      t(
        'Windows 10/11, .NET Framework 4.8, WebView2가 필요합니다. 한 폴더에 모두 풀고 Plum Office.exe를 여세요.',
        'Windows 10/11 x64, .NET Framework 4.8 and WebView2 Runtime. Extract all files into one folder and open Plum Office.exe.'
      ),
    ],
    [
      mac,
      'mac',
      'mac',
      'macOS 14+',
      t('실기 미검증', 'Untested'),
      t(
        'Apple Silicon과 Intel용입니다. 임시 서명만 있으며 Apple 개발자 ID 서명과 공증은 없습니다. 실제 Mac에서는 아직 테스트하지 않았습니다.',
        'For Apple Silicon and Intel. Ad hoc signature only, without Developer ID signing or Apple notarization. Not tested on a physical Mac.'
      ),
    ],
    [
      source,
      'source',
      'code',
      t('소스 코드', 'Source code'),
      'MIT',
      t(
        '압축을 풀고 index.html을 Chrome이나 Edge에서 열면 직접 전달 모드로 쓸 수 있습니다. 지시문을 복사하고 답을 붙여 넣으세요.',
        'Unzip and open index.html with Chrome or Edge for manual handoff. Copy a prompt and paste the answer back in.'
      ),
    ],
  ]
    .filter(([file]) => file)
    .map(
      ([f, id, symbol, title, info, description]) => `<article class="asset" data-bytes="${f.bytes}">
   <div class="asset-main">
     <span class="asset-icon">${icon(symbol, 24)}</span>
     <div><h3>${title}</h3><div class="meta" id="download-status-${id}">ZIP&nbsp;·&nbsp;${size(f)} · ${info}</div></div>
     <a class="button ${id === 'windows' || !win ? 'primary' : 'secondary'}" href="${rel}downloads/${filename(f)}" download data-download="${id}" aria-describedby="download-status-${id} download-info-${id}" aria-label="${t(title + ' 받기', 'Get ZIP for ' + title)}">${icon('download', 17)} ${t('받기', 'Get ZIP')}</a>
   </div>
   <p id="download-info-${id}">${description}</p>
  <details class="hash"><summary>SHA-256 <span>${f.digest.slice(0, 7)}…${f.digest.slice(-6)}</span></summary>
   <div><code data-digest>${f.digest}</code>
   <div class="digest-actions"><a href="${rel}downloads/${filename(f)}.sha256" ${attachment('downloads/' + filename(f) + '.sha256')}>${icon('download', 14)} .sha256</a>
   <button class="js-only" data-copy>${icon('copy', 14)} ${t('해시 복사', 'Copy digest')}</button></div>
   <p>${id === 'mac' ? 'Terminal' : 'PowerShell'}</p><code>${id === 'mac' ? 'shasum -a 256 ' : 'Get-FileHash -Algorithm SHA256 .\\'}${filename(f)}</code></div>
  </details>
 </article>`
    )
    .join('');
  const clients = [
    ['Codex', 'https://developers.openai.com/codex/cli/'],
    ['Claude Code', 'https://code.claude.com/docs/en/quickstart'],
    ['Antigravity CLI', 'https://antigravity.google/docs/cli/headless/'],
  ];
  return `<section id="download" class="download section frame" aria-labelledby="start-title">
  <div class="section-key">04 <span>/</span> ${t('설치와 시작', 'Get started')}</div>
  <div class="download-head"><h2 id="start-title">${win ? t('내 기기에서 시작하기', 'Get Plum Office') : t('브라우저에서 직접 전달하기', 'Try manual handoff')}</h2><span class="meta">v${version} &nbsp; / &nbsp; ${win ? t('공개 후보', 'Release candidate') : t('소스 공개 후보', 'Source preview')}</span></div>
  <div class="download-grid">
   <div class="files"> <div class="platforms">${rows}</div>
    ${mac ? `<p class="mac-advice">${icon('lock', 16)}<span>${t('Mac에서 앱이 차단되면 보안 설정을 유지하고 동봉한 Plum Office Web.html로 직접 전달하세요.', 'If macOS blocks the app, keep security settings intact and use the included Plum Office Web.html for manual handoff.')}</span></p>` : ''}
    <div class="checkfile js-only"><label for="verify-file">${icon('check', 16)} ${t('받은 ZIP 검사', 'Verify a downloaded ZIP')}<input type="file" accept=".zip" id="verify-file"></label><span aria-live="polite" id="file-status">${t('이 브라우저에서만 검사합니다.', 'Checked only in your browser.')}</span></div>
   </div>
   <div class="start-guide" data-reveal>
    ${
      win
        ? `<div class="getting-started"><details id="setup"><summary>${t('처음 실행할 때', 'First launch')}</summary>
    <ol>
      <li><h4>${t('배포 경로와 파일을 확인하세요.', 'Check where the file came from.')}</h4><p>${t('이 버전에는 발행자 서명이 없습니다. 해시로 파일이 같은지 확인할 수 있지만 발행자를 증명하지는 못합니다. 출처가 불확실하면 실행하지 마세요.', 'This build has no publisher signature. Matching a digest checks file integrity only. Do not run files from an untrusted source.')}</p></li>
      <li><h4>${t('공식 프로그램에서 로그인하세요.', 'Sign in through an official client.')}</h4><p>${t('한 개만 연결해도 됩니다. Plum Office에는 API 키를 입력할 필요가 없습니다. 이용 가능한 모델과 사용 한도는 계정에 따라 달라집니다.', 'One connection is enough. Plum Office does not ask for an API key. Available models and limits depend on your account.')}</p>
      </li>
      <li><h4>${t('첫 배정은 검토하고 보내세요.', 'Review the first plan.')}</h4><p>${t('CEO 배정은 한 번의 호출을 사용합니다. 부서에 보내기 전 확인을 켜고 팀별 지시를 읽어 보세요. 마음에 들면 채팅방의 더보기에서 배정을 저장하세요.', 'The CEO planning step uses one call. Enable approval before dispatch and read the team instructions. Save the workflow from the room menu if it works well.')}</p></li>
    </ol>
    </details><div class="clients">${clients.map(([name, url]) => `<a href="${url}">${name}${icon('external', 12)}</a>`).join('')}</div>
    <p>${t('세 프로그램 중 하나에 로그인하면 연결할 수 있습니다. Plum Office에 API 키를 입력할 필요가 없습니다.', 'Sign in with any one of these clients. Plum Office does not ask for an API key.')}</p></div>`
        : `<div class="getting-started">
     <details id="setup" open><summary>${t('소스 ZIP으로 시작하기', 'Start with the source ZIP')}</summary>
      <ol>
       <li><h4>${t('압축을 모두 푸세요.', 'Extract the entire ZIP.')}</h4><p>${t('Plum-Office 폴더의 index.html을 Chrome이나 Edge에서 엽니다. 브라우저에서 바로 쓸 수 있습니다.', 'Open index.html inside the Plum-Office folder in Chrome or Edge. No build is required.')}</p></li>
       <li><h4>${t('직접 전달을 선택하세요.', 'Choose Manual.')}</h4><p>${t('연결 단계를 건너뛰고 요청을 적으세요. 배정을 확인한 뒤 팀별 지시를 원하는 AI에 복사하고 답을 붙여 넣으세요.', 'Skip the connection step and enter a request. Review the plan, copy each prompt to your preferred AI and paste the reply back.')}</p></li>
      </ol>
     </details>
     <p>${t('이 배포본에는 소스와 브라우저용 앱이 들어 있습니다. 자동 실행과 공식 클라이언트 연결에는 별도로 빌드한 데스크톱 앱이 필요합니다.', 'This download includes the source and browser app. Automatic runs and client connections require a separate desktop build.')}</p>
    </div>`
    }
    <div class="pack-area"><a class="pack" href="${rel}assets/workflows.${lang}.json" ${attachment('assets/workflows.' + lang + '.json')}>${icon('layers', 19)}<span>${t('시작용 배정 3개 받기 · JSON', 'Get three starter workflows · JSON')} <small>${t('회의 후속 메일 · 의사결정 메모 · 행사 웹페이지', 'Meeting follow-up · Decision memo · Event page')}</small></span>${icon('download', 18)}</a>
    <p class="pack-note">${win ? t('로컬 자료에서 가져오세요. 기본 모델은 Codex입니다. 다른 서비스는 배정 편집에서 모델을 바꾸거나 직접 전달을 선택하세요.', 'Import via Local data. These presets use Codex. For other clients, change models in Edit workflow or choose Manual.') : t('로컬 자료에서 가져온 뒤 배정을 선택하고 직접 전달로 진행하세요.', 'Import via Local data, choose a workflow and use Manual.')}</p></div>
   </div>
  </div>
  <div class="info-list method" data-reveal>
   <details id="privacy"><summary>${t('무엇이 기기에 남고, 무엇이 전송되나요?', 'What stays local, and what leaves my computer?')}</summary><div>
     <p>${t('데스크톱 앱을 시작하거나 연결 화면을 열면 설치된 프로그램이 로그인 상태나 모델 목록을 확인하러 서비스에 접속할 수 있습니다. 서비스 선택 전에도 이루어지는 상태 확인이며 작업 내용은 전송하지 않습니다.', 'Starting the desktop app or opening Connections can prompt installed clients to check sign-in or list models with their services. This can happen before you choose a client. These checks contain no task prompt.')}</p>
     <p>${t('이 사이트에는 방문 분석기나 모델 호출이 없습니다. ZIP 검사는 파일을 업로드하지 않습니다. 데스크톱 앱은 대화와 결과, 사용량을 기기에 보관합니다. 공유용 배정 파일에는 이름, 팀, 업무, 모델과 연결 순서가 들어가며 대화 원문은 들어가지 않습니다.', 'This site has no analytics or model calls. ZIP verification does not upload files. The app stores conversations, results and usage locally. Shared workflows contain a name, teams, skills, model settings and dependencies. Conversation text is excluded.')}</p>
     <p>${t('자동 실행하면 요청과 필요한 자료가 선택한 외부 서비스로 전달됩니다. CEO 배정에 방 제목·분류 최대 24개, 지난 요청 일부와 첨부 앞 1,600자가 들어갈 수 있습니다. 관련 채팅방 찾기를 끄면 다른 방 제목을 보내지 않습니다. 민감한 내용은 보내기 전 확인하세요.', 'Automatic runs send prompts and selected material to the chosen services. Planning can include up to 24 room titles and categories, prior request excerpts and the first 1,600 characters of an attachment. Turn off related-room matching to omit other room titles. Review sensitive material before sending.')}</p></div>
   </details>
   <details><summary>${t('어떤 업무에 잘 맞나요?', 'What can the teams do?')}</summary><div>
    <p>${t('짧은 질문은 한 번에 답하고 여러 자료를 대조하거나 초안 두 개를 비교해 글을 다듬을 수도 있습니다. 기본 11개 팀의 업무 58개에 내장 참고 지침과 직접 설치한 스킬을 연결합니다. 검색, 파일 직접 수정, 메일 전송과 사이트 배포는 지원하지 않습니다.', 'Ask a short question in one call, compare supplied material or edit two drafts. Link your skills and built-in guides to 58 assignments across 11 default teams. The app does not search the web, edit project files, send email or deploy sites.')}</p>
    <p>${t('공개 스킬을 조회하면 GitHub에 저장소와 파일 경로를 요청합니다. 폴더에서 가져오기도 지원합니다. 연결한 업무에만 본문과 선택한 참고 문서가 들어가며 스크립트는 실행하지 않습니다.', 'Public skill lookups send repository and file paths to GitHub. You can also import a local folder. Only linked assignments receive the body and selected references. Scripts never run.')}</p>
    <p>${t('단일 HTML은 앱 안에서 스크립트를 끈 채 미리 볼 수 있습니다. 저장한 원본은 다른 브라우저에서 열기 전에 내용을 검토하세요.', 'The in-app single-file HTML preview disables scripts. Inspect the original source before opening an exported page elsewhere.')}</p></div></details>
   <details><summary>${t('데스크톱 앱에서 연결되지 않으면 어떻게 하나요?', 'What if the desktop app cannot detect my client?')}</summary><div>
    <p>${t('ZIP 전체를 풀고 공식 클라이언트의 설치 위치와 로그인 상태를 확인하세요. Windows에서 WebView2가 없으면 Microsoft에서 받으세요. 모델 지정이 안 되면 Codex 기본 모델 옵션을 사용하거나 브라우저에서 직접 전달하세요. 소스의 docs/guide.ko.md에 자세한 문제 해결 방법이 있습니다.', 'Extract the entire ZIP. Check the installation path and sign-in of the official program. On Windows, install WebView2 from Microsoft if needed. Try the Codex default model option or use manual handoff in a browser. More help is in docs/guide.md in the source archive.')}</p>
    <a href="https://developer.microsoft.com/microsoft-edge/webview2/#download">Microsoft WebView2 ${icon('external', 14)}</a></div>
   </details>
  </div>
 </section>`;
}

function changes({ t, version, stats }) {
  const updates = [
    [
      t('팀과 스킬 관리', 'Teams and skills'),
      t(
        'GitHub에서 스킬을 설치하고 팀별로 켜거나 끄세요. 새 버전의 원문을 비교한 뒤 교체할 수 있습니다. 팀 전체를 잠시 끄거나 제거하고 직접 만든 팀을 최대 6개 추가할 수 있습니다.',
        'Install skills from GitHub and link them to assignments. Compare revisions before updating. Pause or remove teams and create up to six custom roles.'
      ),
    ],
    [
      t('Mac 미리보기', 'Mac preview'),
      t(
        'Apple Silicon과 Intel용 앱, 브라우저에서 직접 전달할 수 있는 HTML을 함께 만들었습니다. 실제 Mac에서 실행 검증과 공증이 남아 있습니다.',
        'A universal Mac build includes a browser file for manual handoff. Testing on Mac hardware and notarization are pending.'
      ),
    ],
    [
      t('낭독회 페이지', 'Reading night'),
      t(
        '같은 행사를 두 가지 디자인으로 열고 저장해 보세요. 사용량 실험 원본은 실측 자료에서 확인할 수 있습니다.',
        'Open and save two designs for one event. The original study outputs remain available in the usage section.'
      ),
    ],
    [
      t('실행 비교', 'Run comparison'),
      t(
        '두 요청의 호출 수, 토큰, 환산액과 명세서에 기록한 금액을 나란히 확인합니다. 일부만 보고된 금액은 합계로 표시하지 않습니다.',
        'Compare calls, tokens, estimates and manual statement entries. Partial cost reports do not appear as totals.'
      ),
    ],
    [
      t('분량 확인', 'Length checks'),
      t(
        '요청에 명확한 전체 글자 수 상한이 있으면 편집 중에도 초과분이 보입니다. HTML 태그와 공백을 포함해 셉니다.',
        'When a request has a clear overall character cap, check the overage as you edit. Counts include spaces and HTML tags.'
      ),
    ],
    [
      t('두 웹 초안 비교', 'Two page previews'),
      t(
        'HTML 두 개를 각각 확인한 뒤 저장할 원고를 고르세요. 편집한 내용을 바꾸기 전에는 확인을 받습니다.',
        'Preview each HTML draft separately, choose one to export and confirm before replacing edits.'
      ),
    ],
    [
      t('Windows 시작 검사', 'Windows startup checks'),
      t(
        '앱을 열기 전에 화면 파일이나 실행에 필요한 구성 요소가 빠졌거나 다른 버전과 섞였는지 확인합니다.',
        'The launcher checks for missing or mismatched interface and runtime files before opening a window.'
      ),
    ],
  ];
  const list = (items) =>
    `<dl>${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  return `<section id="changes" class="changes section"><div class="frame">
  <div><div class="section-key">05 <span>/</span> ${t('변경 기록', 'Release notes')}</div><h2>v${version}</h2><span class="meta">${stats.date}</span></div>
  <div class="release-list">${list(updates.slice(0, 2))}
    <details><summary>${t('나머지 변경 사항 ' + (updates.length - 2) + '개', 'See ' + (updates.length - 2) + ' more changes')}</summary>
    ${list(updates.slice(2))}</details></div>
 </div></section>`;
}
function notFound() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>404 · Plum Office</title></head><body style="background:#14161c;color:#f0f5ff;font:1rem system-ui;padding:8vw"><main><h1>Plum Office / 404</h1><p>Page not found. Use your browser’s back button or check the address.</p><p lang="ko">페이지를 찾을 수 없습니다. 브라우저에서 뒤로 가거나 주소를 확인해 주세요.</p></main></body></html>`;
}
function page(data) {
  const ko = data.lang === 'ko',
    t = (a, b) => (ko ? a : b),
    rel = ko ? '' : '../';
  const d = { ...data, t, rel };
  const { version, lang } = d;
  const nav = [
    ['tour', t('둘러보기', 'Tour')],
    ['skills', t('팀과 스킬', 'Teams & skills')],
    ['numbers', t('사용량 실측', 'Usage study')],
    ['download', t('다운로드', 'Download')],
    ['changes', t('변경 기록', 'Release notes')],
  ];
  const title = t('Plum Office · 나만의 AI 팀', 'Plum Office · Your reusable AI team');
  const description = !d.win
    ? t(
        '팀별 지시를 복사하고 답을 모아 비교하세요. 직접 전달용 브라우저 앱과 오픈소스 코드를 함께 제공합니다.',
        'Copy team prompts and compare replies in your browser. Download the manual handoff app and source code.'
      )
    : t(
        'Codex, Claude Code, Antigravity를 연결해 AI 팀에 일을 나누고 잘 맞았던 배정을 다시 쓰세요. 데스크톱용 오픈소스 작업 공간입니다.',
        'Connect Codex, Claude Code and Antigravity in an open-source desktop workspace. Assign work to specialized teams and reuse the workflows you like.'
      );
  return `<!doctype html>
<html lang="${lang}" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#111318">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; connect-src 'none'">
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:type" content="website">
<meta property="og:site_name" content="Plum Office">
<meta property="og:image" content="https://plumspace.github.io/plum-office/assets/social.png">
<meta property="og:image:width" content="1280"><meta property="og:image:height" content="640">
<meta property="og:image:alt" content="${t('세 팀의 결과를 제품개발팀으로 전달하는 Plum Office 도면', 'Plum Office routes three teams’ drafts to Product')}">
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" hreflang="${t('en', 'ko')}" href="${t('en/index.html', '../index.html')}">
<link rel="icon" href="${rel}assets/brand.ico">
<link rel="stylesheet" href="${rel}assets/style.css">
<script src="${rel}assets/app.js" defer></script>
</head>
<body id="top">
<a class="skip" href="#main">${t('본문으로', 'Skip to content')}</a>
<header><div class="frame top">
 <a class="wordmark" href="#top">${logo} Plum Office</a>
 <nav id="main-nav" aria-label="${t('메인', 'Primary')}">${nav.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>
 <div class="top-actions">
   <a class="locale" data-language href="${t('en/index.html', '../index.html')}" lang="${t('en', 'ko')}" hreflang="${t('en', 'ko')}">${icon('globe', 16)}${t('English', '한국어')}</a>
   <button class="icon-button js-only theme-switch" aria-label="${t('밝은 테마', 'Light theme')}" aria-pressed="false"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path fill="currentColor" d="M12 3a9 9 0 0 1 0 18Z"/></svg></button>
   <a class="top-dl" href="#download"> ${t('다운로드', 'Download')}${icon('download', 16)}</a>
   <button class="icon-button menu-switch js-only" aria-label="${t('메뉴', 'Menu')}" aria-expanded="false" aria-controls="main-nav">${icon('menu', 21)}</button>
 </div>
</div><div class="reading-progress js-only" aria-hidden="true"></div></header>
<main id="main">
 <div class="intro">
  <div class="frame intro-copy">
   <a class="version" href="#skills"><span>v${version}</span>${t('GitHub 스킬 가져오기', 'Import GitHub skills')} ${icon('next', 14)}</a>
   <h1>${t('내가 쓰는 AI를 <em>한 팀으로.</em>', 'Your AI tools, <em>one team.</em>')}</h1>
   <p>${d.win ? t('Codex, Claude Code, Antigravity를 한곳에서. <span>요청 한 번에 총괄 AI가 팀과 모델을 배정합니다.</span>', 'Bring Codex, Claude Code and Antigravity together. <span>Your AI lead picks the teams and models for each task.</span>') : t('팀별 지시를 복사하고 답을 모아 비교하세요. <span>자동 배정과 실행은 데스크톱 앱에서 지원합니다.</span>', 'Copy team prompts and compare replies in your browser. <span>The desktop app adds automatic planning and execution.</span>')}</p>
   <div class="cta"><a class="button primary" href="#download">${icon('download', 19)}${d.win ? t('앱 다운로드', 'Get the app') : t('소스 받기', 'Get source')}</a><a class="button secondary" href="#workflow">${t('협업 과정 보기', 'See it work')} ${icon('down', 17)}</a></div>
  </div>
  ${blueprint(d)}
 </div>
 ${tour(d)}
 ${skills(d)}
 ${benchmark(d)}
 ${downloads(d)}
 ${changes(d)}
</main>
<footer class="frame"><a class="wordmark" href="#top">${logo}Plum Office</a>
 <div><a href="https://github.com/plumspace/plum-office">GitHub</a><a href="https://plumspace.github.io/plum-office/tour/${t('', 'en/')}">${t('27초 영상', 'Video tour')}</a><a href="#privacy">${t('데이터 처리', 'Data handling')}</a><a href="${rel}assets/MIT.txt">MIT</a><a href="${rel}assets/NOTICE.txt">${t('오픈소스 고지', 'Notices')}</a><a href="${rel}assets/pretendard-license.txt">Pretendard</a></div>
 <a href="#top" class="to-top">${t('맨 위로', 'Back to top')} ${icon('down', 15)}</a>
</footer>
</body>
</html>`;
}
module.exports = { page, notFound };
