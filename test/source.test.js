'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadGuide } = require('../skills/guide/scripts/lib/source');
const { loadVoice, stepText } = require('../skills/guide/scripts/lib/voice');
const { lint } = require('../skills/guide/scripts/lib/lint');
const { run, tmpdir } = require('./helpers');

const fixture = (name) => path.join(__dirname, 'fixtures', 'guides', name);
const en = loadVoice();

test('fill map expands in order', () => {
  const g = loadGuide(fixture('basic'));
  assert.deepEqual(g.modules[0].blocks[0].procedure.steps.map((s) => [s.action, s.target.name]),
    [['click', 'New customer'], ['fill', 'Name'], ['fill', 'Email'], ['select', 'Status'], ['click', 'Save']]);
});

test('step extras stay on their step', () => {
  const steps = loadGuide(fixture('basic')).modules[0].blocks[0].procedure.steps;
  assert.equal(steps[4].why, 'The customer is listed right away.');
  assert.equal(steps[1].value, 'Maria Souza');
});

test('guide settings resolve', () => {
  const g = loadGuide(fixture('basic'));
  assert.equal(g.system.name, 'Acme CRM');
  assert.deepEqual(g.mask, ['.secret']);
  assert.deepEqual(g.ignore, []);
  assert.equal(g.modules[0].id, 'customers');
});

test('a missing guide is a usage error', () => {
  assert.throws(() => loadGuide(tmpdir()), (e) => e.reason === 'no_guide' && e.exit === 2);
});

test('a YAML syntax error names the file', () => {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, 'guide.yaml'), 'system: [\n');
  assert.throws(() => loadGuide(dir), (e) => e.reason === 'bad_yaml' && /guide\.yaml/.test(e.message));
});

test('label language kept', () => {
  assert.equal(stepText({ action: 'fill', target: { name: 'Nome' } }, en), 'In **Nome**, type the value.');
});

test('typed values are shown in bold', () => {
  assert.equal(stepText({ action: 'fill', target: { name: 'Name' }, value: 'Maria Souza' }, en), 'In **Name**, type **Maria Souza**.');
});

test('explicit text wins over the template', () => {
  assert.equal(stepText({ action: 'click', target: { name: 'Save' }, text: 'Click **Save** at the bottom.' }, en), 'Click **Save** at the bottom.');
});

test('a voice file overrides templates', () => {
  const dir = tmpdir();
  const f = path.join(dir, 'pt.json');
  fs.writeFileSync(f, JSON.stringify({ locale: 'pt-BR', templates: { click: 'Clique em **{label}**.' } }));
  const pt = loadVoice(f);
  assert.equal(stepText({ action: 'click', target: { name: 'Salvar' } }, pt), 'Clique em **Salvar**.');
  assert.equal(stepText({ action: 'hover', target: { name: 'X' } }, pt), 'Point to **X**.');
});

test('lint passes the basic guide', () => {
  assert.deepEqual(lint(loadGuide(fixture('basic')), en).filter((i) => i.level === 'error'), []);
});

test('lint flags css target and duplicate id', () => {
  const rules = lint(loadGuide(fixture('bad')), en).map((i) => i.rule);
  assert.ok(rules.includes('css-target') && rules.includes('duplicate-id'), rules.join());
});

test('lint flags forbidden words, unknown actions, related ids, titles and stacked admonitions', () => {
  const rules = lint(loadGuide(fixture('bad')), en).map((i) => i.rule);
  for (const r of ['forbidden-word', 'unknown-action', 'unknown-related', 'title-not-imperative', 'two-admonitions']) assert.ok(rules.includes(r), r);
});

test('lint command exits 1 on errors and lists them', async () => {
  const r = await run(['lint', '--json', '--config', fixture('bad')]);
  assert.equal(r.code, 1);
  assert.equal(r.json.schema, 'anyguide.lint/1');
  assert.ok(r.json.issues.length >= 5);
});

test('lint command exits 0 on a clean guide', async () => {
  const r = await run(['lint', '--json', '--config', fixture('basic')]);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.json.ok, true);
});
