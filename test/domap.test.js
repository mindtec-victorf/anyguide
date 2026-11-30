'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { startApp } = require('./fixtures/app');
const { playwright } = require('../skills/guide/scripts/lib/runtime');
const { mapPage, structuralHash } = require('../skills/guide/scripts/lib/domap');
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

const find = (map, role, name) => map.elements.find((e) => e.role === role && e.name === name);

test('maps labelled fields with role, name and required', async () => {
  await page.goto(app.url + '/customers/new');
  const map = await mapPage(page);
  assert.equal(map.title, 'New customer');
  assert.equal(find(map, 'textbox', 'Name').required, true);
  assert.equal(find(map, 'textbox', 'Email').type, 'email');
  assert.deepEqual(find(map, 'combobox', 'Status').options, ['Active', 'Inactive']);
  assert.equal(find(map, 'textbox', 'CPF').mask, '000.000.000-00');
});

test('hidden elements are mapped as not visible', async () => {
  await page.goto(app.url + '/customers/new');
  const saves = (await mapPage(page)).elements.filter((e) => e.name === 'Save');
  assert.deepEqual(saves.map((e) => e.visible).sort(), [false, true]);
});

test('every element has a unique css path and a box', async () => {
  await page.goto(app.url + '/customers/new');
  for (const e of (await mapPage(page)).elements) {
    assert.equal(await page.locator(e.css).count(), 1, e.css);
    assert.equal(e.box.length, 4);
  }
});

test('volatile content keeps the structural hash', async () => {
  await page.goto(app.url + '/time');
  const a = structuralHash(await mapPage(page));
  await new Promise((r) => setTimeout(r, 20));
  await page.goto(app.url + '/time');
  assert.equal(structuralHash(await mapPage(page)), a);
});

test('a new field changes the structural hash', async () => {
  await page.goto(app.url + '/customers/new');
  const a = structuralHash(await mapPage(page));
  await page.goto(app.url + '/customers/new?extra=1');
  assert.notEqual(structuralHash(await mapPage(page)), a);
});

test('ignored selectors stay out of the hash', async () => {
  await page.goto(app.url + '/customers/new');
  const a = structuralHash(await mapPage(page, { ignore: ['[name=phone]'] }));
  await page.goto(app.url + '/customers/new?extra=1');
  assert.equal(structuralHash(await mapPage(page, { ignore: ['[name=phone]'] })), a);
});

test('map command lists elements, then serves the cache', async () => {
  const dir = tmpdir();
  const cfg = writeGuide(dir, { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: []\n` });
  const first = await run(['map', '/customers/new', '--json', '--config', cfg]);
  assert.equal(first.code, 0, first.stdout + first.stderr);
  assert.equal(first.json.schema, 'anyguide.map/1');
  assert.equal(first.json.cached, false);
  assert.ok(first.json.elements.some((e) => e.role === 'textbox' && e.name === 'Name'));
  const second = await run(['map', '/customers/new', '--json', '--config', cfg]);
  assert.equal(second.json.cached, true);
  assert.deepEqual(second.json.elements, first.json.elements);
});

test('map works before the listed modules are written', async () => {
  const cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: [customers]\n` });
  const r = await run(['map', '/customers/new', '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.ok(r.json.elements.length > 0);
});

test('map command refuses a public host before opening a browser', async () => {
  const dir = tmpdir();
  const cfg = writeGuide(dir, { 'guide.yaml': "system: { name: Acme, base: 'https://acme.com' }\nmodules: []\n" });
  const r = await run(['map', '/', '--json', '--config', cfg]);
  assert.equal(r.code, 2);
  assert.equal(r.json.reason, 'host_not_allowed');
});
