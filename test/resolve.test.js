'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { resolveTarget } = require('../skills/guide/scripts/lib/resolve');

const el = (role, name, visible = true, css = `#${name.replace(/\W/g, '')}`) => ({ role, name, visible, css, box: [0, 0, 10, 10], tag: 'x' });
const MAP = { elements: [el('link', 'New customer'), el('textbox', 'Name'), el('button', 'Save'), el('button', 'Save', false, '#dlgsave'), el('combobox', 'Status')] };

test('the visible element wins over a hidden one with the same name', () => {
  const r = resolveTarget(MAP, { name: 'Save' }, 'click');
  assert.equal(r.element.visible, true);
  assert.deepEqual(r.locator, { css: '#Save' });
});

test('two visible matches are ambiguous and list both', () => {
  const map = { elements: [el('button', 'Save'), el('button', 'Save', true, '#other')] };
  assert.throws(() => resolveTarget(map, { name: 'Save' }, 'click'), (e) => e.reason === 'target_ambiguous' && e.data.candidates.length === 2);
});

test('the action picks the role when names collide', () => {
  const map = { elements: [el('button', 'Status', true, '#b'), el('combobox', 'Status', true, '#c')] };
  assert.equal(resolveTarget(map, { name: 'Status' }, 'select').element.css, '#c');
});

test('a missing name suggests the closest candidates first', () => {
  assert.throws(() => resolveTarget(MAP, { name: 'Sav' }, 'click'), (e) => e.reason === 'target_missing' && e.data.candidates[0].name === 'Save');
});

test('names match case-insensitively and ignore surrounding spaces', () => {
  assert.equal(resolveTarget(MAP, { name: ' new CUSTOMER ' }, 'click').element.name, 'New customer');
});

test('a css target passes through', () => {
  assert.deepEqual(resolveTarget(MAP, { css: '#x' }, 'click').locator, { css: '#x' });
});
