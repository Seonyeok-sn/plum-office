'use strict';
// Build the optional companion for the public site. It has no runtime dependencies.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { logo } = require('./blueprint.cjs');

const chapters = [
  [
    0,
    '첫 요청',
    'Start with a brief',
    '낭독회 페이지에 필요한 내용을 한 번에 적습니다.',
    'Describe the reading night page in one request.',
  ],
  [
    2,
    '팀 간 인계',
    'Follow the handoff',
    '총괄이 배정하고 세 팀이 만든 내용을 제품개발팀이 모읍니다.',
    'The planner assigns the work. Product brings together three teams’ drafts.',
  ],
  [
    8,
    '담당 모델',
    'Review the plan',
    '단계별 모델과 추론량을 확인합니다.',
    'Review the model and reasoning level for each step.',
  ],
  [
    13,
    '두 가지 시안',
    'See the results',
    '같은 행사 정보를 두 가지 방식으로 구성한 시안을 봅니다.',
    'See two hand-designed layouts for the same event.',
  ],
  [
    15,
    '스킬 관리',
    'Choose a skill',
    '참고 문서와 담당 팀을 선택하고 추가되는 글자 수를 비교합니다.',
    'Link a reference to a team. See how much text the skill adds.',
  ],
  [
    21,
    '사용량 비교',
    'Compare usage',
    '첫 배정과 재사용 때의 실제 호출 수와 토큰을 대조합니다.',
    'Compare recorded calls and tokens for a new plan and a reused one.',
  ],
  [
    25,
    '시작하기',
    'Get started',
    '소스 ZIP을 풀고 브라우저에서 직접 전달을 써 보세요.',
    'Extract the source ZIP to try manual handoff in a browser.',
  ],
];

function page(lang) {
  const ko = lang === 'ko';
  const t = (a, b) => (ko ? a : b);
  const prefix = t('', '../');
  const assets = prefix + '../assets/';
  const title = t('27초로 보는 Plum Office', 'Plum Office in 27 seconds');
  const intro = t(
    '소개 사이트 화면을 녹화한 무음 영상입니다. 협업 장면은 모의 답변을, 사용량 비교는 실측 기록을 사용합니다.',
    'Silent walkthrough of the product site. Team replies are simulated. The comparison uses recorded usage.'
  );
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#101216">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'">
<title>${title}</title>
<meta name="description" content="${intro}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${intro}">
<meta property="og:image" content="https://plumspace.github.io/plum-office/assets/social.png">
<link rel="icon" href="${assets}brand.ico">
<link rel="stylesheet" href="${prefix}film.css">
<script defer src="${prefix}film.js"></script>
</head>
<body>
<header><a class="brand" href="../${t('', '../en/')}">${logo}Plum Office</a><nav><a href="${t('en/', '../')}" lang="${t('en', 'ko')}" hreflang="${t('en', 'ko')}">${t('English', '한국어')}</a><a href="https://github.com/plumspace/plum-office">GitHub ↗</a></nav></header>
<main>
<h1>${title}</h1>
<p>${intro}</p>
<div class="player">
<div>
<video id="walkthrough" controls muted playsinline preload="metadata" poster="${assets}handoff-detail-${lang}.png" aria-label="${title}" aria-describedby="chapters" width="1440" height="1000" src="${prefix}plum-office-${lang}.mp4"></video>
<footer><a href="${prefix}plum-office-${lang}.mp4" download>${t('영상 받기', 'Download video')} ↓</a><a class="tour" href="../${t('', '../en/')}#workflow">${t('직접 둘러보기', 'Try the interactive tour')} →</a></footer>
</div>
<section id="chapters" aria-label="${t('장면별 설명', 'Scene descriptions')}"><ol>
${chapters.map(([start, koTitle, enTitle, k, e]) => `<li><button type="button" data-at="${start}" aria-controls="walkthrough" disabled><time datetime="PT${start}S">00:${String(start).padStart(2, '0')}</time><span><strong>${t(koTitle, enTitle)}</strong><span>${t(k, e)}</span></span></button></li>`).join('\n')}
</ol></section>
</div>
</main>
</body></html>
`;
}

function build(out, ko, en) {
  assert(out && ko && en, 'Usage: node site/tour.cjs DIRECTORY KO.mp4 EN.mp4');
  const clips = [ko, en].map((file) => {
    const stat = fs.lstatSync(file);
    assert(
      stat.isFile() && stat.size > 12 && stat.size < 40 * 1024 * 1024 && /\.mp4$/i.test(file),
      'Expected a small MP4 file'
    );
    const data = fs.readFileSync(file);
    assert.equal(data.toString('ascii', 4, 8), 'ftyp', 'Unexpected video type');
    return data;
  });
  assert(!clips[0].equals(clips[1]), 'Provide a separate recording for each language');
  fs.mkdirSync(out, { recursive: true });
  assert(
    !fs.lstatSync(out).isSymbolicLink() && fs.readdirSync(out).length === 0,
    'Expected a clean tour directory'
  );
  const emit = (file, data) => fs.writeFileSync(path.join(out, file), data, { flag: 'wx' });
  fs.mkdirSync(path.join(out, 'en'));
  for (const name of ['film.css', 'film.js']) emit(name, fs.readFileSync(path.join(__dirname, name)));
  for (const [i, lang] of ['ko', 'en'].entries()) {
    emit('plum-office-' + lang + '.mp4', clips[i]);
    emit((i === 0 ? '' : 'en/') + 'index.html', page(lang));
  }
}

if (require.main === module) build(...process.argv.slice(2));
module.exports = { build, page, chapters };
