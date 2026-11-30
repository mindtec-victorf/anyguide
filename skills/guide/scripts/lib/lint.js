'use strict';
const { ID, ACTIONS, BLOCKS, blockType } = require('./source');
const { stepText } = require('./voice');

const REQUIRED = { procedure: ['id', 'title', 'start', 'steps'], concept: ['id', 'title', 'definition'], screen: ['id', 'title', 'route'], admonition: ['kind', 'text'] };
const KINDS = ['note', 'tip', 'important', 'caution', 'warning'];

/** Checks a guide's structure and wording against the voice and returns every issue found. */
function lint(guide, voice) {
  const issues = [];
  const add = (module, id, rule, message, level = 'error') => issues.push({ module, id, rule, message, level });
  const forbidden = (voice.forbidden || []).map((r) => new RegExp(r, 'i'));
  const titleRe = voice.title_pattern ? new RegExp(voice.title_pattern) : null;
  const seen = new Map();
  const related = [];
  const words = (module, id, text) => {
    for (const re of forbidden) if (text && re.test(text)) add(module, id, 'forbidden-word', `"${text.match(re)[0]}" in: ${text}`);
  };
  for (const m of guide.modules) {
    let prev = null;
    for (const b of m.blocks) {
      const type = blockType(b);
      const data = b[type] || {};
      if (!BLOCKS.includes(type)) { add(m.id, null, 'unknown-block', `unknown block "${type}"`); prev = type; continue; }
      for (const f of REQUIRED[type] || []) if (data[f] == null || data[f] === '') add(m.id, data.id ?? null, 'missing-field', `${type} needs "${f}"`);
      if (data.id != null && !ID.test(String(data.id))) add(m.id, data.id, 'bad-id', `id "${data.id}" must be letters, digits, - or _`);
      if (data.id != null) {
        if (seen.has(data.id)) add(m.id, data.id, 'duplicate-id', `id "${data.id}" also used in ${seen.get(data.id)}`);
        else seen.set(data.id, m.id);
      }
      for (const r of data.related || []) related.push([m.id, data.id, r]);
      if (type === 'admonition') {
        if (prev === 'admonition') add(m.id, null, 'two-admonitions', 'two admonitions in a row');
        if (!KINDS.includes(data.kind)) add(m.id, null, 'bad-kind', `admonition kind must be one of ${KINDS.join(', ')}`);
        words(m.id, null, data.text);
      }
      if (type === 'fields' && !data.route && !data.rows) add(m.id, data.id ?? null, 'missing-field', 'fields needs "route" or "rows"');
      if (type === 'concept') words(m.id, data.id, data.definition);
      if (type === 'procedure') {
        if (titleRe && data.title && !titleRe.test(data.title)) add(m.id, data.id, 'title-not-imperative', `title should start with a verb: ${data.title}`);
        words(m.id, data.id, data.result);
        for (const s of data.steps || []) {
          if (!ACTIONS.includes(s.action)) { add(m.id, data.id, 'unknown-action', `unknown action "${s.action}"; use ${ACTIONS.join(', ')}`); continue; }
          if (s.target.css) add(m.id, data.id, 'css-target', `css target "${s.target.css}": prefer the accessible name`, 'warning');
          const text = stepText(s, voice);
          words(m.id, data.id, text);
          words(m.id, data.id, s.value);
          words(m.id, data.id, s.why);
          if (text.split(/\s+/).length > (voice.max_step_words || 20)) add(m.id, data.id, 'step-too-long', text);
        }
      }
      prev = type;
    }
  }
  for (const [m, id, r] of related) if (!seen.has(r)) add(m, id, 'unknown-related', `related id "${r}" does not exist`);
  return issues;
}

module.exports = { lint };
