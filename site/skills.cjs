'use strict';
const { icon } = require('./blueprint.cjs');

// Metadata from our RC4 import check. No remote SKILL.md, client, CLI or
// private profile is included in this interactive, entirely offline example.
const sample = {
  repo: 'vercel-labs/agent-skills',
  revision: '18e8440',
  name: 'web-design-guidelines',
  body: 1809,
  withReference: 9850,
  reference: 'references/command.md',
};
const number = (n) => n.toLocaleString('en-US');
function skills({ t, rel, lang }) {
  const items = [
    ['design', t('디자인팀', 'Design'), t('화면 설계', 'Interface design')],
    ['product', t('제품개발팀', 'Product'), t('웹 구현', 'Web implementation')],
    ['seo', t('SEO팀', 'SEO'), t('제목·검색 설명', 'Title and search snippet')],
  ];
  // Percentage endpoints keep the paths attached to their respective rows.
  const wire = (name, path) =>
    `<g data-wire="${name}" class="${name === 'design' || name === 'body' ? 'linked' : ''}"><path d="${path}"/><path d="${path}"/></g>`;
  return `<section id="skills" class="skill-section section" aria-labelledby="skill-title">
 <div class="frame">
  <div class="section-key">02 <span>/</span> ${t('팀과 스킬', 'Teams & skills')}</div>
  <div class="skill-heading" data-reveal>
   <h2 id="skill-title">${t('찾아낸 스킬을 <br>필요한 팀에만.', 'Give the right skills <br>to the right teams.')}</h2>
   <p>${t('공유받은 설치 명령이나 GitHub 주소를 앱에 붙여 넣으세요. 원문을 확인하고, 함께 보낼 문서와 적용할 업무를 직접 고릅니다.', 'Paste an install command or a GitHub link into Plum Office. Review the source, choose the reference files, then connect the skill to specific assignments.')}</p>
  </div>
  <div class="skill-lab" data-reveal data-enabled="true" data-linked="true" data-body="${sample.body}" data-extra="${sample.withReference}">
    <div class="lab-title"><strong>${icon('book', 19)}${t('스킬 연결 체험', 'Try connecting a skill')}</strong>
      <span>${t('예시 · 설치나 전송 없음', 'Demo · Nothing installed or sent')}</span>
      <button class="js-only" data-reset-skill>${icon('reuse', 15)}${t('초기화', 'Reset')}</button>
    </div>
    <div class="skill-command">${icon('terminal', 19)}
      <code dir="ltr" id="sample-command">npx skills add <strong>${sample.repo}</strong> --skill <strong>${sample.name}</strong></code>
      <button class="js-only" data-copy-skill aria-label="${t('스킬 설치 명령 복사', 'Copy command for the skill installer')}">${icon('copy', 16)}<span>${t('명령 복사', 'Copy command')}</span></button>
    </div>
    <div role="status" class="copy-response" id="command-response"></div>
    <div class="lab-map">
     <div class="lab-files">
       <h3>${icon('folder', 18)}${sample.name}</h3>
       <p>${sample.repo} <span>· ${sample.revision}</span></p>
       <div class="doc-row fixed">${icon('file', 18)}<span><b>SKILL.md</b>${t('기본 본문', 'Primary instructions')}</span>${icon('check', 18)}</div>
       <label class="doc-row">${icon('file', 18)}<span><b>${sample.reference}</b>${t('참고 문서 포함', 'Include reference')}</span>
         <input type="checkbox" id="skill-reference" disabled>
       </label>
     </div>
     <svg class="lab-lines incoming" viewBox="0 0 100 210" preserveAspectRatio="none" aria-hidden="true">
        ${wire('body', 'M0 104H100')}${wire('reference', 'M0 176C58 176 38 104 92 104H100')}
     </svg>
     <div class="lab-switch">
       <div class="character-count" role="status" aria-atomic="true"><span>${t('업무당 추가', 'Per task')}</span><strong id="skill-length">${number(sample.body)}${t('자', ' chars')}</strong></div>
       <div class="hub">${icon('layers', 35)}</div>
       <button class="skill-power js-only" role="switch" aria-checked="true" aria-label="${t('스킬 사용', 'Enable skill')}"><i></i><span>${t('사용 중', 'Enabled')}</span></button>
     </div>
     <svg class="lab-lines outgoing" viewBox="0 0 100 210" preserveAspectRatio="none" aria-hidden="true">
        ${wire('design', 'M0 104H12C69 104 42 32 100 32')}
        ${wire('product', 'M0 104H100')}
        ${wire('seo', 'M0 104H12C69 104 42 176 100 176')}
     </svg>
     <div class="lab-teams" role="group" aria-label="${t('연결할 팀과 업무', 'Link teams and assignments')}">
       ${items
         .map(
           ([id, label, task], i) => `<label class="target-row">
       <i>${icon(id, 20)}</i><span><b>${label}</b>${task}</span><input type="checkbox" data-recipient="${id}" ${i ? '' : 'checked'} disabled></label>`
         )
         .join('')}
     </div>
    </div>
    <div class="lab-result" role="status" aria-atomic="true">
      <div><b id="scope-message">${t('디자인팀의 화면 설계에만 적용합니다.', 'Applies only to Interface design in Design.')}</b>
      <span id="scope-detail">${t('SKILL.md 본문만 포함합니다.', 'Only the SKILL.md body is included.')}</span></div>
    <a class="skill-screen" href="${rel}assets/skills-${lang}.png">${t('실제 설치 화면 보기', 'See the installer')} ${icon('expand', 14)}</a></div>
    <noscript><p>${t('참고 문서를 포함하면 업무 1회당 ' + number(sample.withReference) + '자가 추가됩니다. 앱에서는 팀과 업무를 여러 개 선택할 수 있습니다.', 'Including the reference brings the total to ' + number(sample.withReference) + ' characters per assignment. The app supports multiple assignments.')}</p></noscript>
  </div>
  <div class="skill-notes" data-reveal>
    <div><h3>${icon('branch', 19)}${t('우리 방식에 맞는 팀', 'Make the teams yours')}</h3><p>${t('기본 11개 팀과 58개 업무에서 시작하세요. 팀의 이름과 역할을 바꾸고, 잠시 끄거나 제거할 수 있습니다. 전담 팀은 최대 6개까지 추가할 수 있습니다.', 'Start with 11 teams and 58 assignments. Rename, pause or remove teams, or add up to six teams with their own instructions.')}</p></div>
    <div><h3>${icon('lock', 19)}${t('설치와 업데이트는 직접 확인', 'Review each update')}</h3><p>${t('명령어는 주소를 읽는 데만 씁니다. 설치본은 앱에 따로 저장하고, 동봉된 스크립트는 실행하지 않습니다. 업데이트는 원문을 비교한 뒤 교체하세요.', 'Plum reads the source from your command and keeps a copy in the app. It never runs bundled scripts. Compare revisions before replacing a skill.')}</p>
    </div>
  </div>
 </div></section>`;
}
module.exports = { skills };
