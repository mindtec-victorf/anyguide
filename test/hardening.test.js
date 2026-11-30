'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { startApp } = require('./fixtures/app');
const { playwright } = require('../skills/guide/scripts/lib/runtime');
const { mapPage, structuralHash } = require('../skills/guide/scripts/lib/domap');
const { blur } = require('../skills/guide/scripts/lib/censor');
const { loadGuide } = require('../skills/guide/scripts/lib/source');
const { loadVoice } = require('../skills/guide/scripts/lib/voice');
const { lint } = require('../skills/guide/scripts/lib/lint');
const { run, tmpdir, writeGuide } = require('./helpers');

let app;
let browser;
let page;
test.before(async () => {
  app = await startApp();
  browser = await playwright().chromium.launch();
  page = await browser.newPage();
});
test.after(async () => { await browser.close(); await app.close(); });

test('personal data inside a shadow root is blurred', async () => {
  await page.goto(app.url + '/shadow');
  await blur(page, { mask: [], typed: [] });
  const filter = await page.evaluate(() => getComputedStyle(document.querySelector('x-card').shadowRoot.querySelector('.who')).filter);
  assert.equal(filter, 'blur(6px)');
});

test('a select showing personal data is blurred', async () => {
  await page.goto(app.url + '/customers');
  await page.evaluate(() => {
    const s = document.createElement('select');
    s.id = 'owner';
    s.innerHTML = '<option>ana@acme.com</option>';
    document.querySelector('main').append(s);
  });
  await blur(page, { mask: [], typed: [] });
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('owner')).filter), 'blur(6px)');
});

test('controls inside a shadow root are mapped with a working locator', async () => {
  await page.goto(app.url + '/shadow');
  const save = (await mapPage(page)).elements.find((e) => e.name === 'Salvar');
  assert.ok(save, 'Salvar mapped');
  assert.equal(await page.locator(save.css).count(), 1);
  assert.ok((await mapPage(page)).elements.some((e) => e.role === 'textbox' && e.name === 'Nota'));
});

test('aria-hidden marks stay out of accessible names', async () => {
  await page.goto(app.url + '/customers/new');
  assert.ok((await mapPage(page)).elements.some((e) => e.role === 'textbox' && e.name === 'Name'));
});

test('a new table row with an Edit link keeps the structural hash', async () => {
  await page.goto(app.url + '/customers');
  const a = structuralHash(await mapPage(page));
  app.state.customers.push({ name: 'Bia', email: 'bia@acme.com', cpf: '' });
  await page.goto(app.url + '/customers');
  const b = structuralHash(await mapPage(page));
  app.state.customers.pop();
  assert.equal(b, a);
});

const MODULE = fs.readFileSync(path.join(__dirname, 'fixtures', 'guides', 'basic', 'customers.yaml'), 'utf8');

test('changing mask or voice forces new shots', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: A, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
  await run(['build', '--json', '--no-site', '--config', cfg]);
  fs.appendFileSync(path.join(cfg, 'guide.yaml'), "mask: ['h1']\n");
  const r = await run(['build', '--json', '--no-site', '--config', cfg]);
  assert.deepEqual(r.json.captured, ['create-customer']);
  const c = await run(['check', '--json', '--config', cfg]);
  assert.equal(c.code, 0, c.stdout);
});

test('a redirect to another origin is never requested', async () => {
  let hits = 0;
  const other = http.createServer((req, res) => { hits++; res.end('other'); });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const to = `http://127.0.0.1:${other.address().port}/`;
  try {
    const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: A, base: '${app.url}' }\nmodules: []\n` });
    const r = await run(['map', `/bounce?to=${encodeURIComponent(to)}`, '--json', '--config', cfg]);
    assert.notEqual(r.code, 0);
    assert.equal(r.json.reason, 'host_not_allowed');
    assert.equal(hits, 0);
  } finally {
    await new Promise((r) => other.close(r));
  }
});

test('lint rejects ids that are not plain slugs', () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': "system: { name: A, base: 'http://127.0.0.1:1' }\nmodules: [m]\n",
    'm.yaml': 'title: M\nblocks:\n  - procedure: { id: "../x", title: Do it, start: /, steps: [{ click: A }] }\n  - concept: { id: "a\\"b", title: T, definition: D. }\n' });
  const bad = lint(loadGuide(cfg), loadVoice()).filter((i) => i.rule === 'bad-id').map((i) => i.id);
  assert.deepEqual(bad, ['../x', 'a"b']);
});

test('a module id that is a path is refused', () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': "system: { name: A, base: 'http://127.0.0.1:1' }\nmodules: ['../x']\n" });
  assert.throws(() => loadGuide(cfg), (e) => e.reason === 'bad_guide');
});

test('import refuses a steps file whose id is a path', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': "system: { name: A, base: 'http://127.0.0.1:1' }\nmodules: []\n" });
  const f = path.join(tmpdir(), 's.json');
  fs.writeFileSync(f, JSON.stringify({ schema: 'anyguide.steps/1', id: '../../x', start: '/', steps: [] }));
  const r = await run(['import', f, '--json', '--config', cfg]);
  assert.equal(r.code, 2);
  assert.equal(r.json.reason, 'bad_steps');
});

test('build never deletes a site folder it did not create', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: A, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
  fs.mkdirSync(path.join(cfg, 'site'));
  fs.writeFileSync(path.join(cfg, 'site', 'hugo.toml'), 'keep');
  const r = await run(['build', '--json', '--config', cfg]);
  assert.equal(r.code, 2);
  assert.equal(r.json.reason, 'site_not_ours');
  assert.equal(fs.readFileSync(path.join(cfg, 'site', 'hugo.toml'), 'utf8'), 'keep');
});

test('a second build replaces its own site', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: A, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
  assert.equal((await run(['build', '--json', '--config', cfg])).code, 0);
  assert.equal((await run(['build', '--json', '--config', cfg])).code, 0);
});

test('init keeps an existing .gitignore and adds the cache line', async () => {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n');
  const r = await run(['init', '--json', '--config', '.'], { cwd: dir });
  assert.equal(r.code, 0, r.stdout);
  assert.equal(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), 'node_modules/\n.anyguide/\n');
});
