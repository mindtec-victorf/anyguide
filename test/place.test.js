'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { snippet, detectStack } = require('../skills/guide/scripts/lib/place');
const { run, tmpdir } = require('./helpers');

const expected = (s) => fs.readFileSync(path.join(__dirname, 'fixtures', 'place', `${s}.expected`), 'utf8');

for (const stack of ['express', 'laravel', 'django', 'iframe']) {
  test(`${stack} snippet`, () => {
    assert.equal(snippet(stack, { route: '/help', site: 'userguide/site' }), expected(stack));
  });
}

test('nginx snippet uses the absolute site folder', () => {
  assert.equal(snippet('nginx', { route: '/help', site: 'userguide/site', abs: '/srv/app/userguide/site' }), expected('nginx'));
});

test('the route is configurable', () => {
  assert.match(snippet('express', { route: '/ajuda', site: 'userguide/site' }), /app\.use\('\/ajuda'/);
  assert.match(snippet('iframe', { route: '/ajuda', site: 'userguide/site' }), /src="\/ajuda\/index\.html\?embed=1"/);
});

test('an unsafe route is refused', () => {
  assert.throws(() => snippet('express', { route: "/h'); evil(", site: 'userguide/site' }), (e) => e.reason === 'usage');
});

test('the stack is detected from the project files', () => {
  const dir = (files) => {
    const d = tmpdir();
    for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(d, f), c);
    return d;
  };
  assert.equal(detectStack(dir({ artisan: '' })), 'laravel');
  assert.equal(detectStack(dir({ 'manage.py': '' })), 'django');
  assert.equal(detectStack(dir({ 'package.json': '{"dependencies":{"express":"4"}}' })), 'express');
  assert.equal(detectStack(dir({})), 'iframe');
});

test('place prints the snippet and the menu link without writing files', async () => {
  const d = tmpdir();
  fs.writeFileSync(path.join(d, 'artisan'), '');
  const before = fs.readdirSync(d);
  const r = await run(['place', '--json'], { cwd: d });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.json.schema, 'anyguide.place/1');
  assert.equal(r.json.stack, 'laravel');
  assert.equal(r.json.menu, '<a href="/help/index.html">Help</a>');
  assert.deepEqual(fs.readdirSync(d), before);
});
