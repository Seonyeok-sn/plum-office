'use strict';
// Maintainer task only. Uses the real UI and scheduler, with synthetic text on an
// in-process test bridge. Nothing from any installed client or user profile is read.
const path = require('node:path');
const assert = require('node:assert/strict');
const { launch, entry } = require('../tests/browser.cjs');
const { models } = require('../pipeline.js');
const folder = path.resolve(__dirname, '../docs/images');

const { mockBridge, brief, connectFixture } = require('../tests/bookshop.cjs');
const { openComparison } = require('../tests/measured.cjs');

// Detail frames are rendered by the app at high device density. Coordinates
// refer to the same 1500 × 942 CSS viewport as the full window. Cropping the
// low-density full screenshot in the website would enlarge text and fine lines.
const frames = {
  handoff: [271, 184, 606, 381],
  approval: [901, 137, 598, 376],
  editor: [400, 49, 700, 440],
  skills: [428, 186, 660, 415],
  comparison: [115, 281, 716, 450],
};
async function photograph(language, detail) {
  const context = {
    viewport: { width: 1500, height: 942 },
    deviceScaleFactor: detail ? 5 : 2,
    reducedMotion: 'reduce',
  };
  const browser = await launch(language);
  try {
    const p = await browser.newPage(context);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('Unexpected network request');
    });
    p.setDefaultTimeout(7000);
    await p.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
    await p.goto(entry);
    await connectFixture(p);
    const data = await p.evaluate(brief);
    const shot = async (name, page = p) => {
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(1, 1);
      if (language === 'en')
        assert.doesNotMatch((await page.innerText('body')).replace('한국어', ''), /[가-힣]/);
      const narrow = name.startsWith('narrow-');
      const [x, y, width, height] = detail ? frames[name] : [0, 0, 1500, 942];
      if (detail && name === 'handoff') {
        for (const selector of ['.office-map', '.floor-steps']) {
          const rect = await page.locator('.floor-inline ' + selector).boundingBox();
          assert(
            rect.x >= x &&
              rect.x + rect.width <= x + width &&
              rect.y >= y &&
              rect.y + rect.height <= y + height,
            language + ' handoff frame clips ' + selector
          );
        }
      }
      const png = await page.screenshot({
        path: path.join(
          narrow ? path.resolve(__dirname, '../.checks') : folder,
          name + (detail ? '-detail-' : '-') + language + '.png'
        ),
        ...(detail ? { clip: { x, y, width, height } } : {}),
        scale: 'device',
        animations: 'disabled',
        caret: 'hide',
      });
      if (!narrow) {
        assert.equal(png.readUInt32BE(16), width * context.deviceScaleFactor);
        assert.equal(png.readUInt32BE(20), height * context.deviceScaleFactor);
      }
    };
    await p.click('[data-do=directory]');
    await p.evaluate(() => document.activeElement.blur());
    await p.waitForSelector('.catalog .sk-addon');
    // A local in-memory package for the documentation only. Preview the
    // actual import flow without shipping an installed skill or making a call.
    await p.click('[data-skill-action=library]');
    await p.evaluate((ko) => {
      const docs = [
        [
          'SKILL.md',
          [
            '---',
            'name: event-page-review',
            'description: ' +
              (ko
                ? '행사 페이지를 공개하기 전에 일정과 신청 동선을 검토합니다.'
                : 'Check an event page for missing details and registration steps.'),
            '---',
            '',
            ko ? '# 행사 안내 페이지 검토' : '# Event page review',
            '',
            ko ? '## 1. 첫 화면' : '## 1. First screen',
            ko
              ? '- 행사명, 날짜, 시작 시간, 장소가 원자료와 일치하는지 확인한다.'
              : '- Check the title, date, start time and venue against the brief.',
            ko
              ? '- 모바일에서도 제목과 참여 방법이 함께 보이는지 살핀다.'
              : '- Keep the title and signup method visible together on mobile.',
            '',
            ko ? '## 2. 신청 방법' : '## 2. Registration',
            ko
              ? '- 현장 신청과 온라인 신청을 구별한다.'
              : '- Distinguish in-person signup from online booking.',
            ko
              ? '- 정원과 참가비 정보가 없다면 주최자에게 확인할 항목으로 남긴다.'
              : '- Flag missing capacity and price for the organizer.',
            '',
            ko ? '## 3. 검토 결과' : '## 3. Review notes',
            ko
              ? '고칠 위치와 이유를 적고, 바로 사용할 수 있는 수정 문구를 제시한다.'
              : 'Name each issue, explain it and propose replacement copy.',
          ].join('\n'),
        ],
        [
          'references/accessibility.md',
          ko
            ? '키보드와 화면 읽기 도구로 신청 동선을 점검한다.'
            : 'Check keyboard navigation and reading order.',
        ],
        [
          'references/checklist.md',
          ko ? '날짜 · 장소 · 인원 · 신청 방법' : 'Date · Venue · Capacity · Registration',
        ],
      ];
      const input = document.getElementById('pkFolder');
      const files = docs.map(([path, body]) => {
        const file = new File([body], path.split('/').pop());
        Object.defineProperty(file, 'webkitRelativePath', { value: 'event-page-review/' + path });
        return file;
      });
      Object.defineProperty(input, 'files', { value: files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, language === 'ko');
    await p.waitForSelector('#pkSource pre');
    await p.click('[data-pkg=addTeam]');
    await p.selectOption('[data-pkteam="1"]', 'product');
    await p.selectOption('[data-pkskill="1"]', '웹 구현');
    await p.evaluate(() => document.activeElement.blur());
    await shot('skills');
    await p.evaluate(() => {
      document.getElementById('dialog').close();
    });
    await p.fill('#ask', data.request);
    await p.press('#ask', 'Enter');
    await p.waitForFunction(() => previewTest.calls.length === 1);
    await p.evaluate((plan) => previewTest.reply(0, JSON.stringify(plan)), data.plan);
    await p.waitForFunction(() => historyRow()?.awaiting);
    await shot('approval');
    await p.locator('[data-do=editPlan]').first().click();
    await shot('editor');
    await p.keyboard.press('Escape');
    await p.locator('[data-do=ceoApprove]').first().click();
    await p.waitForFunction(() => previewTest.calls.length === 4);
    await p.evaluate((replies) => replies.forEach((text, i) => previewTest.reply(i + 1, text)), data.replies);
    await p.waitForFunction(() => previewTest.calls.length === 5);
    await p.waitForSelector('.floor-inline .plan-path');
    await shot('handoff');
    if (!detail && process.env.PLUM_QA_SMALL) {
      for (const width of [1280, 1024, 830, 680, 390, 320]) {
        await p.setViewportSize({ width, height: 800 });
        await shot('narrow-' + width);
      }
    }
    assert.deepEqual(errors, []);
    const compare = await browser.newPage(context);
    compare.setDefaultTimeout(12000);
    compare.on('pageerror', (e) => errors.push(e.message));
    compare.on('request', (r) => {
      if (/^https?:/i.test(r.url())) errors.push('Unexpected request');
    });
    await compare.clock.setFixedTime(new Date('2026-12-27T09:00:00Z'));
    await openComparison(compare);
    await compare.evaluate(() => document.fonts.ready);
    assert.match(await compare.innerText('[data-metric=total]'), /20,621/);
    await compare.mouse.move(1, 1);
    await shot('comparison', compare);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const language of ['ko', 'en']) {
    await photograph(language, false);
    await photograph(language, true);
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
