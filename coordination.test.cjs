'use strict';

// Fully offline Edge profile. Start and completion messages never leave this page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root, reloadSavedProfile } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');

function mockWebView(allowed) {
  if (window !== window.top) return;
  const events = new EventTarget();
  const send = (data) => events.dispatchEvent(new MessageEvent('message', { data }));
  const calls = [],
    active = new Set(),
    other = [];
  window.mockHost = {
    calls,
    active,
    other,
    finish(id, text) {
      if (!active.delete(id)) throw new Error('Unexpected completion');
      send({ type: 'done', id, text });
    },
  };
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', 'auto');
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(msg) {
      if (JSON.stringify(msg) === '{"op":"locale","lang":"ko"}') return;
      if (msg.op === 'ping') {
        queueMicrotask(() =>
          send({
            type: 'ready',
            available: true,
            models: allowed,
            parallel: 3,
            efforts: ['low', 'medium', 'high'],
          })
        );
      } else if (msg.op === 'start') {
        calls.push(structuredClone(msg));
        active.add(msg.id);
        queueMicrotask(() => send({ type: 'started', id: msg.id }));
      } else other.push(msg.op);
    },
  };
}

test('Two team reviews and one quick question run at once, then a separate web result is saved and restored', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 920 },
  });
  const faults = [];
  await ctx.route(/^https?:/i, (r) => {
    faults.push('Unexpected network request');
    return r.abort();
  });
  await ctx.addInitScript(mockWebView, Object.values(models));
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => faults.push(e.message));
  const click = (key) => p.locator('[data-do="' + key + '"]').click();
  const calls = () => p.evaluate(() => window.mockHost.calls);
  const activeCount = () => p.evaluate(() => window.mockHost.active.size);
  const finish = ({ id }, text) => p.evaluate(([id, text]) => window.mockHost.finish(id, text), [id, text]);
  const selected = () => p.locator('#side .taskrow[aria-current="page"]').getAttribute('data-do');
  const restart = async () => {
    assert.deepEqual(await p.evaluate(() => window.mockHost.other), []);
    await reloadSavedProfile(p);
    await p.locator('#status').getByText('Codex 감지').waitFor();
    assert.deepEqual(await calls(), [], 'A restored document should never trigger another run');
  };
  const website = '궤도 전시 웹사이트를 만들어 줘';
  const question = '1마일은 몇 km야?';
  const answer = '1마일은 정확히 1.609344km예요.';
  const designNote = '레이아웃 791. 흰 바탕과 남색 원형 포스터.';
  const copyNote = '카피 262. 전시장의 궤도를 따라가세요.';
  const draft = '단위 환산 예시도 알려줘.';
  const html =
    '<!doctype html><html lang="ko"><head><title>궤도 시안</title></head>' +
    '<body><main><h1>궤도 791</h1><p>전시장의 궤도를 따라가세요.</p>' +
    '<a href="#details" onclick="return false">자세히</a></main>' +
    '<script>document.querySelector("h1").textContent="동작 중";</script></body></html>';
  const verifyPreview = async () => {
    const frame = p.locator('#right iframe');
    assert.equal(await frame.getAttribute('sandbox'), '');
    assert.equal(await frame.getAttribute('referrerpolicy'), 'no-referrer');
    const doc = p.frameLocator('#right iframe');
    assert.equal(await doc.locator('h1').innerText(), '궤도 791');
    assert.equal(await doc.locator('script, [onclick], [href]').count(), 0);
    assert.equal(await p.locator('main h1').filter({ hasText: '궤도 791' }).count(), 0);
    await click('view:edit');
    assert.equal(await p.locator('#doc').inputValue(), html, 'The original must remain editable');
    await click('view:read');
  };

  await p.goto(entry);
  await p.locator('#status').getByText('Codex 감지').waitFor();
  await click('new');
  assert.equal(await p.locator('#feed .bay-idle').count(), 12);
  await p.locator('#feed [data-bay=design]').click();
  await p.locator('#feed [data-library=design]').click();
  assert.ok(await p.locator('#dialog .teamInfo').isVisible());
  await click('close');
  await p.fill('#ask', website);
  await click('review');
  assert.equal(await p.locator('#feed .graph.join .node').count(), 3);
  assert.deepEqual(await calls(), []);
  await click('run');
  const [design, marketing] = await calls();
  assert.deepEqual(
    (await calls()).map((c) => c.team),
    ['디자인팀', '마케팅팀']
  );
  for (const c of [design, marketing]) {
    assert.ok(c.prompt.includes(website) && c.prompt.includes(c.team));
    assert.doesNotMatch(c.prompt, /팀 검토\]/);
  }
  assert.equal(await activeCount(), 2);
  assert.equal(await p.locator('#feed .bay.bay-running').count(), 2);
  assert.equal(await p.locator('#feed .bay-waiting[data-bay=product]').count(), 1);
  const webRoom = await selected();

  await click('new');
  assert.equal(await p.locator('.floor-home .bay.bay-running').count(), 2);
  await p.fill('#ask', question);
  await click('instant');
  const chatRoom = await selected();
  assert.notEqual(webRoom, chatRoom);
  assert.equal(await activeCount(), 3);
  await p.locator('#bar [data-do=building]').click();
  assert.equal(await p.locator('#building .bay.bay-running').count(), 3);
  assert.equal(await p.locator('#building .floor-job').count(), 2);
  assert.equal((await calls()).length, 3);
  const quick = (await calls())[2];
  assert.equal(quick.model, models.luna);
  assert.equal(quick.effort, 'low');
  assert.ok(quick.prompt.includes(question) && !quick.prompt.includes(website));
  await finish(marketing, copyNote);
  assert.equal(await p.locator('#building [data-bay=marketing].bay-done').count(), 1);
  assert.equal(await p.locator('#building [data-bay=product].bay-waiting').count(), 1);
  await p.keyboard.press('Escape');
  assert.equal((await calls()).length, 3, 'A single completed review is insufficient for implementation');
  await finish(quick, answer);
  assert.equal(await p.locator('#feed article.reading').innerText(), answer);
  assert.equal(await activeCount(), 1);
  assert.equal((await calls()).length, 3);
  await p.fill('#ask', draft);

  await finish(design, designNote);
  await p.waitForFunction(() => window.mockHost.calls.length >= 4);
  const product = (await calls())[3];
  await p.locator('#bar [data-do=building]').click();
  assert.equal(await p.locator('#building .bay-running[data-bay=product]').count(), 1);
  await p.locator('#building [data-bay=marketing]').click();
  assert.equal(await selected(), webRoom);
  assert.ok((await p.locator('#feed .stepbody').innerText()).includes(copyNote));
  await click(chatRoom);
  assert.equal(await p.inputValue('#ask'), draft);
  assert.equal(product.team, '제품개발팀');
  assert.ok(product.prompt.includes(website));
  assert.ok(
    product.prompt.includes(designNote) &&
      product.prompt.indexOf(copyNote) > product.prompt.indexOf(designNote)
  );
  assert.ok(!product.prompt.includes(question) && !product.prompt.includes(answer));
  assert.match(product.prompt, /<!doctype html>/i);
  assert.equal(await selected(), chatRoom);
  await finish(product, html);
  assert.equal(await activeCount(), 0);
  assert.equal((await calls()).length, 4);
  assert.equal(await selected(), chatRoom);
  assert.equal(await p.locator('#feed article.reading').innerText(), answer);
  assert.equal(await p.inputValue('#ask'), draft);

  await restart();
  assert.equal(await selected(), chatRoom);
  assert.equal(await p.inputValue('#ask'), draft);
  await click(webRoom);
  await verifyPreview();
  await restart();
  assert.equal(await selected(), webRoom);
  await verifyPreview();
  assert.equal(await p.locator('#feed .graph.join .node.done').count(), 3);
  await click(chatRoom);
  assert.equal(await p.locator('#feed article.reading').innerText(), answer);
  assert.equal(await p.inputValue('#ask'), draft);
  assert.deepEqual(await calls(), []);
  assert.deepEqual(faults, []);
});
