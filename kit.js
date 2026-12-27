'use strict';
const $ = (id) => document.getElementById(id);
const h = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const logo = `<svg viewBox="0 0 256 256" aria-hidden="true" class="brand"><path fill="#446abd" d="M38 169 66 155 128 187 190 155 218 169 128 216Z"/><path fill="#6591ed" d="M38 128 66 114 128 146 190 114 218 128 128 175Z"/><path fill="#8cb1ff" d="M128 40 218 87 128 134 38 87Z"/></svg>`;
const glyphs = {
  backup: 'M4 8H2V3h20v5H4v12h16V8M9 12h6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  codex_default: 'M4 5h16v14H4zM8 9l3 3-3 3m5 0h3',
  terminal: 'M4 5h16v14H4zM8 9l3 3-3 3m5 0h3',
  out: 'M6 18 18 6M7 6h11v11',
  shield: 'M12 2 4 5v7q0 6 8 10 8-4 8-10V5ZM9 11l2 2 4-4',
  usage: 'M3 3v18h18M7 16v-5m5 5V4m5 12V8',
  refresh: 'M20 5v5h-5M4 19v-5h5M20 10A8 8 0 0 0 5 7m-1 7a8 8 0 0 0 15 3',
  chat: 'M6 4h12q3 0 3 3v8q0 3-3 3h-7l-5.5 3v-3Q3 18 3 15V7q0-3 3-3ZM7.5 9h9m-9 4h5',
  product: 'M3 4h18v16H3zM3 9h18M6 6.5h.1M9 6.5h.1m2 6-2 2 2 2m3-4 2 2-2 2',
  pin: 'm14 3 7 7-2 2-2-1-5 6 .5 3-1 .5-8-8 .5-1 3 .5 6-5-1-2zm-6 13-6 6',
  plus: 'M5 12h14M12 5v14',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm4 12 5 5L20 6',
  right: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  up: 'M12 20V4m-6 6 6-6 6 6',
  search: 'M17 17l5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0',
  side: 'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1M9 4v16',
  settings: 'M4 6h5m4 0h7M4 17h9m4 0h3M9 4h4v5H9zm4 11h4v5h-4z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  mail: 'M3 5h18v14H3ZM3 6l9 7 9-7',
  list: 'M10 6h11M10 12h9M10 18h11M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2',
  compare: 'M10 4H3v16h7zM14 4h7v16h-7z',
  file: 'M6 2h8l5 5v15H5V2zM14 2v6h5M9 12h6m-6 4h6',
  copy: 'M9 8h12v13H9zM15 5V3H3v12h3',
  flow: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3m3-6h-3v12h3',
  attach: 'm20 10-9.1 9.1a5.65 5.65 0 1 1-8-8L12 2a4.25 4.25 0 0 1 6 6l-9 9a2.12 2.12 0 0 1-3-3l8-8',
  edit: 'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4',
  expand: 'M14 3h7v7m0-7-8 8M10 21H3v-7m0 7 8-8',
  contract: 'M21 3l-7 7m0-7v7h7M3 21l7-7m0 7v-7H3',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  undo: 'M3 12l5-5M3 12l5 5m-5-5h11a6 6 0 0 1 6 6',
  circle: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  send: 'M21 3 14 21 10 14 3 10ZM10 14 21 3',
  design: 'm4 5 12 2 4 10-3 3-10-4L4 5Zm1 1 6 6m4 1a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM15 22l7-7',
  research: 'm17 17 5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0M7 13v-2m3.5 2V7m3.5 6V9',
  office: 'M3 6h18v14H3zM8 6V3h8v3M3 11q9 4 18 0M12 11v4',
  seo: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  marketing: 'M3 9h6l10-5v15L9 14H3zM9 9v5m-4 0 2 7h4l-2-7m13-4v3',
  ads: 'M20 11a8.5 8.5 0 1 1-7-7M15 12a4 4 0 1 1-4-4M11 13 21 3m-5 5V4l3-3v4h4l-3 3z',
  social: 'M3 4h18v13H9l-5 4v-4H3zM8 10h.1m3.9 0h.1m3.9 0h.1',
  auto: 'M13 2 4 14h7l-1 8 10-13h-8z',
  growth: 'm2 17 7-7 4 4 9-10m-7 0h7v7M3 21h18',
  expert: 'm12 2 9 5v6q0 5-9 9-9-4-9-9V7zm-4 10 3 3 5-6',
  team: 'M11 9a4 4 0 1 1-8 0 4 4 0 1 1 8 0M1 20q0-5 6-5t6 5M15 5a4 4 0 0 1 0 8m1 2q6 0 6 5',
  luna: 'M21 14A9.2 9.2 0 1 1 10 3q-2 13 11 11Z',
  sol: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  antigravity: 'M2 18c5 0 6-13 10-13s5 13 10 13M7 18q5-6 10 0',
  gemini_neon: 'M5 19V5l14 14V5M17 4h4',
  carbon: 'M19 8a8 8 0 1 0 0 8M9 12h5',
  helium: 'M5 6h14M3 12h14M6 18h12',
  hydrogen: 'M5 5v14M19 5v14M5 12h14',
  haiku: 'M3 7h16m-13 5h14M3 17h10',
  sonnet: 'M3 18c6 0 4-12 9-12s2 12 9 12M3 12h18',
  opus: 'M12 3l9 9-9 9-9-9zM12 7v10M7 12h10',
  astra: 'M12 2q1 9 10 10-9 1-10 10-1-9-10-10Q11 11 12 2Z',
  terra: 'M2 17 10 5l5 8 3-4 5 8z',
  neon: 'M5 19V5l14 14V5',
  stop: 'M5 5h14v14H5z',
  book: 'M12 6Q9 3 2 4v14q7-1 10 2 3-3 10-2V4q-7-1-10 2v14',
  stack: 'M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  folder: 'M2 5h7l2 2h10v13H2z',
  dots: 'M5 12h.2m6.8 0h.2m6.8 0h.2',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
};
const ic = (name, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${name === 'dots' ? 3.4 : 1.85}" aria-hidden="true"><path d="${glyphs[name] || glyphs.file}"/></svg>`;
const btn = (key, html, cls = '', tip = '', attr = '') =>
  `<button type="button" data-do="${h(key)}" class="${cls}" ${tip ? `title="${h(tip)}" ${String(html).startsWith('<svg') && String(html).indexOf('</svg>') === html.length - 6 ? `aria-label="${h(tip)}"` : ''}` : ''} ${attr}>${html}</button>`;
const icon = (key, name, tip, attr = '') => btn(key, ic(name, 17), 'icon', tip, attr);
const opt = (id, n, v) => `<option value="${h(id)}" ${v === id ? 'selected' : ''}>${h(n)}</option>`;
const models = {
  codex_default: L('CLI 기본', 'CLI default'),
  luna: 'Luna',
  sol: 'Sol',
  astra: 'Astra',
  terra: 'Terra',
  haiku: 'Haiku',
  sonnet: 'Sonnet',
  opus: 'Opus',
  gemini_neon: 'Gemini Neon',
  carbon: 'Gemini Carbon',
  helium: 'Gemini Helium',
  hydrogen: 'Gemini Hydrogen',
  neon: 'Neon',
};
const modes = {
  ...(window.chrome?.webview ? { ceo: L('CEO 자동 배정', 'CEO routing') } : {}),
  auto: L('규칙 배정', 'Local rules'),
  lite: L('빠른 질문', 'Quick question'),
  single: L('한 팀만', 'One team'),
  relay: L('팀 간 협업', 'Team handoff'),
  compare: L('답변 비교', 'Compare answers'),
};
const color = {
  custom1: '#93ccfa',
  custom2: '#edb9f2',
  custom3: '#86dbcd',
  custom4: '#f2c888',
  custom5: '#e7ad99',
  custom6: '#b8c3fb',
  product: '#84b4ff',
  design: '#c49df4',
  research: '#64cbbf',
  office: '#86acff',
  seo: '#77c3ee',
  marketing: '#f2b074',
  ads: '#ff8e91',
  social: '#df99be',
  auto: '#e2c078',
  growth: '#7cd196',
  expert: '#aea5ff',
};
const team = (id) => Planner.teams.find((t) => t.id === id);
const teamName = (id) => {
  if (id === 'ceo') return 'CEO';
  if (id === 'local') return L('이전 부서', 'Original team');
  const name = team(id)?.name;
  return name ? name + (name.endsWith('팀') ? '' : L('팀', '')) : L('팀', 'Team');
};
const skillLabel = (id, skill) => Planner.skillLabel?.(skill) ?? skill;
const categoryLabel = (key) => Planner.categoryLabel?.(key) ?? key;
const untitled = (t) => !t.named && ['새 업무', 'Untitled'].includes(t.title);
const roomTitle = (t) => (untitled(t) ? L('새 요청', 'New request') : t.title);
const chars = (n) => unit(n) + L('자', n === 1 ? ' character' : ' characters');
const stamp = (id, s = 17) =>
  `<span class="symbol" style="--tone:${color[id] || '#edbd78'}">${ic(id === 'ceo' ? 'astra' : /^custom/.test(id) ? 'team' : id, s)}</span>`;
const model = (m) => `<span class="model ${m}">${ic(m, 15)}${models[m]}</span>`;
const titleOf = (d) => d.trim().split('\n')[0].slice(0, 32) || L('새 업무', 'Untitled');
const unit = (n) => n.toLocaleString(LOCALE);
const indexLetter = (i) => (i ? 'B' : 'A');
// Only minimal inline and block formatting is allowed for text from a model.
function formatted(value) {
  const inline = (s) => h(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return String(value)
    .split(/\n{2,}/)
    .map((p) => {
      const heading = p.match(/^(#{1,3}) (.+?)(?:\n|$)/);
      return (
        (heading
          ? `<h${heading[1].length === 1 ? 2 : 3}>${inline(heading[2])}</h${heading[1].length === 1 ? 2 : 3}>`
          : '') +
        (p.slice(heading?.[0].length || 0) ? `<p>${inline(p.slice(heading?.[0].length || 0))}</p>` : '')
      );
    })
    .join('');
}
// Migration only. Match the old payload verbatim, so even a single edited
// character, draft, attachment or extra turn keeps the room and its ID.
function removePristineExamples(items) {
  const first = '고객 피드백을 분석하고 새 기능을 소개하는 뉴스레터를 써 줘.';
  const data =
    '고객 인터뷰 발췌\n1. 지난번에 어디까지 읽었는지 찾다가 그냥 닫았어요.\n2. 출근길에는 세 정거장 정도밖에 읽을 시간이 없어요.\n3. 오늘 읽고 싶은 부분부터 바로 시작하고 싶어요.\n\n출시 내용\n읽기 앱 ‘갈피’에 마지막 문장부터 이어 읽기, 5분 분량으로 나눠 읽기 기능을 추가했습니다. 홈에서 ‘이어 읽기’를 누르고 상단에서 ‘5분’을 선택하세요.';
  const draft = () => ({ ask: '', source: '', mode: 'auto', team: '', skill: '', include: true, models: [] });
  function sample(id, title, kind, ask, source, steps, results, mode = 'auto') {
    const answers = results.map((text) => ({ text, status: 'done' }));
    return {
      id,
      title,
      sample: true,
      kind,
      draft: draft(),
      turns: [
        { ask, source, mode, steps, answers, doc: mode === 'compare' ? '' : results.at(-1), sample: true },
      ],
    };
  }
  const originals = [
    sample(
      'letter',
      '갈피 업데이트 뉴스레터',
      'mail',
      first,
      data,
      [
        {
          team: 'research',
          skill: '고객 의견 분석',
          model: 'astra',
          reason: '인터뷰에서 반복되는 불편과 실제 출시 기능을 대조해요.',
        },
        {
          team: 'marketing',
          skill: '뉴스레터',
          model: 'sol',
          reason: '확인된 두 기능을 출근길에 읽기 좋은 안내문으로 엮어요.',
        },
      ],
      [
        '**다시 읽기까지 걸리는 시간**\n세 명 중 두 명이 읽던 부분을 찾거나 원하는 지점에서 시작하기 어렵다고 했어요.\n\n**짧은 독서 시간**\n출근길 세 정거장이라는 구체적인 상황을 첫 문장에 쓰고, 5분 읽기로 연결해요.',
        '# 세 정거장만큼, 책을 읽어볼까요?\n\n안녕하세요, 갈피입니다.\n\n지하철에서 책을 펼쳤는데 어디까지 읽었는지 찾다 보니 벌써 내릴 역이에요. 오늘은 그 몇 분을 온전히 읽는 데 써보세요.\n\n## 마지막 문장부터 바로 이어서\n갈피를 열고 홈에서 **이어 읽기**를 누르면 지난번 멈춘 문장부터 시작해요. 페이지를 앞뒤로 넘기며 기억을 더듬을 필요가 없어요.\n\n## 오늘은 5분만 읽고 싶다면\n화면 위에서 **5분**을 선택해 보세요. 갈피가 지금 읽을 분량만큼 나눠 보여드려요.\n\n다음 열차가 올 때까지, 어제 읽던 이야기를 조금 더 만나보세요.\n\n갈피 팀 드림',
      ]
    ),
    sample(
      'notes',
      '표지 제작 회의록',
      'list',
      '회의 메모에서 담당자와 기한만 뽑아 줘.',
      '수빈은 목요일까지 표지 두 가지를 만들기로 했다. 도윤은 월요일에 설문 결과를 공유한다. 인쇄소에 견적을 요청할 사람은 아직 미정이다.',
      [
        {
          team: 'office',
          model: 'luna',
          skill: '회의록 정리',
          reason: '메모에 적힌 담당자와 기한만 정리해요.',
        },
      ],
      ['# 담당자와 기한\n\n**수빈**　목요일까지\n**도윤**　월요일\n**인쇄소 견적 요청**　담당자와 기한 미정']
    ),
    sample(
      'match',
      '독서 모임 모집 문구',
      'compare',
      '독서 모임에 처음 오는 사람을 위한 짧은 모집 문구를 써 줘.',
      '퇴근 후 동네 책방에서 여덟 명이 만나요. 완독하지 않아도 좋아요. 책에서 한 문장씩 가져와요.',
      ['sol', 'terra'].map((m) => ({
        team: 'social',
        skill: '모집 문구',
        model: m,
        reason: '다른 문체로 쓴 두 원고를 나란히 읽어 봐요.',
      })),
      [
        '# 한 문장만 들고 오세요\n\n다 읽지 않은 책도 환영합니다. 퇴근 후 동네 책방에서 마음에 남은 한 문장씩 나눠요.\n\n처음 오는 분도 편하게 이야기할 수 있도록 여덟 명만 모입니다.',
        '# 퇴근길에 만나는 여덟 문장\n\n읽다 만 책에 밑줄 그어 둔 문장, 하나쯤 있지 않나요?\n\n퇴근 후 동네 책방에서 만나요. 여덟 명이 한 문장씩 읽고 그 문장을 고른 이유를 들려줍니다.',
      ],
      'compare'
    ),
  ];
  return items.filter((t) => {
    if (t.sample !== true) return true;
    const original = originals.find((o) => t.id === o.id);
    if (original) {
      const { version, ...saved } = t; // Opening a room only set version to 0.
      const row = saved.turns[0];
      if (typeof row?.revealed === 'boolean') original.turns[0].revealed = row.revealed;
      if (JSON.stringify(saved) === JSON.stringify(original)) return false;
    }
    delete t.sample;
    for (const r of t.turns) delete r.sample;
    return true;
  });
}
