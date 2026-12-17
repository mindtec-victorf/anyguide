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

const CUSTOMERS = `title: Customers
blocks:
  - procedure:
      id: create-customer
      title: Create a customer
      start: /customers
      steps:
        - click: New customer
        - fill: { Name: Maria Souza, Email: maria@acme.com }
        - select: { Status: Active }
        - click: Save
      result: The customer appears in the list.
  - procedure:
      id: add-notes
      title: Add notes
      start: /customers/new
      steps:
        - fill: { Name: Maria Souza }
        - click: Open details
        - fill: { Notes: Prefers e-mail }
        - click: Save
`;

function guide(extra = '', customers = CUSTOMERS) {
  const dir = tmpdir();
  const reset = `node -e "fetch('${app.url}/__reset',{method:'POST'})"`;
  const cfg = writeGuide(dir, {
    'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nreset: ${JSON.stringify(reset)}\nmodules: [customers]\n${extra}`,
    'customers.yaml': customers,
  });
  return { dir, cfg, steps: (id) => JSON.parse(fs.readFileSync(path.join(cfg, '.anyguide', 'steps', `${id}.json`), 'utf8')) };
}

test('a procedure is shot once per screen state', async () => {
  const g = guide();
  const r = await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const doc = g.steps('create-customer');
  assert.equal(doc.schema, 'anyguide.steps/1');
  assert.equal(doc.shots.length, 2);
  assert.deepEqual(doc.steps.map((s) => s.shot), [0, 1, 1, 1, 1]);
  assert.equal(doc.steps[1].text, 'In **Name**, type **Maria Souza**.');
});

test('shots are WebP with marks inside the shot', async () => {
  const g = guide();
  await run(['build', '--json', '--no-site', '--config', g.cfg]);
  const doc = g.steps('create-customer');
  const buf = fs.readFileSync(path.join(g.cfg, '.anyguide', 'shots', doc.shots[1].file));
  assert.equal(buf.subarray(0, 4).toString(), 'RIFF');
  assert.equal(buf.subarray(8, 12).toString(), 'WEBP');
  const s = doc.shots[1];
  assert.deepEqual(s.marks.map((m) => m.kind), ['badge', 'badge', 'badge', 'cursor']);
  for (const m of s.marks) assert.ok(m.box[0] >= 0 && m.box[1] >= 0 && m.box[1] + m.box[3] <= s.size[1], JSON.stringify(m));
});

test('an open dialog starts a new shot and its own Save is the one clicked', async () => {
  const g = guide();
  const r = await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(r.code, 0, r.stdout);
  const doc = g.steps('add-notes');
  assert.equal(doc.shots.length, 2);
  assert.deepEqual(doc.steps.map((s) => s.shot), [0, 0, 1, 1]);
});

test('reset runs before each captured procedure', async () => {
  const before = app.state.resets;
  const g = guide();
  await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(app.state.resets - before, 2);
});

test('a failing step keeps earlier shots and the other procedures', async () => {
  const g = guide();
  await run(['build', '--json', '--no-site', '--config', g.cfg]);
  const shot = path.join(g.cfg, '.anyguide', 'shots', g.steps('create-customer').shots[0].file);
  const bytes = fs.readFileSync(shot);
  fs.writeFileSync(path.join(g.cfg, 'customers.yaml'), CUSTOMERS.replace('- click: Save\n      result', '- click: Sav\n      result'));
  const r = await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(r.code, 1);
  assert.equal(r.json.failed[0].id, 'create-customer');
  assert.equal(r.json.failed[0].reason, 'target_missing');
  assert.equal(r.json.failed[0].step, 5);
  assert.equal(r.json.failed[0].candidates[0].name, 'Save');
  assert.ok(fs.readFileSync(shot).equals(bytes));
  assert.ok(r.json.captured.concat(r.json.skipped).includes('add-notes'));
});

test('a rebuild with nothing changed skips capture', async () => {
  const g = guide();
  await run(['build', '--json', '--no-site', '--config', g.cfg]);
  const before = app.state.resets;
  const r = await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.skipped.sort(), ['add-notes', 'create-customer']);
  assert.equal(app.state.resets, before);
});

test('--only captures just those procedures', async () => {
  const g = guide();
  await run(['build', '--json', '--no-site', '--config', g.cfg]);
  const f = path.join(g.cfg, '.anyguide', 'steps', 'add-notes.json');
  const mtime = fs.statSync(f).mtimeMs;
  const r = await run(['build', '--json', '--no-site', '--fresh', '--only', 'create-customer', '--config', g.cfg]);
  assert.deepEqual(r.json.captured, ['create-customer']);
  assert.equal(fs.statSync(f).mtimeMs, mtime);
});

test('a public base stops before any browser opens', async () => {
  const dir = tmpdir();
  const cfg = writeGuide(dir, { 'guide.yaml': "system: { name: Acme, base: 'https://acme.com' }\nmodules: [customers]\n", 'customers.yaml': CUSTOMERS });
  const r = await run(['build', '--json', '--no-site', '--config', cfg]);
  assert.equal(r.code, 2);
  assert.equal(r.json.reason, 'host_not_allowed');
});

test('lint errors stop the build before capture', async () => {
  const g = guide('', CUSTOMERS.replace('- click: New customer', '- jump: New customer'));
  const r = await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(r.code, 1);
  assert.equal(r.json.reason, 'lint');
});

test('a page that renders only once its WebSocket opens is captured', async () => {
  const g = guide('', `title: Customers
blocks:
  - procedure:
      id: hydrated
      title: Continue after loading
      start: /hydrated
      steps:
        - click: Continue
`);
  const r = await run(['build', '--json', '--no-site', '--config', g.cfg]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.deepEqual(r.json.captured, ['hydrated']);
});
