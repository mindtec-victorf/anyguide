'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./fixtures/app');
const { loadGuide } = require('../skills/guide/scripts/lib/source');
const { record } = require('../skills/guide/scripts/lib/record');
const { run, tmpdir, writeGuide } = require('./helpers');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.close());

const guideDir = () => writeGuide(tmpdir(), { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': 'title: Customers\nblocks: []\n' });

test('a recorded session becomes intent steps in the module', async () => {
  const cfg = guideDir();
  const steps = await record('create-customer', '/customers', loadGuide(cfg), {
    headless: true,
    drive: async (page) => {
      await page.getByText('New customer').click();
      await page.waitForURL(/new$/);
      await page.getByLabel('Name').fill('Maria Souza');
      await page.getByLabel('Email').fill('maria@acme.com');
      await page.getByLabel('Status').selectOption('Inactive');
      await page.getByRole('button', { name: 'Save' }).click();
      await page.waitForURL(/customers$/);
    },
  });
  assert.deepEqual(steps.map((s) => Object.keys(s)[0]), ['click', 'fill', 'select', 'click']);
  const yaml = fs.readFileSync(path.join(cfg, 'customers.yaml'), 'utf8');
  assert.match(yaml, /- click: New customer/);
  assert.match(yaml, /fill: \{ ?Name: Maria Souza, Email: maria@acme\.com ?\}/);
  assert.match(yaml, /select: \{ ?Status: Inactive ?\}/);
  const proc = loadGuide(cfg).modules[0].blocks[0].procedure;
  assert.equal(proc.id, 'create-customer');
  assert.equal(proc.title, 'Create customer');
  assert.equal(proc.start, '/customers');
});

test('a password is never written to the guide', async () => {
  const cfg = guideDir();
  await record('sign-in', '/customers/new', loadGuide(cfg), {
    headless: true,
    drive: async (page) => {
      await page.evaluate(() => {
        const l = document.createElement('label');
        l.innerHTML = 'Password <input type="password" name="pw">';
        document.querySelector('form').prepend(l);
      });
      await page.getByLabel('Password').fill('hunter2-secret');
    },
  });
  const yaml = fs.readFileSync(path.join(cfg, 'customers.yaml'), 'utf8');
  assert.doesNotMatch(yaml, /hunter2/);
  assert.match(yaml, /Password: env:ANYGUIDE_SECRET/);
});

test('an env: value is read from the environment when the step runs', () => {
  const { valueOf } = require('../skills/guide/scripts/lib/capture');
  process.env.ANYGUIDE_SECRET = 's3';
  assert.equal(valueOf('env:ANYGUIDE_SECRET'), 's3');
  assert.equal(valueOf('plain'), 'plain');
});

test('import adds a procedure from an anyguide.steps/1 file', async () => {
  const cfg = guideDir();
  const file = path.join(tmpdir(), 'run.json');
  fs.writeFileSync(file, JSON.stringify({ schema: 'anyguide.steps/1', id: 'add-notes', title: 'Add notes', start: '/customers/new',
    steps: [{ action: 'fill', target: { name: 'Name' }, value: 'Ana' }, { action: 'click', target: { role: 'button', name: 'Open details' } }] }));
  const r = await run(['import', file, '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout);
  const proc = loadGuide(cfg).modules[0].blocks[0].procedure;
  assert.equal(proc.title, 'Add notes');
  assert.deepEqual(proc.steps.map((s) => [s.action, s.target.name]), [['fill', 'Name'], ['click', 'Open details']]);
});

test('import refuses another schema', async () => {
  const cfg = guideDir();
  const file = path.join(tmpdir(), 'x.json');
  fs.writeFileSync(file, JSON.stringify({ schema: 'other/1' }));
  const r = await run(['import', file, '--json', '--config', cfg]);
  assert.equal(r.code, 2);
  assert.equal(r.json.reason, 'bad_steps');
});

test('import into a new module adds it to the guide', async () => {
  const cfg = guideDir();
  const file = path.join(tmpdir(), 'run.json');
  fs.writeFileSync(file, JSON.stringify({ schema: 'anyguide.steps/1', id: 'see-clock', start: '/time', steps: [{ action: 'click', target: { name: 'Refresh' } }] }));
  const r = await run(['import', file, '--module', 'clock', '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout);
  const g = loadGuide(cfg);
  assert.deepEqual(g.modules.map((m) => m.id), ['customers', 'clock']);
  assert.equal(g.modules[1].blocks[0].procedure.title, 'See clock');
});
