'use strict';
const { icon } = require('./blueprint.cjs');
const { difference } = require('../cost-core.js');
const n = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 8 });
const metric = (k, v) => (k === 'api' ? '$' + n(v) : n(v));
const delta = (a, b) => {
  const { percent } = difference(a, b);
  const sign = percent < 0 ? '−' : percent > 0 ? '+' : '';
  return percent == null ? '—' : sign + Math.abs(percent).toFixed(1) + '%';
};
function bars({ a, b }, key) {
  const max = Math.max(a[key], b[key]) || 1;
  return `<svg class="bar-pair" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6H120M0 16H120"/><rect width="${(120 * a[key]) / max}" height="6" y="3" rx="1.5"/><rect width="${(120 * b[key]) / max}" height="6" y="13" rx="1.5"/></svg>`;
}
const originals = require('../docs/outputs.json');
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function outputs({ t, rel, names, attachment }) {
  const pair = (name) =>
    `<section class="original-pair" aria-labelledby="original-${name}"><h3 id="original-${name}">${names[name]}</h3><div>${[
      'a',
      'b',
    ]
      .map((k) => {
        const text = originals[name][k],
          first = k === 'a';
        const header = first ? t('첫 배정', 'First run') : t('재사용', 'Saved workflow');
        const count = n(Array.from(text).length);
        const alt = first
          ? t(
              '한밤책방 낭독회 일정과 신청 방법이 담긴 안내 페이지',
              'Korean reading event flyer with a title, list of venue details and sign-up instructions'
            )
          : t(
              '제목과 날짜를 강조하고 신청 안내로 이동하는 버튼을 둔 페이지',
              'Korean event page with an invitation, prominently displayed date and sign-up button'
            );
        return `<figure><figcaption><i class="${k}"></i>${header}<span>${count}${t('자', ' characters')}</span></figcaption>${name === 'event' ? `<a class="original-link" href="${rel}assets/event-${k}.png" target="_blank" rel="noopener" aria-label="${t('실험 원본 캡처 열기', 'Open original capture')} · ${header} · ${alt}">${t('실험 원본 캡처 열기', 'Open original capture')} ${icon('external', 15)}</a>` : `<p lang="ko">${escape(text)}</p>`}</figure>`;
      })
      .join('')}</div></section>`;
  return `<details class="outputs" id="outputs"><summary>${t('실제 결과물 6개 비교', 'Compare the six outputs')}</summary><div>
  <p>${t('가상 업무에서 받은 최종 원고와 웹페이지입니다. 문구는 고치지 않았습니다. 웹페이지는 원본 HTML을 같은 너비로 열어 캡처했습니다. 글자 수에는 공백, 줄바꿈, HTML 태그가 들어갑니다.', 'These are the unedited Korean responses to the fictional tasks. The screenshots show both HTML pages at the same width. Character counts include spaces, line breaks and HTML tags.')}</p>
  ${Object.keys(originals).map(pair).join('')}
  <p><a href="#examples">${t('새 낭독회 디자인 2종 보기', 'Explore both new reading night designs')} ↑</a></p>
  <a href="${rel}assets/outputs.json" ${attachment('assets/outputs.json')}>${icon('download', 16)} ${t('원고와 HTML 원문 받기', 'Download the text and HTML')} · JSON</a>
  </div></details>`;
}
function benchmark({ stats, log, t, rel, attachment }) {
  const names = {
    all: t('세 업무 합계', 'All three tasks'),
    notice: t('휴관 공지', 'Closure notice'),
    decision: t('행사장 비교', 'Venue decision'),
    event: t('행사 웹페이지', 'Event page'),
  };
  const quality = {
    all: t(
      '핵심 조건 충족은 첫 배정 3/3, 재사용 2/3이었어요. 다시 만든 웹페이지는 1,800자 제한을 29자 넘겼어요.',
      'The first runs met the checked requirements in 3 of 3 tasks. Reuse met them in 2 of 3. The new page exceeded its 1,800-character limit by 29.'
    ),
    notice: t(
      '두 답변 모두 휴관일과 재개장 시각을 제목 한 줄과 본문 두 문장에 담았어요. 최종 원고는 각각 54자, 65자였어요.',
      'Both notices had a title and two sentences with the closure date and reopening time. The final drafts were 54 and 65 characters.'
    ),
    decision: t(
      '두 번 모두 45명이 들어가는 60석의 B 행사장을 골랐어요. 25만 원 예산에서 대관료를 내고 1만 원이 남는다는 계산도 맞았어요.',
      'Both runs chose venue B with 60 seats for 45 people. Both correctly calculated ₩10,000 left from a ₩250,000 budget.'
    ),
    event: t(
      '두 페이지 모두 일정과 신청 방법을 갖췄어요. HTML 원문은 1,387자에서 1,829자로 늘어 재사용 결과가 1,800자 제한을 29자 넘겼어요.',
      'Both pages included the schedule and sign-up details. HTML grew from 1,387 to 1,829 characters. The second run exceeded the limit by 29.'
    ),
  };
  const header = (a, b) =>
    `<span role="columnheader">${t('항목', 'Metric')}</span><span aria-hidden="true"></span><span role="columnheader"><i class="a"></i>${a}</span><span role="columnheader"><i class="b"></i>${b}</span><span role="columnheader">${t('변화', 'Change')}</span>`;
  const row = (pair, k, text, mode = '') => {
    const field = mode === 'flat' ? (k === 'api' ? 'noDiscountApi' : 'noDiscountCredits') : k;
    const a = pair.a[field],
      b = pair.b[field];
    return `<div role="row" class="measure-row" data-value="${field}" ${mode ? 'data-price="' + mode + '"' : ''} ${mode === 'flat' ? 'hidden' : ''}>
     <strong role="rowheader">${text}</strong><div aria-hidden="true">${bars(pair, field)}</div><span role="cell">${metric(k, a)}</span><span role="cell">${metric(k, b)}</span><b role="cell">${delta(a, b)}</b></div>`;
  };
  const components = Object.entries(stats.breakdown)
    .map(([name, { planning, teams }]) => {
      const { a, b } = stats.results[name];
      // Both bars use a common scale. The planning call is part of run A.
      const maximum = Math.max(a.total, b.total, 1);
      const width = (total) => (100 * total) / maximum;
      const bar = (run, first = false) => {
        const lead = first ? width(planning.total) : 0;
        const rest = width(run.total) - lead;
        return `<div class="token-band">
          <div><span>${first ? t('첫 배정', 'First run') : t('재사용', 'Reuse')} · ${run.calls}${t('회 호출', run.calls === 1 ? ' call' : ' calls')}</span><b>${n(run.total)} ${t('토큰', 'tokens')}</b></div>
          <svg width="100%" height="14" aria-hidden="true">${first ? `<rect width="${lead}%" height="14" class="lead-cost"/>` : ''}<rect x="${lead}%" width="${rest}%" height="14"/></svg>
        </div>`;
      };
      const share = (key) => ((planning[key] / a[key]) * 100).toFixed(1) + '%';
      return `<div data-stage="${name}" ${name === 'all' ? '' : 'hidden'}>
       <h3>${names[name]} <span>${t('전체 토큰 변화', 'Change in total tokens')}</span></h3>
       <strong class="main-delta">${delta(a.total, b.total)}</strong>
       <div class="legend"><span>${t('CEO 배정', 'CEO planning')}</span><span>${t('부서 작업', 'Team work')}</span></div>
       ${bar(a, true)}${bar(b)}
       <div class="lead-share"><b>${t('첫 배정에서 CEO가 쓴 양', 'Planning in the first run')}</b><span>${n(planning.total)} ${t('토큰', 'tokens')}</span>${[
         'normal',
         'flat',
       ]
         .map((m) => {
           const key = m === 'normal' ? 'api' : 'noDiscountApi';
           return `<span data-price="${m}" ${m === 'flat' ? 'hidden' : ''}>${metric('api', planning[key])} <small>${t('환산액의 ' + share(key), share(key) + ' of the estimate')}</small></span>`;
         })
         .join('')}</div>
       <p>${t('부서 작업은 두 번 모두 ' + teams.calls + '회 호출했고, 사용량은 ' + n(teams.total) + '토큰에서 ' + n(b.total) + '토큰으로 바뀌었습니다.', 'Team calls stayed at ' + teams.calls + ' per run. Excluding planning, they used ' + n(teams.total) + ' tokens on the first run and ' + n(b.total) + ' on reuse.')}</p>
       </div>`;
    })
    .join('');
  const cases = Object.entries(stats.results)
    .map(
      ([id, pair]) => `<div data-results="${id}" ${id === 'all' ? '' : 'hidden'}>
    <div role="table" aria-label="${names[id]}">
    <div role="row" class="measure-row grid-labels">${header(t('첫 배정', 'First'), t('재사용', 'Reuse'))}</div>
    ${row(pair, 'calls', t('앱 호출', 'App calls'))}
    ${row(pair, 'total', t('전체 토큰', 'Total tokens'))}
    ${row(pair, 'raw', t('전체 입력', 'All input'))}
    ${row(pair, 'cached', t('입력 중 캐시', 'Cached input'))}
    ${row(pair, 'output', t('출력 토큰', 'Output tokens'))}
    ${['normal', 'flat'].map((m) => row(pair, 'credits', t('크레딧 환산', 'Credit equiv.'), m) + row(pair, 'api', t('API 단가 환산', 'API equiv.'), m)).join('')}
    </div><div class="measure-row unknown"><strong>${t('실제 청구액', 'Actual bill')}</strong><span>${t('건별 청구 정보 없음', 'No per-call billing data')}</span></div>
    <div class="quality ${['all', 'event'].includes(id) ? 'alert' : ''}"><span>${t('결과 확인', 'Output check')}</span><p>${quality[id]}</p></div>
  </div>`
    )
    .join('');
  const model = (m) => m.replace('gpt-', 'GPT-').replace(/-([a-z])/, (_, c) => ' ' + c.toUpperCase());
  const prices = Object.entries(stats.rates)
    .map(
      ([id, rate]) =>
        `<tr><th scope="row">${model(id)}</th><td>${rate.api.join(' / ')}</td><td>${rate.credits.join(' / ')}</td></tr>`
    )
    .join('');
  const raw = log.pairs
    .map(({ name, request }) => `<li><strong>${names[name]}</strong><p lang="ko">${escape(request)}</p></li>`)
    .join('');
  return `<section class="numbers section" id="numbers" aria-labelledby="num-title"><div class="frame">
   <div class="section-key">03 <span>/</span> ${t('사용량 실측', 'Usage study')}</div>
   <div class="study-head">
    <h2 id="num-title">${t('같은 일을 다시 맡기면?', 'What changes on reuse?')}</h2>
    <div class="case-buttons js-only" role="group" aria-label="${t('비교 업무', 'Select a task')}">${Object.entries(
      names
    )
      .map(([key, label]) => `<button aria-pressed="${key === 'all'}" data-case="${key}">${label}</button>`)
      .join('')}</div>
   </div>
   <div class="num-layout">
    <div class="num-copy">
     <div class="planning" aria-live="polite">${components}</div>
     <p class="study-limit">${t('같은 요청을 새 배정과 저장한 배정으로 한 번씩 실행했습니다. Codex는 17회 모두 토큰 수만 보고했습니다. 실제 청구액의 차이는 알 수 없습니다.', 'We ran each task once with a new plan and once with a saved plan. Codex reported tokens, but no charges, for all 17 calls. Actual bill changes are unknown.')}</p>
     <div class="source-meta">Plum Office v${stats.version} &nbsp; · &nbsp; Codex CLI<br>${stats.date} &nbsp; · &nbsp; ${t('한국어 요청 3쌍', '3 Korean prompt pairs')}</div>
     <div class="source-links"><a href="${rel}assets/measurements.csv" ${attachment('assets/measurements.csv')}>${icon('download', 16)} CSV</a><a href="${rel}assets/measurements.json" ${attachment('assets/measurements.json')}>${icon('download', 16)} JSON</a><a href="#outputs">${t('결과물 보기', 'See outputs')} ↓</a></div>
    </div>
    <div class="report">
      
      <div aria-live="polite" aria-atomic="true" class="results">${cases}</div>
      <label class="cache-switch js-only"><input type="checkbox" id="cache">${t('캐시에도 일반 입력 단가 적용', 'Price cached tokens as regular input')}</label>
      <p id="pricing-mode" data-price="normal">${t('실제 캐시 읽기 수량과 표준 할인 단가를 적용했습니다.', 'Uses reported cache reads at the standard discounted rate.')}</p>
      <p data-price="flat" hidden>${t('가정 계산입니다. 같은 토큰에 캐시 할인만 빼고 환산했습니다.', 'Hypothetical. The same tokens are priced without a cache discount.')}</p>
    </div>
   </div>
   <div class="method">
   ${outputs({ t, rel, names, attachment })}
   <details><summary>${t('무엇을 어떻게 측정했나요?', 'How was the comparison run?')}</summary>
    <div><p>${t('가상 자료로 만든 요청 세 개를 로그인한 Codex CLI로 한 번씩 비교했습니다. RC1의 실제 화면과 실행 모듈을 사용했고, 화면과 모듈 사이는 테스트용 연결로 이었습니다. 첫 실행은 Sol의 낮은 추론으로 배정합니다. 요청에서 부서와 역할을 지정했고 부서 수 상한은 차례로 1, 2, 4로 두었습니다. 별도 검수와 이전 대화, 파일 첨부는 껐습니다.', 'We compared three fictional tasks once each with a signed-in Codex CLI. A test bridge connected the RC1 interface to its production runner. Sol at low effort planned each first run. The requests specified the roles, with department limits of 1, 2 and 4. No review step, prior conversation or attachments were included.')}</p>
    <p>${t('RC4에서는 저장해 둔 응답을 오프라인으로 재생해 계산을 확인했습니다. 17건 중 9건의 지시문이 달라져 이번 버전의 절감률은 알 수 없습니다.', 'RC4 replayed the recorded replies offline to check the calculations. Nine of 17 prompts have changed. Savings in RC4 remain unmeasured.')}</p>
    <p>${t('두 번째 실행은 같은 요청과 팀, 모델, 추론량, 인계 순서를 사용합니다. 첫 배정은 CEO가 지시문을 만들어 주고 재사용은 부서에 원요청을 줍니다. 순서를 무작위로 바꾸지 않았고 캐시와 응답 길이도 달랐습니다. 이 작은 표본으로 다른 업무의 품질이나 절감률을 예측하기 어렵습니다.', 'Run B kept the user request, teams, model settings, effort and dependencies. Run A sent CEO-written briefs to teams. Run B sent the original request. The order was fixed, and cache hits and output lengths varied. These three pairs cannot predict savings or quality for another workload.')}</p>
    <p>${t('한 번의 호출은 앱이 클라이언트에 보낸 작업 한 건입니다. 서비스 내부 요청 수는 알 수 없습니다. 품질은 명시된 일정·수치·형식과 분량 등 핵심 조건만 확인했습니다.', 'A call counts one app job sent to a client. Internal provider requests are unknown. Output checks covered selected requirements such as dates, numerical constraints, format and length.')}</p></div>
   </details>
   <details><summary>${t('환산식과 기준 단가', 'Formula and rate sources')}</summary><div>
    <p>${t('전체 토큰은 입력과 출력의 합입니다. 캐시는 입력에, 추론은 출력에 이미 포함됩니다. 비용은 각 호출의 일반 입력, 캐시 읽기, 출력에 해당 단가를 곱한 뒤 더하고 100만으로 나눕니다. 증감률은 두 실행의 차이를 첫 실행 값으로 나눕니다.', 'Total tokens equal input plus output. Input includes cache reads, and output includes reasoning. For each call, multiply uncached input, cached input and output by their rates, sum the products and divide by one million. Percent changes use the first run as the baseline.')}</p>
    <table><caption>${stats.rateDate} · ${t('100만 토큰당 입력 / 캐시 읽기 / 출력', 'Per million tokens, uncached input / cache read / output')}</caption><thead><tr><th>${t('요청 모델', 'Requested model')}</th><th>API · USD</th><th>${t('표준 크레딧', 'Standard credits')}</th></tr></thead><tbody>${prices}</tbody></table>
    <p>${t('응답에서 실제 모델 ID와 금액이 오지 않아 요청한 모델을 사용했습니다. 표준 텍스트 단가 기준이며 구독 한도, 세금, 고속 실행, 별도 쓰기 요금을 반영하지 않았습니다. 두 환산치는 같은 기록을 서로 다른 단위로 계산한 값입니다.', 'The client did not return model IDs or charges. We used requested models and standard text rates. Plan allowances, tax, speed premiums and separate cache-write fees are excluded. Both equivalents express the same usage in different units.')}</p>
    <p><a href="${stats.sources.api}">OpenAI API ${icon('external', 14)}</a> &nbsp; <a href="${stats.sources.sol}">GPT-6.1 Sol ${icon('external', 14)}</a> &nbsp; <a href="${stats.sources.credits}">${t('크레딧 요율', 'Credit rates')} ${icon('external', 14)}</a></p></div>
   </details>
   <details><summary>${t('실험에 쓴 요청 원문', 'Original Korean prompts')}</summary><div><ol>${raw}</ol></div></details>
   </div>
  </div></section>`;
}
module.exports = { benchmark };
