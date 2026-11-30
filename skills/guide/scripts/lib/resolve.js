'use strict';
const { EXIT, GuideError } = require('./contract');

const ROLES = {
  fill: ['textbox'], select: ['combobox', 'listbox'], check: ['checkbox', 'radio', 'switch'], upload: ['file'],
  click: ['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio'], hover: ['button', 'link', 'menuitem'],
};

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Counts the single-character edits between two strings. */
function distance(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

/** Lists up to five visible elements closest to a name: substring matches first, then by edit distance. */
function candidates(map, name) {
  const n = norm(name);
  return map.elements.filter((e) => e.visible && e.name)
    .map((e) => ({ e, score: (norm(e.name).includes(n) || n.includes(norm(e.name)) ? 0 : 1000) + distance(norm(e.name), n) }))
    .sort((a, b) => a.score - b.score).slice(0, 5).map(({ e }) => ({ role: e.role, name: e.name }));
}

/** Finds the one element a step means: same accessible name, visible first, then the role the action expects. */
function resolveTarget(map, target, action) {
  if (target.css) return { element: null, locator: { css: target.css } };
  const n = norm(target.name);
  let found = map.elements.filter((e) => norm(e.name) === n && !e.ignored);
  if (found.some((e) => e.visible)) found = found.filter((e) => e.visible);
  const roles = ROLES[action];
  if (found.length > 1 && roles && found.some((e) => roles.includes(e.role))) found = found.filter((e) => roles.includes(e.role));
  if (found.length === 1) return { element: found[0], locator: { css: found[0].css } };
  if (!found.length) throw new GuideError('target_missing', `no element named "${target.name}"`, EXIT.FAILED, { candidates: candidates(map, target.name) });
  throw new GuideError('target_ambiguous', `${found.length} elements named "${target.name}"; use css:<selector> or a more specific name`, EXIT.FAILED,
    { candidates: found.map((e) => ({ role: e.role, name: e.name, css: e.css })) });
}

module.exports = { resolveTarget };
