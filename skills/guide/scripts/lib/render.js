'use strict';
const fs = require('fs');
const path = require('path');
const { blockType, fieldsId } = require('./source');
const { stepText } = require('./voice');
const { MapCache } = require('./domap');
const { fieldsFromMap } = require('./autoblocks');
const { readSteps } = require('./capture');
const { EXIT, GuideError } = require('./contract');

const ASSETS = path.join(__dirname, '..', '..', 'assets');
const NEUTRAL = path.join(__dirname, '..', '..', 'themes', 'neutral');

const ICONS = {
  check: '<svg class="ug-ico" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="9"/><path d="m7 11.5 2.6 2.5L15 8.5"/></svg>',
  warn: '<svg class="ug-ico" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="9"/><path d="M11 6.5v5.5M11 15.4v.1"/></svg>',
  download: '<svg class="ug-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 2v8m-3.5-3.5L8 10l3.5-3.5M3 13h10"/></svg>',
  list: '<svg class="ug-ico" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M5 4h7M5 7h7M5 10h7M2 4h.1M2 7h.1M2 10h.1"/></svg>',
  clock: '<svg class="ug-ico" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="5.5"/><path d="M7 4v3l2 1.5"/></svg>',
  user: '<svg class="ug-ico" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="7" cy="5" r="2.5"/><path d="M2.5 12.5c.6-2.3 2.4-3.5 4.5-3.5s3.9 1.2 4.5 3.5"/></svg>',
  cursor: '<svg viewBox="0 0 26 30" width="26" height="30" aria-hidden="true"><path d="M2 2l20 11.5-8.6 2.2-4.6 8.5z" fill="currentColor" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/></svg>',
};

/** Escapes text for HTML. */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Escapes text and renders **bold** and `code`. */
function inline(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
}

/** Writes a count with the voice label, using the singular label (key + "One") when there is exactly one. */
function count(L, key, n) {
  return (n === 1 && L[key + 'One'] ? L[key + 'One'] : L[key]).replace('{n}', n);
}

/** Formats a percentage with at most two decimals. */
const pct = (a, b) => `${Math.round((a / b) * 10000) / 100}%`;

/** Renders one shot with its numbered badges and click cursors placed in percent of the image. */
function shotHtml(shot, alt, root, many) {
  const [w, h] = shot.size;
  const marks = shot.marks.map((m) => {
    const [x, y, bw, bh] = m.box;
    const badge = `<span class="ug-mark" style="left:${pct(x + bw, w)};top:${pct(y, h)}">${m.n}</span>`;
    if (m.kind === 'badge') return badge;
    return `<span class="ug-cursor" style="left:${pct(x + bw / 2, w)};top:${pct(y + bh / 2, h)}"><span class="ug-ripple"></span>${ICONS.cursor}</span>${many ? badge : ''}`;
  }).join('');
  return `<figure class="ug-shot"><div class="ug-frame"><img src="${root}shots/${esc(shot.file)}" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">${marks}</div></figure>`;
}

/** Renders a list of steps numbered from one. */
function stepsHtml(steps, labels) {
  return `<ol class="ug-steps">${steps.map((s, i) => `<li><span class="ug-n">${i + 1}</span><p>${s.optional ? `<em>${esc(labels.optional || 'Optional')}:</em> ` : ''}${inline(s.text)}${s.why ? `<span class="ug-why">${inline(s.why)}</span>` : ''}${s.result ? `<span class="ug-why">${inline(s.result)}</span>` : ''}</p></li>`).join('')}</ol>`;
}

/** Renders a procedure's steps grouped under their shots, or as a plain list when it was never captured. */
function procedureBody(proc, doc, ctx, root) {
  if (!doc || !doc.shots.length) {
    const steps = (doc?.steps || proc.steps.map((s) => ({ ...s, text: stepText(s, ctx.voice) })));
    return `<div class="ug-steps-only">${stepsHtml(steps, ctx.labels)}</div>`;
  }
  return doc.shots.map((shot, i) => {
    const steps = doc.steps.filter((s) => s.shot === i);
    const title = steps.find((s) => s.group)?.group;
    return `<section class="ug-group" id="${esc(proc.id)}-${i + 1}">${title ? `<h2>${esc(title)}</h2>` : ''}<div class="ug-pair">${shotHtml(shot, proc.title, root, steps.length > 1)}${stepsHtml(steps, ctx.labels)}</div></section>`;
  }).join('');
}

/** Renders the step-count, minutes and profile chips of a procedure. */
function chips(proc, ctx) {
  const L = ctx.labels;
  const out = [`<span class="ug-chip">${ICONS.list}${esc(count(L, 'stepCount', proc.steps.length))}</span>`];
  if (proc.minutes) out.push(`<span class="ug-chip">${ICONS.clock}${esc(L.minutes.replace('{n}', proc.minutes))}</span>`);
  if (proc.profile) out.push(`<span class="ug-chip">${ICONS.user}${esc(proc.profile)}</span>`);
  return `<div class="ug-chips">${out.join('')}</div>`;
}

/** Renders one non-procedure block of a module page. */
function blockHtml(b, index, m, ctx, root) {
  const type = blockType(b);
  const d = b[type] || {};
  const L = ctx.labels;
  if (type === 'concept') {
    const rel = (d.related || []).filter((r) => ctx.links[r]).map((r) => `<a href="${root}${esc(ctx.links[r].href)}">${esc(ctx.links[r].title)}</a>`).join(', ');
    return `<section class="ug-concept-sec" id="${esc(d.id)}"><h2>${esc(d.title)}</h2><div class="ug-concept"><p>${inline(d.definition)}</p>${d.example ? `<p>${inline(d.example)}</p>` : ''}${rel ? `<p class="ug-rel">${rel}</p>` : ''}</div></section>`;
  }
  if (type === 'screen') {
    const doc = readSteps(ctx.cacheDir, d.id);
    const legend = `<ol class="ug-legend">${(d.callouts || []).map((c, i) => `<li><span class="ug-n">${i + 1}</span><p><b>${esc(doc?.steps[i]?.label || c.target)}</b>${inline(c.text)}</p></li>`).join('')}</ol>`;
    return `<section class="ug-screen" id="${esc(d.id)}"><h2>${esc(d.title)}</h2><div class="ug-pair">${doc?.shots[0] ? shotHtml(doc.shots[0], d.title, root, false) : ''}${legend}</div></section>`;
  }
  if (type === 'fields') {
    const url = d.route && ctx.base ? new URL(d.route, ctx.base).href : null;
    const map = url && ctx.maps.get(url);
    const rows = map ? fieldsFromMap(map) : (d.rows || []);
    return `<section class="ug-fields-sec" id="${esc(fieldsId(m.id, index, d))}"><h2>${esc(d.title || L.fields)}</h2><table class="ug-fields"><thead><tr><th>${esc(L.field)}</th><th>${esc(L.required)}</th><th>${esc(L.format)}</th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.field)}</b></td><td${r.required ? ' class="ug-req"' : ''}>${esc(r.required ? L.yes : L.no)}</td><td>${esc(r.options ? r.options.join(', ') : (r.format || '—'))}</td></tr>`).join('')}</tbody></table></section>`;
  }
  if (type === 'admonition') return `<aside class="ug-note ug-${esc(d.kind)}">${ICONS.warn}<div>${inline(d.text)}</div></aside>`;
  if (type === 'faq') return `<section class="ug-faq" id="faq-${esc(m.id)}"><h2>${esc(L.faq)}</h2>${(d.items || []).map((i) => `<h3>${inline(i.q)}</h3><p>${inline(i.a)}</p>`).join('')}</section>`;
  if (type === 'glossary') {
    const terms = [...(d.terms || [])].sort((a, b) => String(a.term).localeCompare(String(b.term)));
    return `<section class="ug-glossary" id="glossary-${esc(m.id)}"><h2>${esc(L.glossary)}</h2><dl>${terms.map((t) => `<dt>${esc(t.term)}</dt><dd>${inline(t.definition)}</dd>`).join('')}</dl></section>`;
  }
  if (type === 'changelog') return `<section class="ug-changelog"><h2>${esc(L.whatsNew)}</h2>${(d.entries || []).map((e) => `<div class="ug-news"><b>${esc(e.version)}</b> ${esc(e.date || '')}${(e.changes || []).map((c) => `<p>${inline(c)}</p>`).join('')}</div>`).join('')}</section>`;
  return '';
}

/** Renders the side navigation with the current module open and the current page marked. */
function side(ctx, root, curModule, curHref) {
  return `<nav class="ug-side" aria-label="${esc(ctx.labels.topics)}">${ctx.guide.modules.map((m) => `<details${m.id === curModule ? ' open' : ''}><summary>${esc(m.title)}</summary><a href="${root}${esc(m.id)}/index.html"${curHref === `${m.id}/index.html` ? ' aria-current="page"' : ''}>${esc(ctx.labels.overview)}</a>${ctx.procs[m.id].map((p) => `<a href="${root}${esc(m.id)}/${esc(p.id)}.html"${curHref === `${m.id}/${p.id}.html` ? ' aria-current="page"' : ''}>${esc(p.title)}</a>`).join('')}</details>`).join('')}</nav>`;
}

/** Wraps page content in the site layout: theme, header with search and PDF, embed switch and script. */
function layout(ctx, root, title, body, cls = '') {
  const L = ctx.labels;
  const logo = ctx.logo ? `<img src="${root}assets/theme/${ctx.logo}" alt="">` : '';
  return `<!doctype html>
<html lang="${esc(ctx.voice.locale)}" data-root="${root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(ctx.guide.system.name)}</title>
<script>if(/[?&]embed=1/.test(location.search))document.documentElement.classList.add('embed')</script>
<link rel="stylesheet" href="${root}assets/theme/theme.css">
<link rel="stylesheet" href="${root}assets/guide.css">
</head>
<body class="ug ug-site ${cls}">
<a class="ug-skip" href="#main">${esc(L.skip || 'Skip to content')}</a>
<header class="ug-top">
<a class="ug-brand" href="${root}index.html">${logo}<b>${esc(ctx.guide.system.name)}</b><span>${esc(L.home)}</span></a>
${root ? `<div class="ug-search ug-search-top" data-placeholder="${esc(L.search)}" data-empty="${esc(L.noResults)}"></div>` : ''}
${ctx.pdf ? `<a class="ug-pdf-btn" href="${root}${ctx.pdf}" download>${ICONS.download}<span>${esc(L.pdf)}</span></a>` : ''}
</header>
<main id="main">${body}</main>
<script src="${root}assets/guide.js" defer></script>
</body>
</html>
`;
}

/** Renders the help home: search, topics, common tasks and what is new. */
function homePage(ctx) {
  const L = ctx.labels;
  const all = ctx.guide.modules.flatMap((m) => ctx.procs[m.id].map((p) => ({ ...p, m })));
  const featured = all.filter((p) => p.featured);
  const tasks = (featured.length ? featured : all).slice(0, 8);
  const news = ctx.guide.modules.flatMap((m) => m.blocks.filter((b) => blockType(b) === 'changelog').flatMap((b) => b.changelog.entries || []))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 3);
  const body = `<section class="ug-hero"><div class="ug-hero-in"><h1>${esc(L.home)}</h1><div class="ug-search ug-search-hero" data-placeholder="${esc(L.search)}" data-empty="${esc(L.noResults)}"></div></div></section>
<div class="ug-wrap"><h2 class="ug-sec">${esc(L.topics)}</h2><div class="ug-topics">${ctx.guide.modules.map((m) => `<a class="ug-topic" href="${esc(m.id)}/index.html"><h3>${esc(m.title)}</h3>${m.summary ? `<p>${inline(m.summary)}</p>` : ''}<span class="ug-count">${esc(count(L, 'procedureCount', ctx.procs[m.id].length))}</span></a>`).join('')}</div>
<div class="ug-cols2"><section><h2 class="ug-sec">${esc(L.common)}</h2><ul class="ug-tasks">${tasks.map((p) => `<li><a href="${esc(p.m.id)}/${esc(p.id)}.html"><b>${esc(p.title)}</b><span>${esc(p.m.title)}</span></a></li>`).join('')}</ul></section>
${news.length ? `<section><h2 class="ug-sec">${esc(L.whatsNew)}</h2>${news.map((e) => `<div class="ug-news"><b>${esc(e.version)}</b> ${esc(e.date || '')}${(e.changes || []).map((c) => `<p>${inline(c)}</p>`).join('')}</div>`).join('')}</section>` : ''}</div></div>`;
  return layout(ctx, '', ctx.labels.home, body, 'ug-home');
}

/** Renders a module page: summary, its procedures and its reference blocks. */
function modulePage(m, ctx) {
  const root = '../';
  const procs = ctx.procs[m.id];
  const blocks = m.blocks.map((b, i) => (blockType(b) === 'procedure' ? '' : blockHtml(b, i, m, ctx, root))).join('');
  const body = `<div class="ug-docs">${side(ctx, root, m.id, `${m.id}/index.html`)}<article class="ug-article">
<div class="ug-crumbs"><a href="${root}index.html">${esc(ctx.labels.home)}</a><span>/</span>${esc(m.title)}</div>
<h1>${esc(m.title)}</h1>${m.summary ? `<p class="ug-lead">${inline(m.summary)}</p>` : ''}
${procs.length ? `<ul class="ug-articles">${procs.map((p) => `<li><a href="${esc(p.id)}.html"><b>${esc(p.title)}</b><span>${esc(count(ctx.labels, 'stepCount', p.steps.length))}</span></a></li>`).join('')}</ul>` : ''}
${blocks}</article></div>`;
  return layout(ctx, root, m.title, body);
}

/** Renders a procedure article: crumbs, chips, shots with steps and the expected result. */
function procedurePage(m, p, ctx) {
  const root = '../';
  const doc = readSteps(ctx.cacheDir, p.id);
  const body = `<div class="ug-docs">${side(ctx, root, m.id, `${m.id}/${p.id}.html`)}<article class="ug-article" id="${esc(p.id)}">
<div class="ug-crumbs"><a href="${root}index.html">${esc(ctx.labels.home)}</a><span>/</span><a href="index.html">${esc(m.title)}</a><span>/</span>${esc(p.title)}</div>
<h1>${esc(p.title)}</h1>${p.summary ? `<p class="ug-lead">${inline(p.summary)}</p>` : ''}${chips(p, ctx)}
${procedureBody(p, doc, ctx, root)}
${p.result ? `<div class="ug-result">${ICONS.check}<div><b>${esc(ctx.labels.result)}</b> ${inline(p.result)}</div></div>` : ''}
</article></div>`;
  return layout(ctx, root, p.title, body);
}

/** Builds the search index: one entry per module, procedure and concept with its text. */
function searchIndex(ctx) {
  const out = [];
  for (const m of ctx.guide.modules) {
    out.push({ t: m.title, k: ctx.guide.system.name, h: `${m.id}/index.html`, x: m.summary || '' });
    for (const p of ctx.procs[m.id]) out.push({ t: p.title, k: m.title, h: `${m.id}/${p.id}.html`, x: [p.summary, p.result, ...p.steps.map((s) => s.target?.name)].filter(Boolean).join(' ') });
    for (const b of m.blocks.filter((x) => blockType(x) === 'concept')) out.push({ t: b.concept.title, k: m.title, h: `${m.id}/index.html#${b.concept.id}`, x: b.concept.definition || '' });
  }
  return out;
}

/** Copies the theme folder (theme.css, fonts, images, logo) into assets/theme, or the neutral theme without one; returns the logo file name. */
function copyTheme(theme, assets) {
  const dir = theme && fs.existsSync(path.join(theme, 'theme.css')) ? theme : NEUTRAL;
  fs.cpSync(dir, path.join(assets, 'theme'), { recursive: true });
  return ['logo.svg', 'logo.png'].find((f) => fs.existsSync(path.join(dir, f))) || null;
}

const MARK = '.anyguide-site';

/** Refuses to replace a site folder that holds files and was not written by AnyGuide. */
function assertOwnSite(out) {
  if (fs.existsSync(out) && !fs.existsSync(path.join(out, MARK)) && fs.readdirSync(out).length) {
    throw new GuideError('site_not_ours', `${out} exists and was not created by anyguide; move it or use another --config`, EXIT.USAGE);
  }
}

/** Writes the static site: home, one page per module and per procedure, shots, search index and assets. */
function renderSite(guide, { cacheDir, voice, out, pdf = null }) {
  assertOwnSite(out);
  fs.rmSync(out, { recursive: true, force: true });
  const assets = path.join(out, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  fs.writeFileSync(path.join(out, MARK), '');
  for (const f of ['guide.css', 'guide.js']) fs.copyFileSync(path.join(ASSETS, f), path.join(assets, f));
  const procs = Object.fromEntries(guide.modules.map((m) => [m.id, m.blocks.filter((b) => blockType(b) === 'procedure').map((b) => b.procedure)]));
  const links = {};
  for (const m of guide.modules) {
    for (const b of m.blocks) {
      const t = blockType(b);
      const d = b[t] || {};
      if (!d.id) continue;
      links[d.id] = { title: d.title || d.id, href: t === 'procedure' ? `${m.id}/${d.id}.html` : `${m.id}/index.html#${d.id}` };
    }
  }
  const ctx = { guide, voice, labels: voice.labels, cacheDir, procs, links, pdf, maps: new MapCache(cacheDir), base: guide.system.base, logo: copyTheme(guide.theme, assets) };
  let bytes = 0;
  let pages = 0;
  const write = (rel, html) => {
    const f = path.join(out, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, html);
    bytes += Buffer.byteLength(html);
    pages++;
  };
  write('index.html', homePage(ctx));
  for (const m of guide.modules) {
    write(`${m.id}/index.html`, modulePage(m, ctx));
    for (const p of procs[m.id]) write(`${m.id}/${p.id}.html`, procedurePage(m, p, ctx));
  }
  fs.writeFileSync(path.join(out, 'search.json'), JSON.stringify(searchIndex(ctx)));
  const shotsIn = path.join(cacheDir, 'shots');
  if (fs.existsSync(shotsIn)) {
    fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
    for (const f of fs.readdirSync(shotsIn)) {
      fs.copyFileSync(path.join(shotsIn, f), path.join(out, 'shots', f));
      bytes += fs.statSync(path.join(shotsIn, f)).size;
    }
  }
  return { pages, bytes, ctx };
}

module.exports = { renderSite, assertOwnSite, esc, inline, shotHtml, procedureBody, blockHtml, chips, copyTheme, ICONS };
