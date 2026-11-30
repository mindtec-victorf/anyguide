'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startApp } = require('../test/fixtures/app');
const { run, tmpdir, writeGuide } = require('../test/helpers');
const { renderSite } = require('../skills/guide/scripts/lib/render');
const { loadGuide } = require('../skills/guide/scripts/lib/source');
const { loadVoice } = require('../skills/guide/scripts/lib/voice');

const FACTOR = Number(process.env.ANYGUIDE_PERF_FACTOR || 1);
const budget = (ms) => ms * FACTOR;
const MODULE = fs.readFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'guides', 'basic', 'customers.yaml'), 'utf8');

let app;
let cfg;
test.before(async () => {
  app = await startApp();
  cfg = writeGuide(tmpdir(), { 'guide.yaml': `system: { name: Acme, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
});
test.after(() => app.close());

/** Runs a CLI command several times and returns the fastest wall time in milliseconds. */
async function best(args, runs) {
  let ms = Infinity;
  for (let i = 0; i < runs; i++) {
    const t0 = Date.now();
    const r = await run([...args, '--json', '--config', cfg]);
    assert.ok([0, 6].includes(r.code), r.stdout + r.stderr);
    ms = Math.min(ms, Date.now() - t0);
  }
  return ms;
}

test('a cold build with site and PDF stays under 8 s', async () => {
  const ms = await best(['build'], 1);
  assert.ok(ms < budget(8000), `${ms} ms`);
});

test('a rebuild with nothing changed stays under 4 s', async () => {
  const ms = await best(['build'], 2);
  assert.ok(ms < budget(4000), `${ms} ms`);
});

test('lint stays under 300 ms', async () => {
  const ms = await best(['lint'], 5);
  assert.ok(ms < budget(300), `${ms} ms`);
});

test('a cached screen map stays under 250 ms', async () => {
  await run(['map', '/customers/new', '--config', cfg]);
  const ms = await best(['map', '/customers/new'], 5);
  assert.ok(ms < budget(250), `${ms} ms`);
});

test('check stays under 4 s', async () => {
  const ms = await best(['check'], 2);
  assert.ok(ms < budget(4000), `${ms} ms`);
});

test('rendering a 50-module site stays under 500 ms', () => {
  const modules = Array.from({ length: 50 }, (_, i) => `m${i}`);
  const files = { 'guide.yaml': `system: { name: Big, base: 'http://127.0.0.1:1' }\nmodules: [${modules.join(', ')}]\n` };
  for (const m of modules) files[`${m}.yaml`] = MODULE.replace(/create-customer/g, `create-${m}`).replace('id: customer', `id: concept-${m}`).replace('related: [create-customer]', `related: [create-${m}]`);
  const dir = writeGuide(tmpdir(), files);
  const guide = loadGuide(dir);
  const voice = loadVoice();
  let ms = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = process.hrtime.bigint();
    const r = renderSite(guide, { cacheDir: path.join(dir, '.anyguide'), voice, out: path.join(dir, 'site') });
    ms = Math.min(ms, Number(process.hrtime.bigint() - t0) / 1e6);
    assert.equal(r.pages, 101);
  }
  assert.ok(ms < budget(500), `${ms} ms`);
});
