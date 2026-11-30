'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { fieldsFromMap } = require('../skills/guide/scripts/lib/autoblocks');
const { loadGuide, capturables } = require('../skills/guide/scripts/lib/source');
const { startApp } = require('./fixtures/app');
const { run, tmpdir, writeGuide } = require('./helpers');

const MAP = { elements: [
  { role: 'textbox', name: 'Name', required: true, visible: true, type: 'text' },
  { role: 'textbox', name: 'Email', required: true, visible: true, type: 'email' },
  { role: 'combobox', name: 'Status', visible: true, options: ['Active', 'Inactive'] },
  { role: 'textbox', name: 'CPF', visible: true, type: 'text', mask: '000.000.000-00' },
  { role: 'button', name: 'Save', visible: true },
  { role: 'textbox', name: 'Notes', visible: false },
  { role: 'textbox', name: 'Token', visible: true, ignored: true },
] };

test('fields come from the visible inputs of the map', () => {
  assert.deepEqual(fieldsFromMap(MAP), [
    { field: 'Name', required: true },
    { field: 'Email', required: true, format: 'email' },
    { field: 'Status', required: false, options: ['Active', 'Inactive'] },
    { field: 'CPF', required: false, format: '000.000.000-00' },
  ]);
});

const MODULE = `title: Customers
blocks:
  - screen:
      id: customer-form
      title: The customer form
      route: /customers/new
      callouts:
        - { target: Status, text: Inactive customers leave the lists. }
        - { target: CPF, text: Only digits. }
  - fields: { route: /customers/new }
`;

test('screens and fields become capturable units', () => {
  const dir = tmpdir();
  const cfg = writeGuide(dir, { 'guide.yaml': "system: { name: A, base: 'http://127.0.0.1:1' }\nmodules: [customers]\n", 'customers.yaml': MODULE });
  const units = capturables(loadGuide(cfg));
  assert.deepEqual(units.map((u) => [u.kind, u.id, u.steps.length]), [['screen', 'customer-form', 2], ['fields', 'fields-customers-2', 0]]);
});

test('a screen block is shot once with one badge per callout', async () => {
  const app = await startApp();
  try {
    const dir = tmpdir();
    const cfg = writeGuide(dir, { 'guide.yaml': `system: { name: A, base: '${app.url}' }\nmodules: [customers]\n`, 'customers.yaml': MODULE });
    const r = await run(['build', '--json', '--no-site', '--config', cfg]);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const doc = JSON.parse(fs.readFileSync(path.join(cfg, '.anyguide', 'steps', 'customer-form.json'), 'utf8'));
    assert.equal(doc.shots.length, 1);
    assert.deepEqual(doc.shots[0].marks.map((m) => m.kind), ['badge', 'badge']);
    assert.equal(doc.steps[0].text, 'Inactive customers leave the lists.');
    assert.ok(doc.shots[0].box[1] < 60, 'the crop reaches above the page heading');
    assert.ok(fs.existsSync(path.join(cfg, '.anyguide', 'steps', 'fields-customers-2.json')));
  } finally {
    await app.close();
  }
});
