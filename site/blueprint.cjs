'use strict';
// This is the same floor, furniture and aisle geometry that runs in Plum Office.
// Use its dependency paths, never an invented schedule or a live user session.
const office = require('../office-plan.js');
const paths = {
  request: 'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2ZM7 9h10M7 13h6',
  branch: 'M4 4h5v5H4zM15 4h5v5h-5zM15 15h5v5h-5zM9 6.5h6M11.5 6.5v9a2 2 0 0 0 2 2H15',
  reuse: 'M21 12a9 9 0 1 1-3-6.7l2 2M20 2v6h-6M12 8v4l3 2',
  search: 'M20 20l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
  terminal: 'M4 6l6 6-6 6M13 18h8',
  book: 'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1ZM12 6v14',
  activity: 'M3 19V9m6 10V4m6 15v-8m6 8V7',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  pause: 'M8 5v14m8-14v14',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  down: 'M12 3v17m-7-7 7 7 7-7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  ceo: 'M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7Z',
  design: 'm4 5 12 2 4 10-3 3-10-4L4 5Zm1 1 6 6m4 1a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM15 22l7-7',
  seo: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  marketing: 'M3 9h6l10-5v15L9 14H3zM9 9v5m-4 0 2 7h4l-2-7m13-4v3',
  product: 'M3 4h18v16H3zM3 9h18M6 6.5h.1M9 6.5h.1m2 6-2 2 2 2m3-4 2 2-2 2',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  copy: 'M9 8h12v13H9zM15 5V3H3v12h3',
  expand: 'M14 3h7v7m0-7-8 8M10 21H3v-7m0 7 8-8',
  next: 'm9 5 7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M4 12l5 5 11-11',
  layers: 'M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4',
  code: 'M7 6l-5 6 5 6m10-12 5 6-5 6M14 4l-4 16',
  mac: 'M4 4h16v13H4z M1.5 20h21 M10 14h4',
  win: 'M3 3h8v8H3z M13 3h8v8h-8z M3 13h8v8H3z M13 13h8v8h-8z',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zm6 10h4v6h-4z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
  zoom: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5M7 10h7m-3.5-3.5v7',
  external: 'M6 18 18 6M7 6h11v11',
};
const icon = (key, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="${key === 'win' ? 'currentColor' : 'none'}" stroke="${key === 'win' ? 'none' : 'currentColor'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
const logo = `<svg width="33" height="33" class="logo" viewBox="30 28 196 198" aria-hidden="true"><path fill="#446abd" d="M38 169 66 155 128 187 190 155 218 169 128 216Z"/><path fill="#6591ed" d="M38 128 66 114 128 146 190 114 218 128 128 175Z"/><path fill="#90b6ff" d="M128 40 218 87 128 134 38 87Z"/></svg>`;
const number = (n) => n.toLocaleString('en-US');
function floor() {
  const rooms = Object.fromEntries(office.ids.map((id) => [id, {}]));
  const steps = ['ceo', 'design', 'marketing', 'seo', 'product'].map((team, i) => ({
    team,
    needs: i === 4 ? [1, 2, 3] : i ? [0] : [],
  }));
  const r = { mode: 'ceo', steps, answers: steps.map((_, i) => ({ status: i ? 'running' : 'done' })) };
  const overlay = office.overlay(rooms, [{ r }]);
  return office
    .draw('release', overlay)
    .replaceAll('class="plan-link"', 'class="plan-link" pathLength="100"');
}
function blueprint({ log, stats, t }) {
  const pair = log.pairs.find((p) => p.name === 'event');
  const totals = stats.results.event;
  const names = {
    ceo: 'CEO',
    design: t('디자인', 'Design'),
    marketing: t('마케팅', 'Marketing'),
    seo: 'SEO',
    product: t('제품개발', 'Product'),
  };
  const skills = {
    ceo: t('부서와 모델 배정', 'Team and model selection'),
    design: t('화면 설계', 'Page layout'),
    marketing: t('첫 화면 카피', 'Opening copy'),
    seo: t('제목과 검색 설명', 'Title and search snippet'),
    product: t('세 결과를 HTML로 통합', 'Three inputs into one HTML file'),
  };
  const model = { 'gpt-6.1-sol': 'Sol', 'gpt-6-luna': 'Luna', 'gpt-6.1-terra': 'Terra' };
  const effort = { low: t('낮음', 'Low'), medium: t('보통', 'Medium') };
  const tally = (c) => c.usage.input_tokens + c.usage.output_tokens;
  const labels = Object.keys(names)
    .map(
      (id) =>
        `<button class="pin pin-${id}" data-pin="${id}" aria-pressed="${id === 'ceo'}" aria-label="${names[id]} · ${skills[id]}">${icon(id, 16)}<span>${names[id]}</span></button>`
    )
    .join('');

  const chapters = [
    [
      t('배정', 'Plan'),
      t('총괄 AI가 일을 나눕니다.', 'The CEO assigns the work.'),
      t(
        '요청에 맞는 팀을 고르고 각 팀의 모델과 추론량을 정합니다.',
        'Your AI lead picks teams, models and reasoning effort for this brief.'
      ),
    ],
    [
      t('협업', 'Create'),
      t('세 팀이 동시에 시작합니다.', 'Three teams get to work.'),
      t(
        '디자인은 구성, 마케팅은 첫 문장, SEO는 검색 설명을 맡습니다.',
        'Design plans the layout. Marketing writes the opening. SEO drafts the search snippet.'
      ),
    ],
    [
      t('완성', 'Combine'),
      t('한 페이지로 합칩니다.', 'One page comes together.'),
      t(
        '제품개발팀이 세 팀의 결과를 받아 HTML 파일 하나로 만듭니다.',
        'Product turns all three contributions into a single HTML file.'
      ),
    ],
    [
      t('재사용', 'Reuse'),
      t('다음엔 배정을 꺼내 씁니다.', 'Use the same plan again.'),
      t(
        '저장한 배정으로 다시 실행해 총괄 AI 호출을 한 번 줄였습니다.',
        'Reusing the saved plan skipped one planning call in this run.'
      ),
    ],
  ];
  // Mark the selected team's share of the total using the same counters as the study.
  function distribution(side, selected) {
    const total = totals[side].total;
    let at = 0;
    const blocks = pair[side].calls
      .map((c) => {
        const x = at;
        at += tally(c);
        return `<rect class="share-${c.team}${selected === c.team ? ' chosen' : ''}" x="${((100 * x) / total).toFixed(3)}%" width="${((100 * tally(c)) / total).toFixed(3)}%" y="0" height="6"/>`;
      })
      .join('');
    return `<svg class="share-bar" aria-hidden="true" height="6" width="100%">${blocks}</svg>`;
  }
  const detail = ['a', 'b']
    .map((k) =>
      pair[k].calls
        .map(
          (
            c
          ) => `<div class="pin-readout" data-status="${k}-${c.team}" ${k === 'a' && c.team === 'ceo' ? '' : 'hidden'}>
    <div class="read-side">${icon(c.team, 19)}<strong>${names[c.team]}</strong><small title="${t('요청 모델과 추론량', 'Requested model and reasoning effort')}"><span class="sr-only">${t('요청 모델과 추론량', 'Requested model and reasoning effort')} </span>${model[c.model]} · ${effort[c.effort]}</small></div>
    <span>${skills[c.team]}</span>
    <div class="read-number"><strong>${number(tally(c))}</strong> <small>${t('토큰', 'tokens')}</small></div>
    ${distribution(k, c.team)}
  </div>`
        )
        .join('')
    )
    .join('');
  return `<div class="flow-track" id="workflow">
  <figure id="floor" class="drawing" data-side="a" data-focus="ceo" data-phase="0">
   <figcaption class="sr-only">${t('낭독회 웹페이지 제작 · 첫 배정과 재사용 비교', 'Bookshop event page · First run and reuse')}</figcaption>
   <div class="frame flow-canvas">
   <div class="flow-brief">
      <span class="drawing-label">${icon('request', 17)}${t('요청 요약', 'Brief')}</span>
      <q>${t('한밤책방 낭독회 안내 페이지를 만들어 줘.', 'Make an event page for Midnight Books’ reading night.')}</q>
      <div class="phase-copy">${chapters.map(([, title, desc], i) => `<div data-narrative="${i}" ${i ? 'hidden' : ''}><strong>${title}</strong><p>${desc}</p></div>`).join('')}</div>
   </div>
   <div class="paper">
      <div class="markers" aria-hidden="true"><span>PLUM OFFICE &nbsp; / &nbsp; 01</span><span>1F</span></div>
      <div class="plan-shell">
        ${floor()}
        <div class="pins" inert>${labels}</div>
      </div>
      <div class="markers">
        <span class="js-only inspect-hint">${t('부서를 눌러 보세요', 'Select a team')}</span>
        <span class="scroll-hint">${t('스크롤하거나 부서를 선택하세요', 'Scroll or choose a team')}</span>
        <button data-resume>${icon('down', 13)}${t('스크롤에 맞춰 보기', 'Resume with scroll')}</button>
        <span aria-hidden="true"></span>
      </div>
   </div>
   <div class="flow-inspect">
      <div class="side-pick js-only" role="group" aria-label="${t('실행 선택', 'Select a run')}">
        <button aria-pressed="true" data-side-choice="a">${t('첫 배정', 'First run')}</button>
        <button aria-pressed="false" data-side-choice="b">${t('재사용', 'Reuse')}</button>
      </div>
      <div class="panel-log">
        <div aria-live="polite" aria-atomic="true">${detail}</div>
        ${['a', 'b'].map((k) => `<div class="ruler" data-count="${k}" ${k === 'b' ? 'hidden' : ''}>${t('전체', 'Total')} · ${pair[k].calls.length}${t('회 호출', ' calls')}<strong>${number(totals[k].total)} ${t('토큰', 'tokens')}</strong></div>`).join('')}
        <button class="icon-button js-only" data-next-team aria-label="${t('다음 부서', 'Next team')}">${icon('arrow', 17)}</button>
      </div>
   </div>
   </div>
   <div class="flow-foot frame js-only">
    <a class="run-label" href="#numbers" data-event-study>${icon('activity', 16)} ${t('이 업무 실측 보기', 'Study this run')} ${icon('external', 14)}</a>
    <div class="flow-steps" role="group" aria-label="${t('작업 단계', 'Workflow stage')}">
     ${chapters.map(([label], i) => `<button data-phase-choice="${i}" aria-pressed="${!i}"><b>0${i + 1}</b>${label}</button>`).join('')}
    </div>
    <a class="scroll-cue" href="#tour"><span>${t('앱 둘러보기', 'App tour')}</span>${icon('down', 16)}</a>
   </div>
  </figure></div>`;
}
module.exports = { blueprint, icon, logo };
