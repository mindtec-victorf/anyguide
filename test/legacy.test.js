'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./fixtures/app');
const { loadGuide, blockType } = require('../skills/guide/scripts/lib/source');
const { run, tmpdir, writeGuide } = require('./helpers');

const LEGACY = path.join(__dirname, 'fixtures', 'legacy');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.close());

async function converted() {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: []\n` });
  const r = await run(['import-legacy', LEGACY, '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const g = loadGuide(cfg);
  const block = (type) => g.modules[0].blocks.find((b) => blockType(b) === type)[type];
  return { r, cfg, g, block };
}

test('selectors become accessible names and the text is kept', async () => {
  const { block } = await converted();
  const p = block('procedure');
  assert.equal(p.start, '/customers');
  assert.deepEqual(p.steps.map((s) => [s.action, s.target.name || 'css:' + s.target.css]),
    [['click', 'New customer'], ['fill', 'Name'], ['click', 'Open details'], ['click', 'css:div.nothing']]);
  assert.equal(p.steps[1].text, 'In **Name**, type the full name.');
  assert.equal(p.steps[1].why, 'It appears on invoices.');
  assert.equal(p.steps[1].value, 'Maria');
});

test('screens, openers and static fields carry over', async () => {
  const { block } = await converted();
  assert.equal(block('screen').callouts[0].target, 'Name');
  assert.equal(block('admonition').text, 'Sign in as a manager.');
  assert.equal(block('fields').rows[0].field, 'Name');
  assert.equal(block('faq').items.length, 1);
});

test('the report lists kept selectors and dropped features', async () => {
  const { r, cfg, g } = await converted();
  assert.deepEqual(r.json.converted, ['customers']);
  assert.deepEqual(r.json.kept_css, [{ id: 'create-customer', step: 4, css: 'div.nothing' }]);
  assert.deepEqual(r.json.dropped, [{ id: 'create-customer', reason: 'video' }]);
  assert.ok(fs.existsSync(path.join(cfg, 'legacy-report.json')));
  assert.deepEqual(g.modules.map((m) => m.id), ['customers']);
});

test('the converted guide lints without errors', async () => {
  const { cfg } = await converted();
  const r = await run(['lint', '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout);
});

test('an app that is down stops the conversion with exit 4', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': "system: { name: Acme, base: 'http://127.0.0.1:9' }\nmodules: []\n" });
  const r = await run(['import-legacy', LEGACY, '--json', '--config', cfg]);
  assert.equal(r.code, 4);
});
