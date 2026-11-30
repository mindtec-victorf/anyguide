'use strict';
const { capturables } = require('./source');
const { readSteps, sourceHash } = require('./capture');
const { mapPage, structuralHash, MapCache } = require('./domap');
const { openBrowser, settle } = require('./browser');
const { EXIT, GuideError } = require('./contract');

/** Compares every captured unit with the app now: authored content, then the structure of each page it visited; each URL is mapped once. */
async function check(guide, cacheDir) {
  const changed = [];
  const toVisit = [];
  for (const unit of capturables(guide)) {
    const doc = readSteps(cacheDir, unit.id);
    if (!doc) changed.push({ procedure: unit.id, url: null, reason: 'not-captured' });
    else if (doc.source !== sourceHash(unit)) changed.push({ procedure: unit.id, url: null, reason: 'source' });
    else toVisit.push(doc);
  }
  if (!toVisit.length) return changed;
  const hashes = new Map();
  const maps = new MapCache(cacheDir);
  const b = await openBrowser(guide);
  try {
    for (const doc of toVisit) {
      for (const p of doc.pages) {
        if (!hashes.has(p.url)) {
          try { await b.page.goto(p.url); } catch (e) { throw new GuideError('app_down', `cannot open ${p.url}: ${e.message.split('\n')[0]}`, EXIT.APP_DOWN); }
          await settle(b.page);
          const m = await mapPage(b.page, { ignore: guide.ignore });
          maps.put(p.url, m);
          hashes.set(p.url, structuralHash(m));
        }
        if (hashes.get(p.url) !== p.hash) { changed.push({ procedure: doc.id, url: p.url, reason: 'structure' }); break; }
      }
    }
  } finally {
    await b.close();
  }
  return changed;
}

module.exports = { check };
