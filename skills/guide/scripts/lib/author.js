'use strict';
const fs = require('fs');
const path = require('path');
const yaml = require('./bundled/js-yaml');
const { EXIT, GuideError } = require('./contract');

/** Turns an id such as create-customer into a title such as Create customer. */
function humanize(id) {
  const s = String(id).replace(/[-_]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Merges consecutive fill or select steps into one label-to-value map, as an author writes them. */
function compact(steps) {
  const out = [];
  for (const s of steps) {
    const prev = out[out.length - 1];
    const action = Object.keys(s)[0];
    if (prev && ['fill', 'select'].includes(action) && Object.keys(prev)[0] === action && typeof prev[action] === 'object') Object.assign(prev[action], s[action]);
    else out.push(s);
  }
  return out;
}

/** Converts intent steps of an anyguide.steps/1 document into authored steps. */
function authored(steps) {
  return compact(steps.map((s) => {
    const label = s.target?.name || (s.target?.css ? `css:${s.target.css}` : '');
    if (['fill', 'select', 'upload'].includes(s.action)) return { [s.action]: { [label]: s.value ?? '' } };
    if (['goto', 'press'].includes(s.action)) return { [s.action]: s.value ?? label };
    return { [s.action]: label };
  }));
}

/** Appends a procedure to a module file, creating the module and listing it in guide.yaml when it is new. */
function appendProcedure(guideDir, moduleId, proc) {
  if (!/^[\w-]+$/.test(moduleId)) throw new GuideError('usage', `invalid module id: ${moduleId}`, EXIT.USAGE);
  const file = path.join(guideDir, `${moduleId}.yaml`);
  const gfile = path.join(guideDir, 'guide.yaml');
  const g = yaml.load(fs.readFileSync(gfile, 'utf8')) || {};
  if (!(g.modules || []).includes(moduleId)) {
    g.modules = [...(g.modules || []), moduleId];
    fs.writeFileSync(gfile, yaml.dump(g, { lineWidth: 120 }));
  }
  let src = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : `title: ${humanize(moduleId)}\nblocks:\n`;
  if (/^blocks:\s*\[\s*\]\s*$/m.test(src)) src = src.replace(/^blocks:\s*\[\s*\]\s*$/m, 'blocks:');
  else if (!/^blocks:/m.test(src)) src = src.replace(/\n*$/, '\nblocks:\n');
  const block = yaml.dump([{ procedure: proc }], { flowLevel: 5, lineWidth: 120 }).replace(/^/gm, '  ').replace(/\s+$/, '\n');
  fs.writeFileSync(file, src.replace(/\n*$/, '\n') + block);
  return file;
}

module.exports = { humanize, authored, compact, appendProcedure };
