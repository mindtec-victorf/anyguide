'use strict';
const path = require('path');
const { EXIT, GuideError } = require('./contract');
const { loadGuide } = require('./source');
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
  const { localBase, resolveUrl, openBrowser, settle } = require('./browser');
  const { mapPage, MapCache, mapText } = require('./domap');
  if (!ctx.args[0]) throw new GuideError('usage', 'usage: anyguide map <url|path>', EXIT.USAGE);
  const guide = loadGuide(ctx.configDir);
  const url = resolveUrl(localBase(guide), ctx.args[0]);
  const cache = new MapCache(path.join(ctx.configDir, '.anyguide'));
  let m = cache.get(url, MAP_TTL_MS);
  const cached = !!m;
  if (!m) {
    const b = await openBrowser(guide);
    try {
      await b.page.goto(url).catch((e) => { throw new GuideError('app_down', `cannot open ${url}: ${e.message.split('\n')[0]}`, EXIT.APP_DOWN); });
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

module.exports = { lint, map };
