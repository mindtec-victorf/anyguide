'use strict';
const fs = require('fs');
const path = require('path');
const yaml = require('./bundled/js-yaml');
const { EXIT, GuideError } = require('./contract');

const ACTIONS = ['click', 'fill', 'select', 'check', 'upload', 'press', 'hover', 'goto', 'show'];
const EXTRAS = ['why', 'result', 'say', 'text', 'group', 'optional'];
const ID = /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/;
const BLOCKS = ['concept', 'screen', 'fields', 'procedure', 'admonition', 'faq', 'glossary', 'changelog'];

/** Reads a YAML file into plain data, naming the file and line on a syntax error. */
function readYaml(file) {
  let src;
  try { src = fs.readFileSync(file, 'utf8'); } catch (_) { throw new GuideError('bad_guide', `cannot read ${file}`, EXIT.FAILED); }
  try {
    return yaml.load(src) || {};
  } catch (e) {
    throw new GuideError('bad_yaml', `${file}:${(e.mark?.line ?? 0) + 1}: ${e.reason || e.message}`, EXIT.FAILED);
  }
}

/** Turns a target string into a target object: "css:<selector>" or an accessible name. */
function parseTarget(t) {
  const s = String(t ?? '');
  return s.startsWith('css:') ? { css: s.slice(4).trim() } : { name: s };
}

/** Expands one authored step into normalized steps; a map of label to value becomes one step per label. */
function expandStep(raw) {
  if (typeof raw !== 'object' || raw === null) return [{ action: '?', target: { name: String(raw) }, invalid: true }];
  const keys = Object.keys(raw);
  const action = keys.find((k) => !EXTRAS.includes(k)) || '?';
  const extras = Object.fromEntries(keys.filter((k) => EXTRAS.includes(k)).map((k) => [k, raw[k]]));
  const v = raw[action];
  let steps;
  if (v && typeof v === 'object' && !Array.isArray(v)) steps = Object.entries(v).map(([label, value]) => ({ action, target: parseTarget(label), value: String(value) }));
  else steps = [{ action, target: parseTarget(v) }];
  if (action === 'goto') steps = [{ action, target: { name: String(v) }, value: String(v) }];
  if (action === 'press') steps = [{ action, target: { name: String(v) }, value: String(v) }];
  Object.assign(steps[steps.length - 1], extras);
  return steps;
}

/** Returns the type of a single-key block mapping. */
function blockType(b) {
  return b && typeof b === 'object' ? Object.keys(b)[0] : null;
}

/** Loads guide.yaml and, unless settingsOnly, its module files into one guide object with normalized procedure steps. */
function loadGuide(dir, { settingsOnly = false } = {}) {
  const file = path.join(dir, 'guide.yaml');
  if (!fs.existsSync(file)) throw new GuideError('no_guide', `no guide at ${file}; run anyguide init`, EXIT.USAGE);
  const g = readYaml(file);
  const rel = (p) => (p ? path.resolve(dir, p) : null);
  const modules = (settingsOnly ? [] : g.modules || []).map((id) => {
    if (!ID.test(String(id))) throw new GuideError('bad_guide', `module id "${id}" must be letters, digits, - or _`, EXIT.FAILED);
    const m = readYaml(path.join(dir, `${id}.yaml`));
    const blocks = (m.blocks || []).map((b) => {
      if (blockType(b) !== 'procedure') return b;
      const p = { ...b.procedure };
      p.steps = (p.steps || []).flatMap(expandStep);
      return { procedure: p };
    });
    return { id: String(id), file: path.join(dir, `${id}.yaml`), title: m.title || String(id), summary: m.summary || '', blocks };
  });
  return {
    dir,
    system: { name: g.system?.name || 'Guide', base: g.system?.base || null, url: g.system?.url || null },
    site: path.resolve(dir, g.site || 'site'), theme: rel(g.theme), voice: rel(g.voice), reset: g.reset || null, storageState: g.storageState || null,
    mask: g.mask || [], ignore: g.ignore || [], viewport: g.viewport || { width: 1280, height: 900 },
    modules,
  };
}

/** Lists every procedure of a guide with the module it belongs to. */
function procedures(guide) {
  return guide.modules.flatMap((m) => m.blocks.filter((b) => blockType(b) === 'procedure').map((b) => ({ module: m.id, ...b.procedure })));
}

/** Returns the id a fields block is stored under. */
function fieldsId(moduleId, index, data) {
  return data.id || `fields-${moduleId}-${index + 1}`;
}

/** Lists everything the capture visits: procedures, screens as one shot of their callouts, and fields blocks as a mapped page. */
function capturables(guide) {
  return guide.modules.flatMap((m) => m.blocks.map((b, i) => {
    const type = blockType(b);
    const d = b[type] || {};
    if (type === 'procedure') return { kind: 'procedure', module: m.id, ...d };
    if (type === 'screen') {
      return { kind: 'screen', module: m.id, id: d.id, title: d.title, start: d.route,
        steps: (d.callouts || []).map((c) => ({ action: 'show', target: parseTarget(c.target), text: c.text })) };
    }
    if (type === 'fields') return { kind: 'fields', module: m.id, id: fieldsId(m.id, i, d), title: d.title, start: d.route, steps: [] };
    return null;
  }).filter(Boolean));
}

module.exports = { ID, ACTIONS, BLOCKS, loadGuide, readYaml, expandStep, parseTarget, blockType, procedures, capturables, fieldsId };
