'use strict';
const fs = require('fs');
const path = require('path');
const yaml = require('./bundled/js-yaml');
const { EXIT, GuideError } = require('./contract');
const { readYaml, ID } = require('./source');
const { inPageMap } = require('./domap');
const { openBrowser, resolveUrl, settle } = require('./browser');
const { perform, open } = require('./capture');

const EXTRAS = ['text', 'why', 'result', 'optional', 'group'];

/** Reads the accessible name of the element a css selector points to, or null when it is not on the page. */
function nameOf(page, css) {
  return page.evaluate((sel) => {
    let el = null;
    try { el = document.querySelector(sel); } catch (_) { return null; }
    return el ? (window.__anyguideMap([], el).elements[0] || {}).name || null : null;
  }, css);
}

/** Writes one legacy step as an authored step with the given target label. */
function authoredStep(s, label) {
  const action = s.action;
  let step;
  if (['fill', 'select', 'upload'].includes(action)) step = { [action]: { [label]: s.value ?? '' } };
  else if (action === 'goto') step = { goto: s.value || s.target };
  else if (action === 'press') step = { press: s.value };
  else step = { [action]: label };
  for (const k of EXTRAS) if (s[k] != null) step[k] = s[k];
  return step;
}

/** Replays a legacy procedure by its selectors to learn each target's accessible name; after the first miss the rest keep their selectors. */
async function convertProcedure(b, d, report) {
  if (!ID.test(String(d.id ?? ''))) throw new GuideError('usage', `procedure id "${d.id}" must be letters, digits, - or _`, EXIT.USAGE);
  const steps = [];
  let lost = false;
  await open(b.page, resolveUrl(b.base, d.route));
  for (const [i, s] of (d.steps || []).entries()) {
    let label = s.target ? `css:${s.target}` : '';
    if (!lost && s.target && !['goto', 'press'].includes(s.action)) {
      const name = await nameOf(b.page, s.target);
      if (name) label = name;
      else lost = true;
    }
    if (label.startsWith('css:')) report.kept_css.push({ id: d.id, step: i + 1, css: s.target });
    steps.push(authoredStep(s, label));
    if (lost || s.action === 'show') continue;
    try {
      await perform(b.page, b.base, s, s.target, b.dir);
      await settle(b.page);
    } catch (_) {
      lost = true;
    }
  }
  if (d.video) report.dropped.push({ id: d.id, reason: 'video' });
  const out = { id: d.id, title: d.title, start: d.route };
  for (const k of ['summary', 'result', 'minutes', 'profile', 'featured', 'related']) if (d[k] != null) out[k] = d[k];
  out.steps = steps;
  return out;
}

/** Converts devkit user-guide 0.6 module files into AnyGuide modules, learning accessible names from the running app. */
async function importLegacy(srcDir, guide) {
  const files = fs.readdirSync(srcDir).filter((f) => /\.ya?ml$/.test(f)).sort();
  const report = { converted: [], kept_css: [], dropped: [] };
  const b = await openBrowser(guide);
  b.dir = guide.dir;
  await b.context.addInitScript({ content: `window.__anyguideMap = ${inPageMap.toString()};` });
  const written = [];
  try {
    for (const f of files) {
      const m = readYaml(path.join(srcDir, f));
      const id = String(m.module || f.replace(/\.ya?ml$/, '').replace(/^\d+-/, ''));
      if (!ID.test(id)) throw new GuideError('usage', `module id "${id}" in ${f} must be letters, digits, - or _`, EXIT.USAGE);
      const target = path.join(guide.dir, `${id}.yaml`);
      if (fs.existsSync(target)) throw new GuideError('exists', `${target} already exists`, EXIT.USAGE);
      const blocks = [];
      for (const raw of m.blocks || []) {
        const type = Object.keys(raw || {})[0];
        const d = raw[type] || {};
        if (type === 'procedure') blocks.push({ procedure: await convertProcedure(b, d, report) });
        else if (type === 'screen') {
          await open(b.page, resolveUrl(b.base, d.route));
          const callouts = [];
          for (const c of d.callouts || []) callouts.push({ target: (await nameOf(b.page, c.target)) || `css:${c.target}`, text: c.text });
          blocks.push({ screen: { id: d.id, title: d.title, route: d.route, callouts } });
        } else if (type === 'section-opener') {
          if ((d.before_you_start || []).length) blocks.push({ admonition: { kind: 'note', text: d.before_you_start.join(' ') } });
        } else if (type === 'fields') blocks.push({ fields: { ...(d.id ? { id: d.id } : {}), ...(d.title ? { title: d.title } : {}), rows: d.rows || [] } });
        else if (['concept', 'admonition', 'faq', 'glossary', 'changelog'].includes(type)) blocks.push({ [type]: d });
        else report.dropped.push({ id: d.id || id, reason: type });
      }
      const doc = { title: m.title || id };
      if (m.summary) doc.summary = m.summary;
      doc.blocks = blocks;
      fs.writeFileSync(target, yaml.dump(doc, { lineWidth: 120 }));
      written.push(id);
      report.converted.push(id);
    }
  } finally {
    await b.close();
  }
  const gfile = path.join(guide.dir, 'guide.yaml');
  const g = yaml.load(fs.readFileSync(gfile, 'utf8')) || {};
  g.modules = [...new Set([...(g.modules || []), ...written])];
  fs.writeFileSync(gfile, yaml.dump(g, { lineWidth: 120 }));
  fs.writeFileSync(path.join(guide.dir, 'legacy-report.json'), JSON.stringify(report, null, 1));
  return report;
}

module.exports = { importLegacy };
