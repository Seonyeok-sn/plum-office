'use strict';
// Two original, standalone editions of the bookshop brief. Neither is a measured response.
// All marks are paths and text. No fonts, images, scripts or network calls are needed.
function sky() {
  let seed = 73;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const windows = (x, y, n) =>
    repeat(
      n,
      (i) => `<path d="M${x + 10 * i} ${y}h5v8h-5z" fill="${rand() > 0.65 ? '#ffc474' : '#324268'}"/>`
    );
  const facades = repeat(11, (i) => {
    const x = i * 67 - 8,
      y = 258 + Math.floor(rand() * 122);
    return `<path d="M${x} 528V${y}h9v-11h32v11h27V528" fill="#1d2949"/>${repeat(5, (j) => windows(x + 8, y + 14 + 21 * j, 5))}`;
  });
  const shelf = (x, y, count) =>
    repeat(count, (i) => {
      const h = 7 + Math.floor(13 * rand());
      return `<path d="M${x + i * 5} ${y}v-${h}h${3 + Math.floor(2 * rand())}v${h}" fill="${['#bd4834', '#672e37', '#2a2540', '#e98147'][Math.floor(4 * rand())]}"/>`;
    });
  const panes = repeat(
    2,
    (i) => `<g transform="translate(${205 + i * 176} 0)">
    <path d="M0 218h149v122H0z" fill="#ffaf5b"/>
    <path d="M3 220h143v115H3z" fill="#ffce80"/>
    <path d="M6 249H63v84H6zM87 249h56v84H87z" fill="#ef9251"/>
    ${repeat(3, (j) => shelf(9, 275 + j * 27, 10) + shelf(91, 275 + j * 27, 10))}
    <path d="M6 275H63M87 275h56M6 302H63M87 302h56M6 248H63M87 248h56" fill="none" stroke="#863738" stroke-width="4"/>
    <path d="M75 218v21" stroke="#38213a" stroke-width="2"/>
    <path d="M56 249Q75 219 94 249Z" fill="#30213a"/><path d="M59 249h32q-16 16-32 0" fill="#fff5ae"/>
    <path d="M34 330v-15h78v15M75 218V342M0 243h149" stroke="#0e1632" stroke-width="6" fill="none"/>
    <path d="M-6 339h161v6H-6z" fill="#4c5377"/></g>`
  );
  const stars = repeat(
    74,
    () =>
      `<circle cx="${Math.floor(rand() * 680)}" cy="${Math.floor(rand() * 278)}" r="${(rand() * 1.6 + 0.3).toFixed(1)}" fill="#ffdc9b" opacity="${(0.35 + rand() * 0.65).toFixed(2)}"/>`
  );
  return `<svg viewBox="0 0 680 570" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#141c3b"/><stop offset=".55" stop-color="#424e7b"/><stop offset="1" stop-color="#e08067"/></linearGradient>
   <radialGradient id="lamp"><stop stop-color="#ffc45f" stop-opacity=".43"/><stop offset="1" stop-color="#ffc45f" stop-opacity="0"/></radialGradient>
   <pattern id="tile" width="18" height="8" patternUnits="userSpaceOnUse"><path d="M0 4h18M4 0v4m9 0v4" stroke="#bc6653" opacity=".32"/></pattern>
   <pattern id="lit" width="4" height="4" patternUnits="userSpaceOnUse"><circle r=".85" cx="2" cy="2" fill="#da5a41" opacity=".64"/></pattern>
  </defs>
  <path fill="url(#sky)" d="M0 0h680v570H0z"/>${stars}
  <circle cx="457" cy="145" r="149" fill="url(#lamp)"/>
  <circle cx="457" cy="145" r="110" fill="#ffda88"/>
  <circle cx="457" cy="145" r="110" fill="url(#lit)"/>
  <path fill="#ffdf9d" d="m160 95 3 11 12 3-12 3-3 11-3-11-12-3 12-3zm118-50 2 7 8 2-8 2-2 7-2-7-8-2 8-2zm324 101 3 10 9 3-9 2-3 11-2-11-10-2 10-3zM60 190l2 7 9 2-9 2-2 7-2-7-8-2 8-2z"/>
  <path d="M42 251h108l31-5h60M485 118h110l22 3h42M411 81h-68l-35 4h-18" stroke="#f7c987" opacity=".6" fill="none"/>
  <path fill="#2a3658" d="m0 348 48-43 48 17 36-38 44 21 99-60 115 72 45-19 86-60 61 39 45-29 53 22v244H0z"/>
  ${facades}
  <path d="M0 350h72v-20h16v63h67v-45h26v161h-181M680 319h-52v26h-22v20h-70v165h144" fill="#111932"/>
  <path stroke="#10182d" stroke-width="3" fill="none" d="M-14 142Q70 194 138 188T339 148M0 163Q132 219 271 179M520 212Q600 249 688 224M635 237l4 275"/>
  <g fill="#151831"><path d="M101 181h10l4 318H94zm-16-6h41v8H85zM128 312h60v204h-60z"/>
  <path d="M165 516V201h397v315zM150 199l214-101 211 102z"/></g>
  <path d="M181 515V193L364 108l181 85v322" fill="#802e36"/>
  <path d="M181 515V193L364 108l181 85v322" fill="url(#tile)"/>
  <path d="m155 201 209-97 204 96" fill="none" stroke="#0e142a" stroke-width="16"/>
  <path d="m153 192 211-98 207 97" fill="none" stroke="#eb8053" stroke-width="4"/>
  <path fill="#151831" d="M241 149v-42h35v27zM236 105h44v8h-44zM158 198h412v9H158zM191 211h353v131H191z"/>
  <circle cx="364" cy="160" r="23" fill="#ffbf69" stroke="#171930" stroke-width="7"/>
  <path d="M364 137v45m-22-22h44" stroke="#171930" stroke-width="4"/>
  ${panes}
  <path d="M193 351h342v166H193z" fill="#13172d"/>
  <path d="M204 394h127v96H204zm142 0h57v123h-57zm72 0h105v96H418z" fill="#e47c46"/>
  <path d="M204 397h127v75L204 450zm143 0h53v78h-53zm74 0h99v72H421z" fill="#ffbe61"/>
  ${shelf(207, 427, 24)}${shelf(207, 455, 24)}${shelf(425, 427, 18)}${shelf(425, 455, 18)}
  <path d="M202 428h131m-131 28h131m84-28h105m-105 28h105M244 392v102m44-102v102m177-102v102m-123-24h63M194 491h147m68 0h127" stroke="#281932" stroke-width="6"/>
  <path d="M174 352h377l17 39H156z" fill="#f47a4a"/>
  ${repeat(10, (i) => `<path d="M${175 + i * 39} 353h19l${-14 + 3 * i} 38h-20Z" fill="#c84738"/>`)}
  <path d="M155 391h415v6H155z" fill="#532037"/>
  <path d="M280 349h166v39H280z" fill="#19182d" stroke="#ffbb6f" stroke-width="2"/>
  <text x="363" y="374" font-size="12" font-family="Georgia,serif" text-anchor="middle" fill="#ffcf83" letter-spacing="3.8">MIDNIGHT</text>
  <path d="M350 483h48v28h-48z" fill="#b34733"/><circle cx="394" cy="462" r="3" fill="#1f1321"/>
  <g fill="#0e1329"><path d="M0 516h680v54H0zM553 506h57v10h-57zM551 502l-15-38h66l-8 38zM161 506h-36l-7-26h50z"/>
  <path d="M533 464q-51-76 13-28-19-75 18-12 47-67 19 9 56-35 20 31zm-415 15q-38-48 7-28 4-60 20 8 27-40 23 20"/>
  <path d="M201 516q-9-10 0-25l-4-6 2-14 9 7 7-1 9-8v15l-3 7q18 3 21 25z"/>
  <path d="M231 511q35 11 39-10 0-11-9-11" stroke="#0e1329" stroke-width="6" fill="none" stroke-linecap="round"/>
  </g><path d="M205 485h2m8 0h2" stroke="#ffba65" stroke-width="2.5"/>
  <path d="M347 516h55l90 54H259z" fill="#7d3540"/>
  <path d="M349 516h51l26 15H320zm-37 21h125l20 11H294zm-31 20h194l17 10H264z" fill="#eb8951"/>
  <path d="M105 528h120m-83 15h93m278-15h94m-115 19h65m-529 12h92" stroke="#55628a" stroke-width="2"/>
  </svg>`;
}

function pages() {
  const lines = Array.from({ length: 13 }, (_, i) => {
    const k = i / 12;
    return `<path d="M0 395C${-38 + 15 * k} ${288 - 68 * k} ${-126 + 14 * k} ${242 - 78 * k} ${-243 + 137 * k} ${249 - 197 * k}l${-22 - 15 * k} ${131 - 53 * k}C-126 ${342 - 86 * k} -66 ${369 - 82 * k} 0 410Z" fill="#ffeed4" stroke="#201f20" stroke-width="3.4"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 550" aria-hidden="true" focusable="false">
  <defs><pattern id="grain" width="4.5" height="4.5" patternUnits="userSpaceOnUse"><circle r=".7" cx="1" cy="1" fill="#90321f"/></pattern></defs>
  <circle cx="310" cy="244" r="235" fill="#f44f27"/><circle cx="310" cy="244" r="235" fill="url(#grain)"/>
  <path fill="#191b19" d="M22 376Q165 334 310 404Q438 335 595 378l12 35q-189-13-294 35L5 414z"/>
  <g transform="translate(310 24)">${lines}<g transform="scale(-1 1)">${lines}</g></g>
  <path fill="#1c1e1b" d="m278 455q33 16 65 0l-2 11q-30 17-63 0z"/>
  <path fill="#1c1e1b" d="M292 183q28-57 59-60-36 29-45 78zm-34-35q37-74 124-81-79 22-104 96zm-12-24q26-67 72-82-43 29-58 89z"/>
  <g fill="#ffeed4"><path d="m380 139 7 26 27 8-27 6-7 25-7-25-26-6 26-8zM197 158l3 12 14 4-14 4-3 13-4-13-12-4 12-4zM346 235l3 12 14 4-14 4-3 13-4-13-12-4 12-4z"/></g>
  <path d="M176 506h268m-221 13h174m-121 12h68" stroke="#1c1e1b" stroke-width="4"/>
  </svg>`;
}

function reading(lang, edition) {
  const ko = lang === 'ko',
    t = (k, e) => (ko ? k : e),
    night = edition === 'night';
  const shop = t('한밤책방', 'Midnight Books');
  const title = t('한밤책방 낭독회', 'Midnight Books · Reading Night');
  const cover = night
    ? t('불 켜진 책방,<br>목소리가 모이는 밤.', 'The bookshop<br>after dark.')
    : t('한밤책방<br>낭독회', 'Reading<br>Night');
  const hour = t('4월 12일 오후 7시', 'April 12 · 7 pm');
  const room = t('한밤책방 2층 낭독실', 'Reading room, second floor');
  const signup = t('매장 카운터에서 무료로 신청하세요.', 'Sign up for free at the counter.');
  const c = t('선착순 20명', 'First 20 people');
  const lead = night
    ? t(
        '같은 문장도 읽는 사람에 따라 다르게 들립니다. 책장을 넘기던 손을 잠시 쉬고, 옆자리의 목소리에 귀 기울여 보세요.',
        'A sentence changes with the voice that reads it. Put your bookmark in, pull up a chair and listen to the reader beside you.'
      )
    : t(
        '눈으로만 읽던 문장을 소리 내어 읽는 저녁. 한밤책방 2층에서 만나요.',
        'An evening for reading aloud. Join us upstairs at Midnight Books.'
      );
  const titlemark = `<svg viewBox="0 0 44 36" width="36" height="32" aria-hidden="true"><path d="M2 14q11-1 20 8 9-9 20-8v15q-11-1-20 5-10-6-20-5ZM22 22v12" stroke="currentColor" stroke-width="2.5" fill="none"/><circle cx="22" cy="8" r="7" fill="currentColor"/></svg>`;
  const theme = night
    ? `
   body{background:#11172e;color:#fff0d6;--rule:#444861;--accent:#ffba66;--type:Georgia,'Batang','AppleMyungjo','Noto Serif KR',serif}
   header{border-bottom:1px solid var(--rule);padding:24px 0}
   .scene{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:4.2%;padding:42px 0}
   .art{border-radius:46% 46% 0 0 / 49% 49% 0 0;overflow:hidden;border:1px solid #5a5669;position:relative;isolation:isolate}
   .art:after{content:"";position:absolute;inset:0;background-image:radial-gradient(#f9e9bd25 .72px,transparent .9px);background-size:3px 3px;pointer-events:none}
   .kicker{color:var(--accent);display:flex;align-items:center;gap:10px}
   .kicker:before{content:'';width:38px;height:1px;background:currentColor}
   h1{font-size:clamp(2rem,4.75vw,4.6rem);line-height:1.32;letter-spacing:-.055em;margin:23px 0 21px;font-weight:500}
   html[lang=en] h1{font-size:clamp(2.4rem,6.6vw,6.8rem);line-height:1;letter-spacing:-.05em}
   .lead{color:#cecfdd;max-width:26em}
   .details{padding:28px 0;border-block:1px solid var(--rule);display:grid;grid-template-columns:1fr 1fr 1fr 1.15fr;gap:24px}
   .details>div+div{border-left:1px solid var(--rule);padding-left:24px}
   .details b{font-size:clamp(16px,1.5vw,24px);font-weight:600}
   .join{background:#ffba66;color:#16192d;border-radius:4px}
   @media(max-width:840px){.details{grid-template-columns:1fr 1fr}.details>div+div{border:0;padding:0}}
   @media(max-width:680px){.scene{display:flex;flex-direction:column;gap:20px;padding:28px 0 18px;align-items:stretch}.art{max-width:440px;margin:auto}.lead{margin-bottom:0}h1{font-size:clamp(29px,8.5vw,50px);margin:12px 0}.details{gap:18px 12px;padding:20px 0}}
   `
    : `
   body{background:#ffeed4;color:#1b1b19;--rule:#282520;--accent:#a72e0c;--type:'Arial Black','Apple SD Gothic Neo',system-ui,sans-serif}
   header{border-block:3px solid;padding:14px 0;margin-top:25px}
   .scene{display:grid;grid-template-columns:1.1fr 1fr;gap:4vw;align-items:center;padding:26px 0}
   .art{grid-area:1/1}
   h1{font-weight:950;font-size:clamp(52px,8.8vw,142px);line-height:1.04;letter-spacing:-.058em;margin:18px 0}
   html[lang=en] h1{line-height:.91;font-size:clamp(48px,8.8vw,138px)}
   .lead{max-width:22em}
   .kicker{display:inline-block;border:1.5px solid;padding:5px 10px;border-radius:24px}
   .details{display:grid;grid-template-columns:1fr 1.25fr 1fr 1.1fr;gap:20px;align-items:center;border-block:3px solid;padding:22px 0}
   .details b{font-size:clamp(17px,1.6vw,25px);line-height:1.3}
   .join{background:#1b1b19;color:#ffeed4}
   @media(max-width:870px){.details{grid-template-columns:1fr 1fr;gap:18px 12px}}
   @media(max-width:610px){header{margin-top:12px}.scene{display:block;padding:20px 0 0}.art{margin:auto;max-width:390px}.lead{margin:0}.copy h1{font-size:clamp(46px,16vw,86px);margin:14px 0}.details{padding:14px 0}.kicker{font-size:10px}}
   `;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="description" content="${title} · ${hour} · ${room}. ${signup}">
<title>${title}</title>
<style>
*{box-sizing:border-box}
body{margin:0;font:16px/1.65 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI','Malgun Gothic',sans-serif;word-break:keep-all;overflow-wrap:anywhere}
.sheet{width:min(90%,1300px);margin:auto}
header,footer,.shop,summary{display:flex;align-items:center;justify-content:space-between;gap:12px}
.shop{font-size:clamp(16px,1.6vw,24px);font-weight:750;letter-spacing:-.045em;line-height:1.18}
header span,.kicker,dt,footer{font:600 12px/1.5 ui-monospace,Consolas,monospace;letter-spacing:.065em}
header span{color:var(--accent);text-align:right}
h1{font-family:var(--type);text-wrap:balance} .lead{font-size:clamp(15px,1.36vw,21px);line-height:1.8;letter-spacing:-.025em;margin:12px 0}
.art svg{display:block;width:100%;height:auto}
dl,dd{margin:0}dt{color:var(--accent);margin-bottom:6px}dd{line-height:1.35}
summary{list-style:none;cursor:pointer;padding:16px 21px;font-weight:750;min-height:52px;line-height:1.4}
summary::-webkit-details-marker{display:none}
summary:after{content:'+';font-size:24px;font-weight:400}
details[open] summary:after{content:'−'}
summary:focus-visible{outline:3px solid var(--accent);outline-offset:5px}
details p{margin:0;padding:0 20px 18px;font-size:15px}
footer{padding:23px 0;font-family:inherit;letter-spacing:.03em;font-weight:400}
footer small{font:inherit;text-align:right}
${theme}
@media(max-width:520px){header span,footer{font-size:10px}.shop{gap:7px}.shop svg{width:28px}.join{grid-column:1/-1}.art{width:100%}summary{padding:11px 16px}.details>div:nth-child(2){grid-row:2;grid-column:1/-1}header{padding:15px 0}}
@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.scene{padding:12px 0}.join summary,.join p{display:none}.join:before{content:"${signup}";display:block;padding:8px}.sheet{width:96%}.details{break-inside:avoid}}
</style></head>
<body><div class="sheet">
<header><div class="shop">${titlemark}${shop}</div><span>${night ? 'MIDNIGHT BOOKS' : 'READING SERIES'} &nbsp; / &nbsp; 04.12</span></header>
<main><div class="scene">
<div class="copy"><div class="kicker">${t('4월의 낭독회', 'APRIL READING')}</div>
<h1>${cover}</h1>
<p class="lead">${lead}</p></div>
<div class="art">${night ? sky() : pages()}</div></div>
<div class="details">
<div><dl><dt>${t('일시', 'WHEN')}</dt><dd><b>${hour}</b></dd></dl></div>
<div><dl><dt>${t('장소', 'WHERE')}</dt><dd><b>${room}</b></dd></dl></div>
<div><dl><dt>${t('참가', 'ADMISSION')}</dt><dd><b>${t('무료', 'Free')} · ${c}</b></dd></dl></div>
<details class="join"><summary>${t('신청 방법', 'How to join')}</summary><p>${signup}</p></details>
</div></main><footer><span>MIDNIGHT BOOKS</span><small>${t('가상의 행사로 만든 디자인 예시', 'Design study for a fictional event')}</small></footer>
</div></body></html>`;
}
module.exports = { reading };
