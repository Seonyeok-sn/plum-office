'use strict';
// Run with node --test Plum-Office/interaction.test.cjs. No native host or model calls.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry, root } = require('./tests/browser.cjs');
const { models } = require('./pipeline.js');
const task = '고객 피드백을 분석하고 새 기능을 소개하는 뉴스레터를 써 줘.';

function installBridge(allowed) {
  const events = new EventTarget();
  const host = (window.mockHost = {
    requests: [],
    emit(data) {
      events.dispatchEvent(new MessageEvent('message', { data }));
    },
  });
  window.chrome ??= {};
  // Exercise the opt-in rules mode independently of the CEO model tests.
  localStorage.setItem('plum.office.defaultMode', 'auto');
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(msg) {
      host.requests.push(structuredClone(msg));
      if (msg.op === 'ping')
        queueMicrotask(() =>
          host.emit({
            type: 'ready',
            available: true,
            models: allowed,
            efforts: ['low', 'medium', 'high'],
            parallel: 3,
          })
        );
    },
  };
}

test('Plum Office local browser workflow', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const context = await browser.newContext({
    offline: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    viewport: { width: 1440, height: 920 },
  });
  const faults = [];
  await context.route(/^https?:/i, (route) => {
    faults.push('Unexpected network access');
    return route.abort();
  });
  await context.addInitScript(installBridge, Object.values(models));
  const p = await context.newPage();
  p.setDefaultTimeout(4500);
  p.on('pageerror', (e) => faults.push(e.message));
  p.on('dialog', (d) => d.accept());
  const elem = (selector) => p.locator(selector);
  const act = (key) => elem('[data-do="' + key + '"]');
  const click = (key) => (key.startsWith('pick:') ? elem('.node[data-do="' + key + '"]') : act(key)).click();
  const requests = (op = 'start') =>
    p.evaluate((op) => window.mockHost.requests.filter((m) => m.op === op), op);
  const waitCount = async (count) => {
    await p.waitForFunction(
      (n) => window.mockHost.requests.filter((m) => m.op === 'start').length >= n,
      count
    );
    const calls = await requests();
    assert.equal(calls.length, count);
    return calls;
  };
  const emit = (data) => p.evaluate((d) => window.mockHost.emit(d), data);
  const finish = ({ id }, text) => emit({ id, type: 'done', text });
  const read = () => elem('#right article.reading').innerText();
  const fresh = async (ask, mode = 'auto') => {
    await click('new');
    await elem('#ask').fill(ask);
    if (mode !== 'auto') await elem('#mode').selectOption(mode);
    await click('review');
    await act('run').waitFor();
  };
  const restart = async () => {
    await p.reload();
    await elem('#status').getByText('Codex 감지').waitFor();
    assert.deepEqual(await requests(), [], 'Opening a task must not start it again.');
  };

  await p.goto(entry);
  await elem('#status').getByText('Codex 감지').waitFor();
  assert.equal(await elem('#side .taskrow').count(), 0);
  assert.equal(await elem('#side .teamrow').count(), 11);
  assert.equal(await elem('#right').isVisible(), false);
  assert.equal(await elem('#ask').inputValue(), '');
  assert.doesNotMatch(await elem('body').innerText(), /예시 업무|결과 예시|이 요청으로 시작/);
  await fresh(task);
  assert.equal(await elem('.planrow').count(), 2);
  assert.equal(await elem('#model0').inputValue(), 'astra');
  assert.equal(await elem('#model1').inputValue(), 'sol');
  assert.deepEqual(await requests(), [], 'Previewing a plan must not submit it.');

  await click('run');
  const [first] = await waitCount(1);
  assert.equal(first.model, models.astra);
  assert.ok(first.prompt.includes(task));
  assert.match(first.prompt, /고객 의견 분석/);
  await emit({ id: first.id, type: 'progress', message: '자료 검토 중' });
  const handoff = '검증용 조사 결과 1702. 알림을 끄는 위치가 어렵다는 의견이 있었습니다.';
  await finish(first, handoff);
  const [, second] = await waitCount(2);
  assert.notEqual(second.id, first.id);
  assert.equal(second.model, models.sol);
  assert.ok(second.prompt.includes(task));
  assert.ok(second.prompt.includes(handoff));
  const result = '검증용 최종 원고 2159';
  await finish(second, result);
  assert.equal(await read(), result);
  await click('pick:0');
  assert.equal(await elem('.stepbody').innerText(), handoff);
  await click('pick:1');
  assert.equal(await elem('.stepbody').innerText(), result);
  assert.equal((await requests()).length, 2);
  await restart();
  assert.equal(await read(), result);

  const edited = '수정한 원고 7331 <i id="injection">직접 입력</i>';
  await click('edit');
  await elem('#doc').fill(edited);
  await click('edit');
  assert.equal(await read(), edited);
  assert.equal(await elem('#injection').count(), 0);
  await restart();
  assert.equal(await read(), edited);
  assert.ok(await elem('#include').isChecked());
  await elem('#ask').fill('이 글의 오타만 고쳐 줘.');
  await click('review');
  await click('run');
  const [followup] = await waitCount(1);
  assert.equal(followup.model, models.luna);
  assert.ok(followup.prompt.includes(edited));
  assert.ok(!followup.prompt.includes(result) && !followup.prompt.includes(handoff));
  await finish(followup, '후속 작업 538');
  assert.equal(await read(), '후속 작업 538');
  await elem('#version').selectOption('0');
  assert.equal(await read(), edited);
  await elem('#version').selectOption('1');
  assert.equal(await read(), '후속 작업 538');
  await restart();
  assert.equal(await read(), '후속 작업 538');

  await fresh('독서 모임 모집 문구를 써 줘.', 'compare');
  await click('run');
  const [a, b] = await waitCount(2);
  assert.notEqual(a.model, b.model);
  assert.notEqual(a.id, b.id);
  assert.equal(a.prompt, b.prompt);
  await finish(b, '두 번째로 요청한 답변');
  await finish(a, '첫 번째로 요청한 답변');
  await elem('#right .comparing').waitFor();
  assert.equal(await elem('#right .comparing .model').count(), 0);
  await click('reveal');
  assert.equal(await elem('#right .comparing .model').count(), 2);
  // The UI may shuffle blind candidates. Select the displayed second answer.
  const chosen = await elem('#right .comparing section .reading').nth(1).innerText();
  await click('choose:1');
  assert.equal(await read(), chosen);
  await restart();
  assert.equal(await read(), chosen);

  await fresh(task);
  await click('run');
  const [running] = await waitCount(1);
  await click('cancel');
  await act('cancel').waitFor({ state: 'hidden' });
  assert.deepEqual(await requests('cancel'), [{ op: 'cancel', id: running.id }]);
  await finish(running, '중단한 뒤 도착한 원고');
  assert.match(await elem('#right').innerText(), /중단/);
  assert.equal((await requests()).length, 1);
  assert.ok(await elem('#ask').isEnabled());
  await restart();
  assert.match(await elem('#right').innerText(), /중단/);
  assert.doesNotMatch(await elem('#right').innerText(), /중단한 뒤 도착한 원고/);
  assert.deepEqual(faults, []);
});
