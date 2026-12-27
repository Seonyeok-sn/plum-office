'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, entry, root } = require('./tests/browser.cjs');
const fixture = [
  '# 예산 검토',
  '',
  '**준비**할 것',
  '',
  '| 지점 | 예상 비용 | 내용 |',
  '| --- | ---: | :---: |',
  '| **가** | 7,200원 | =1+1 |',
  '| 나 | 21,300원 | A\\|B |',
  '| 다 | 950원 | <script>alert(1)</script> |',
  '',
  '### 실행 계획',
  '- [ ] **견적** 확인',
  '- [x] 담당자 확인',
  '',
  '```html',
  '<b>코드입니다</b>',
  '- [ ] 그대로',
  'x|y',
  '---|---',
  '```',
  '끝 <img src="x" onerror="window.bad=1">',
].join('\r\n');
test('Result blocks render safely and work across updates on desktop and narrow screens', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1100, height: 760 },
    offline: true,
    locale: 'ko-KR',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.setContent('<body class="plum-ui"><section id="right"></section></body>');
  for (const file of ['workspace.css', 'office.css', 'blocks.css'])
    await page.addStyleTag({ path: path.join(root, file) });
  await page.addStyleTag({
    content: 'body.plum-ui{display:block} #right {width:100vw;height:100vh} .paper{max-width:600px}',
  });
  for (const file of ['i18n.js', 'kit.js', 'blocks.js'])
    await page.addScriptTag({ path: path.join(root, file) });
  const headings = await page.evaluate((txt) => {
    const holder = document.getElementById('right');
    const draw = (val) => {
      window.source = val;
      holder.innerHTML =
        '<div class="paper"><article class="reading">' + Blocks.render(val) + '</article></div>';
    };
    const opts = { read: () => window.source, change: draw, copy: (val) => (window.copied = val) };
    Blocks.bind(holder, opts);
    Blocks.bind(holder, opts);
    draw(txt);
    return Array.from(holder.querySelectorAll('.reading h2, .reading h3'), (el) => el.textContent);
  }, fixture);
  assert.deepEqual(headings, ['예산 검토', '실행 계획']);
  assert.deepEqual(
    await page.evaluate(() =>
      [source, '- [x] 점검', '~~~js\n- [x] 코드 안', '일반 문단', 'a | b\n---|---\n1 | 2'].map(Blocks.kind)
    ),
    ['table', 'check', 'code', 'text', 'table']
  );
  assert.equal(await page.locator('.reading h2').innerText(), '예산 검토');
  assert.equal(await page.locator('.reading h3').innerText(), '실행 계획');
  assert.equal(await page.locator('.reading table').count(), 1);
  assert.equal(await page.locator('.reading input').count(), 2);
  assert.equal(await page.locator('.reading img, .reading script,.reading [data-do]').count(), 0);
  const sort = page.getByRole('button', { name: '예상 비용 정렬' });
  await sort.click();
  assert.equal(await page.locator('tbody tr:first-child td:first-child').innerText(), '다');
  await sort.click();
  assert.equal(await page.locator('tbody tr:first-child td:first-child').innerText(), '나');
  await page.locator('[data-block-copy="table"]').click();
  const tsv = await page.evaluate(() => window.copied);
  assert.ok(tsv.startsWith("지점\t예상 비용\t내용\n나\t21,300원\tA|B\n가\t7,200원\t'=1+1"));
  await page.getByText('견적', { exact: true }).click();
  assert.equal(await page.evaluate(() => window.source), fixture.replace('- [ ] **견적', '- [x] **견적'));
  assert.equal(await page.locator('tbody tr:first-child td:first-child').innerText(), '나');
  assert.equal(await page.locator('.blk-check progress').getAttribute('value'), '2');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => window.source), fixture);
  await page.locator('[data-block-copy="code"]').click();
  assert.equal(await page.evaluate(() => window.copied), '<b>코드입니다</b>\n- [ ] 그대로\nx|y\n---|---');
  await page.setViewportSize({ width: 375, height: 640 });
  await page.evaluate(
    () =>
      (document.querySelector('article').innerHTML = Blocks.render(
        '제품명 | 판매 단가 | 할인 금액 | 최종 가격 | 단위당 예상 매출\n---|---|---|---|---\n상품 A |12,000|1200|10,800|200,000'
      ))
  );
  assert.ok(await page.locator('.blk-scroller').evaluate((el) => el.scrollWidth > el.clientWidth));
  assert.ok(await page.locator('.paper').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.deepEqual(errors, []);
});
