'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Runs in the page: lists interactive elements and dialogs with role, accessible name, state, box and a unique css path. */
function inPageMap(ignore, only) {
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,dialog,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=combobox],[role=textbox],[role=switch],[onclick],[contenteditable=true]';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const roleOf = (el) => {
    const r = el.getAttribute('role');
    if (r) return r;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (tag === 'a') return 'link';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'select') return 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'dialog') return 'dialog';
    if (tag === 'input') {
      if (['checkbox', 'radio'].includes(type)) return type;
      if (['submit', 'button', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'file') return 'file';
      return 'textbox';
    }
    return el.isContentEditable ? 'textbox' : 'button';
  };
  const ownText = (node) => {
    const c = node.cloneNode(true);
    c.querySelectorAll('input,select,textarea,script,style,[aria-hidden=true]').forEach((x) => x.remove());
    return clean(c.textContent);
  };
  const nameOf = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria) return clean(aria);
    const by = el.getAttribute('aria-labelledby');
    if (by) return clean(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    if (el.labels && el.labels.length) return ownText(el.labels[0]);
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' && ['submit', 'button', 'reset'].includes(el.type)) return clean(el.value);
    if (!['input', 'select', 'textarea', 'dialog'].includes(tag)) {
      const t = ownText(el);
      if (t) return t;
    }
    if (tag === 'dialog') return clean(el.querySelector('h1,h2,h3,legend')?.textContent || '');
    return clean(el.getAttribute('title') || el.getAttribute('placeholder') || el.querySelector('img[alt]')?.alt || '');
  };
  const localCss = (el, root) => {
    const unique = (s) => { try { return root.querySelectorAll(s).length === 1; } catch (_) { return false; } };
    const esc = (v) => CSS.escape(v);
    if (el.id && unique('#' + esc(el.id))) return '#' + esc(el.id);
    const tag = el.tagName.toLowerCase();
    const nm = el.getAttribute('name');
    if (nm && unique(`${tag}[name="${nm}"]`)) return `${tag}[name="${nm}"]`;
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.documentElement) {
      const t = n.tagName.toLowerCase();
      if (n.id && unique('#' + esc(n.id))) { parts.unshift('#' + esc(n.id)); break; }
      const sib = Array.from(n.parentNode.children).filter((x) => x.tagName === n.tagName);
      parts.unshift(sib.length > 1 ? `${t}:nth-of-type(${sib.indexOf(n) + 1})` : t);
      const s = parts.join(' > ');
      if (unique(s)) return s;
      if (!n.parentElement) break;
      n = n.parentElement;
    }
    return parts.join(' > ');
  };
  const cssOf = (el) => {
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? `${cssOf(root.host)} >> ${localCss(el, root)}` : localCss(el, document);
  };
  const roots = [document];
  for (let i = 0; i < roots.length; i++) roots[i].querySelectorAll('*').forEach((x) => { if (x.shadowRoot) roots.push(x.shadowRoot); });
  const isIgnored = (el) => ignore.some((s) => { try { return !!el.closest(s); } catch (_) { return false; } });
  const modal = document.querySelector('dialog:modal');
  const reachable = (el) => !el.closest('[inert]') && (!modal || modal.contains(el));
  const elements = [];
  for (const el of only ? [only] : roots.flatMap((r) => Array.from(r.querySelectorAll(SEL)))) {
    const rects = el.getClientRects();
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const e = {
      role: roleOf(el), name: nameOf(el), tag: el.tagName.toLowerCase(),
      visible: reachable(el) && rects.length > 0 && st.visibility !== 'hidden' && st.display !== 'none' && r.width > 0 && r.height > 0,
      box: [Math.round(r.x + scrollX), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)],
      css: cssOf(el),
    };
    if (el.type && el.tagName === 'INPUT') e.type = el.type;
    if (el.required) e.required = true;
    const mask = el.getAttribute('data-mask') || el.getAttribute('data-inputmask') || el.getAttribute('pattern');
    if (mask) e.mask = mask;
    if (el.tagName === 'SELECT') e.options = Array.from(el.options).map((o) => clean(o.textContent));
    if (isIgnored(el)) e.ignored = true;
    if (el.closest('tbody, [role=rowgroup], [role=row]')) e.row = true;
    elements.push(e);
  }
  return { url: location.href, title: clean(document.title), elements };
}

/** Maps the current page of a Playwright page; elements inside an ignored selector are flagged. */
async function mapPage(page, opts = {}) {
  return page.evaluate(inPageMap, opts.ignore || []);
}

/** Hashes the structure of a map (role, name, type, required, options, visibility, order) and leaves values, table rows and ignored elements out. */
function structuralHash(map) {
  const shape = map.elements.filter((e) => !e.ignored && !e.row).map((e) => [e.role, e.name, e.type || '', !!e.required, (e.options || []).join('|'), e.visible]);
  return crypto.createHash('sha1').update(JSON.stringify(shape)).digest('hex');
}

class MapCache {
  constructor(dir) {
    this.dir = path.join(dir, 'maps');
  }

  /** Returns the file that holds the map of a URL. */
  file(url) {
    return path.join(this.dir, crypto.createHash('sha1').update(url).digest('hex') + '.json');
  }

  /** Returns the cached map of a URL when it is younger than maxAgeMs, or null. */
  get(url, maxAgeMs = Infinity) {
    try {
      const f = this.file(url);
      if (Date.now() - fs.statSync(f).mtimeMs > maxAgeMs) return null;
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  /** Stores a map under the URL it was requested with. */
  put(url, map) {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file(url), JSON.stringify({ ...map, hash: structuralHash(map), at: new Date().toISOString() }));
  }
}

/** Formats a map as one short line per visible element for an agent to read. */
function mapText(map) {
  return map.elements.filter((e) => e.visible && !e.ignored)
    .map((e) => `${e.role} "${e.name}"${e.required ? ' required' : ''}${e.type && e.role === 'textbox' && e.type !== 'text' ? ' ' + e.type : ''}${e.options ? ' [' + e.options.join(', ') + ']' : ''}`)
    .join('\n') + '\n';
}

module.exports = { mapPage, structuralHash, MapCache, mapText, inPageMap };
