'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./fixtures/app');
const { run, tmpdir, writeGuide } = require('./helpers');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.close());

const MODULE = `${fs.readFileSync(path.join(__dirname, 'fixtures', 'guides', 'basic', 'customers.yaml'), 'utf8')}
  - procedure:
      id: refresh-clock
      title: Refresh the clock
      start: /time
      steps:
        - click: Refresh
`;

async function built() {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
  const r = await run(['build', '--json', '--no-site', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout);
  return cfg;
}

test('nothing changed after a build', async () => {
  const cfg = await built();
  const r = await run(['check', '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.json.schema, 'anyguide.check/1');
  assert.deepEqual(r.json.changed, []);
});

test('a new field on a visited screen is reported with exit 6', async () => {
  const cfg = await built();
  app.state.extra = true;
  try {
    const r = await run(['check', '--json', '--config', cfg]);
    assert.equal(r.code, 6, r.stdout);
    assert.deepEqual(r.json.changed.map((c) => [c.procedure, c.reason]), [['create-customer', 'structure']]);
    assert.match(r.json.changed[0].url, /\/customers\/new$/);
  } finally {
    app.state.extra = false;
  }
});

test('an edited procedure is reported as changed source', async () => {
  const cfg = await built();
  fs.writeFileSync(path.join(cfg, 'customers.yaml'), MODULE.replace('Create a customer', 'Add a customer'));
  const r = await run(['check', '--json', '--config', cfg]);
  assert.equal(r.code, 6);
  assert.deepEqual(r.json.changed.map((c) => [c.procedure, c.reason]), [['create-customer', 'source']]);
});

test('a procedure never captured is reported', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
  const r = await run(['check', '--json', '--config', cfg]);
  assert.equal(r.code, 6);
  assert.ok(r.json.changed.every((c) => c.reason === 'not-captured'));
});
