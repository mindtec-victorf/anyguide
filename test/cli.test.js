'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { run, tmpdir } = require('./helpers');

test('doctor reports a ready environment in one JSON line', async () => {
  const r = await run(['doctor', '--json'], { cwd: tmpdir() });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  assert.equal(r.stderr, '');
  assert.equal(r.json.schema, 'anyguide.doctor/1');
  assert.equal(r.json.ok, true);
  assert.equal(r.json.checks.playwright, true);
});

test('an unknown command is a usage error', async () => {
  const r = await run(['nope', '--json'], { cwd: tmpdir() });
  assert.equal(r.code, 2);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.reason, 'usage');
});

test('init creates the guide and ignores the cache', async () => {
  const dir = tmpdir();
  const r = await run(['init', '--json'], { cwd: dir });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.json.schema, 'anyguide.init/1');
  assert.ok(fs.existsSync(path.join(dir, 'userguide', 'guide.yaml')));
  assert.match(fs.readFileSync(path.join(dir, 'userguide', '.gitignore'), 'utf8'), /^\.anyguide\/$/m);
});

test('init does not overwrite an existing guide', async () => {
  const dir = tmpdir();
  await run(['init'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'userguide', 'guide.yaml'), 'system: {name: Mine}\n');
  const r = await run(['init', '--json'], { cwd: dir });
  assert.equal(r.code, 2);
  assert.equal(r.json.reason, 'exists');
  assert.match(fs.readFileSync(path.join(dir, 'userguide', 'guide.yaml'), 'utf8'), /Mine/);
});

test('doctor flags an app that is down', async () => {
  const dir = tmpdir();
  fs.mkdirSync(path.join(dir, 'userguide'));
  fs.writeFileSync(path.join(dir, 'userguide', 'guide.yaml'), 'system:\n  name: Acme\n  base: http://127.0.0.1:9\nmodules: []\n');
  const r = await run(['doctor', '--json'], { cwd: dir });
  assert.equal(r.code, 4);
  assert.equal(r.json.checks.app, false);
});
