'use strict';
const fs = require('fs');
const path = require('path');
const { EXIT, GuideError } = require('./contract');
const { loadGuide, ID } = require('./source');
const { loadVoice } = require('./voice');
const { lint: lintGuide } = require('./lint');

/** Lints the guide; exits 1 when any issue is an error. */
async function lint(ctx) {
  const guide = loadGuide(ctx.configDir);
  const issues = lintGuide(guide, loadVoice(guide.voice));
  const errors = issues.filter((i) => i.level === 'error').length;
  const text = issues.map((i) => `${i.level === 'error' ? 'error' : 'warn '} ${i.module}${i.id ? '#' + i.id : ''} ${i.rule}: ${i.message}`).join('\n');
  return { exit: errors ? EXIT.FAILED : EXIT.OK, result: { errors, warnings: issues.length - errors, issues }, text: (text || 'lint ok') + '\n' };
}

const MAP_TTL_MS = 10 * 60 * 1000;

/** Lists a screen's elements by role and accessible name, from the cache when it is recent. */
async function map(ctx) {
  const { localBase, resolveUrl, openBrowser, settle, navError } = require('./browser');
  const { mapPage, MapCache, mapText } = require('./domap');
  if (!ctx.args[0]) throw new GuideError('usage', 'usage: anyguide map <url|path>', EXIT.USAGE);
  const guide = loadGuide(ctx.configDir, { settingsOnly: true });
  const url = resolveUrl(localBase(guide), ctx.args[0]);
  const cache = new MapCache(path.join(ctx.configDir, '.anyguide'));
  let m = cache.get(url, MAP_TTL_MS);
  const cached = !!m;
  if (!m) {
    const b = await openBrowser(guide);
    try {
      await b.page.goto(url).catch((e) => { throw navError(b.page, url, e); });
      await settle(b.page);
      m = await mapPage(b.page, { ignore: guide.ignore });
      cache.put(url, m);
    } finally {
      await b.close();
    }
  }
  const elements = m.elements.filter((e) => e.visible && !e.ignored).map(({ role, name, type, required, options, mask }) => ({ role, name, type, required, options, mask }));
  return { result: { url, title: m.title, cached, elements }, text: `${m.title} — ${url}\n${mapText(m)}` };
}

/** Lints, captures what changed, then writes the site and the PDF; exits 1 when any procedure failed. */
async function build(ctx) {
  const started = Date.now();
  const guide = loadGuide(ctx.configDir);
  const voice = loadVoice(guide.voice);
  const issues = lintGuide(guide, voice).filter((i) => i.level === 'error');
  if (issues.length) throw new GuideError('lint', `${issues.length} lint error(s); run anyguide lint`, EXIT.FAILED, { issues });
  const { captureGuide } = require('./capture');
  const { assertOwnSite } = require('./render');
  if (!ctx.values['no-site']) assertOwnSite(guide.site);
  const only = ctx.values.only ? ctx.values.only.split(',').map((s) => s.trim()) : null;
  const cacheDir = path.join(ctx.configDir, '.anyguide');
  const r = await captureGuide(guide, { only, fresh: !!ctx.values.fresh, cacheDir, voice });
  const result = { ...r };
  const lines = [`captured ${r.captured.length}, unchanged ${r.skipped.length}, failed ${r.failed.length}, shots ${r.shots}`];
  if (!ctx.values['no-site']) {
    const { renderSite } = require('./render');
    const { renderPdf } = require('./pdf');
    const site = guide.site;
    const s = renderSite(guide, { cacheDir, voice, out: site, pdf: 'manual.pdf' });
    result.site = site;
    result.pages = s.pages;
    result.pdf = path.join(site, 'manual.pdf');
    result.pdfPages = await renderPdf(s.ctx, site, result.pdf);
    lines.push(`site ${site} (${s.pages} pages), pdf ${result.pdf} (${result.pdfPages} pages)`);
  }
  result.ms = Date.now() - started;
  for (const f of r.failed) lines.push(`FAIL ${f.id} step ${f.step ?? '-'}: ${f.message}${f.candidates ? ' — candidates: ' + f.candidates.map((c) => `${c.role} "${c.name}"`).join(', ') : ''}`);
  return { exit: r.failed.length ? EXIT.FAILED : EXIT.OK, result, text: lines.join('\n') + '\n' };
}

/** Tells which procedures changed since the last build; exits 6 when any did. */
async function check(ctx) {
  const guide = loadGuide(ctx.configDir);
  const changed = await require('./check').check(guide, path.join(ctx.configDir, '.anyguide'));
  const ids = [...new Set(changed.map((c) => c.procedure))];
  const text = changed.length ? changed.map((c) => `${c.reason.padEnd(12)} ${c.procedure}${c.url ? ' ' + c.url : ''}`).join('\n') + `\nupdate: anyguide build --only ${ids.join(',')}\n` : 'up to date\n';
  return { exit: changed.length ? EXIT.CHANGED : EXIT.OK, result: { changed, update: ids.length ? `anyguide build --only ${ids.join(',')}` : null }, text };
}

/** Records a procedure in a browser window and appends it to a module. */
async function record(ctx) {
  const id = ctx.args[0];
  if (!id || !ctx.values.start) throw new GuideError('usage', 'usage: anyguide record <id> --start <path> [--module m]', EXIT.USAGE);
  const guide = loadGuide(ctx.configDir);
  const steps = await require('./record').record(id, ctx.values.start, guide, { headless: !!ctx.values.headless, module: ctx.values.module });
  return { result: { id, steps }, text: `recorded ${steps.length} steps into ${id}\n` };
}

/** Adds a procedure from an anyguide.steps/1 file; the capture is redone by build. */
async function importCmd(ctx) {

  const { authored, humanize, appendProcedure } = require('./author');
  const file = ctx.args[0];
  if (!file) throw new GuideError('usage', 'usage: anyguide import <steps.json> [--module m]', EXIT.USAGE);
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new GuideError('bad_steps', `cannot read ${file}: ${e.message}`, EXIT.USAGE); }
  if (doc.schema !== 'anyguide.steps/1' || !ID.test(String(doc.id ?? '')) || !doc.start || !Array.isArray(doc.steps)) throw new GuideError('bad_steps', `${file} is not an anyguide.steps/1 document`, EXIT.USAGE);
  const guide = loadGuide(ctx.configDir);
  const module = ctx.values.module || guide.modules[0]?.id || 'guide';
  const proc = { id: doc.id, title: doc.title || humanize(doc.id), start: doc.start, steps: authored(doc.steps) };
  if (doc.result) proc.result = doc.result;
  const target = appendProcedure(guide.dir, module, proc);
  return { result: { id: doc.id, module, file: target }, text: `added ${doc.id} to ${target}\n` };
}

/** Prints how to serve the site behind the system's login or embed it, and the menu link; writes nothing. */
async function place(ctx) {
  const { snippet, detectStack } = require('./place');
  const stack = ctx.values.stack || detectStack(ctx.cwd);
  const route = (ctx.values.route || '/help').replace(/\/+$/, '');
  const siteDir = fs.existsSync(path.join(ctx.configDir, 'guide.yaml')) ? loadGuide(ctx.configDir).site : path.join(ctx.configDir, 'site');
  const site = path.relative(ctx.cwd, siteDir).split(path.sep).join('/') || '.';
  const code = snippet(stack, { route, site, abs: siteDir.split(path.sep).join('/') });
  const menu = `<a href="${route}/index.html">Help</a>`;
  const note = stack === 'nginx' ? 'This location is public; put it behind the same login as the system.' : stack === 'iframe' ? `Serve ${site} at ${route}/ behind the system's login, then embed it.` : 'Replace the login guard with the one the system already uses.';
  return { result: { stack, route, site, snippet: code, menu, note }, text: `${code}\nMenu item:\n${menu}\n\n${note}\n` };
}

/** Converts devkit user-guide 0.6 modules into this guide, learning target names from the running app. */
async function importLegacy(ctx) {
  const src = ctx.args[0];
  if (!src) throw new GuideError('usage', 'usage: anyguide import-legacy <modules-dir>', EXIT.USAGE);
  const report = await require('./legacy').importLegacy(path.resolve(src), loadGuide(ctx.configDir));
  const text = `converted ${report.converted.join(', ') || 'nothing'}; ${report.kept_css.length} step(s) kept a css target; dropped ${report.dropped.map((d) => `${d.id} (${d.reason})`).join(', ') || 'nothing'}\n`;
  return { result: report, text };
}

module.exports = { lint, map, build, check, record, importCmd, place, importLegacy };
