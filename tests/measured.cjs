'use strict';
// Replays the measured token counts with synthetic bookshop text. Never runs a provider.
const assert = require('node:assert/strict');
const { entry } = require('./browser.cjs');
const { mockBridge, brief, connectFixture } = require('./bookshop.cjs');
const { models } = require('../pipeline.js');
const event = require('../docs/measurements.json').pairs.find((r) => r.name === 'event');
async function openComparison(p, inspect = async () => {}) {
  const click = (key) =>
    p
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click();
  await p.addInitScript(mockBridge, [models.luna, models.sol, models.terra, models.sonnet]);
  await p.goto(entry);
  await connectFixture(p);
  const data = await p.evaluate(brief);
  data.plan.steps.forEach((step, i) => {
    const actual = event.b.calls[i];
    step.model = Object.keys(models).find((k) => models[k] === actual.model);
    step.effort = actual.effort;
  });
  const submit = async (i) => {
    await p.waitForFunction((i) => window.previewTest.calls.length > i, i);
    const meta = i < 5 ? event.a.calls[i] : event.b.calls[i - 5];
    const text =
      i === 0
        ? JSON.stringify(data.plan)
        : data.replies[(i - 1) % 4] || '<!doctype html><html><body>Bookshop</body></html>';
    const model = await p.evaluate(
      ([n, text, u]) => {
        previewTest.reply(n, text, u);
        return previewTest.calls[n].model;
      },
      [i, text, meta.usage]
    );
    assert.equal(model, meta.model);
  };
  await p.fill('#ask', data.request);
  await p.press('#ask', 'Enter');
  await submit(0);
  await p.waitForFunction(() => historyRow()?.awaiting);
  await inspect('awaiting');
  await click('ceoApprove');
  for (let i = 1; i <= 4; i++) await submit(i);
  await p.waitForFunction(() => !ui.busy && historyRow()?.mode === 'ceo' && !!historyRow()?.doc);
  await inspect('first');
  await click('more');
  await click('flowCapture');
  await p.fill('#wfName', data.plan.title);
  await click('wfSave');
  await p.locator('.wf-use').first().click();
  assert.equal(await p.inputValue('#ask'), '');
  await p.fill('#ask', data.request);
  await click('run');
  for (let i = 5; i <= 8; i++) await submit(i);
  await p.waitForFunction(() => !ui.busy && historyRow()?.mode === 'workflow' && !!historyRow()?.doc);
  await click('usage');
  await p.click('#meter [data-src=compare]');
  await p.waitForSelector('#meter [data-metric=total]');
}
module.exports = { openComparison };
