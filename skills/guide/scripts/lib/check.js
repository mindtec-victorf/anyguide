'use strict';
const { capturables } = require('./source');
const { readSteps, sourceHash, settingsHash } = require('./capture');
const { loadVoice } = require('./voice');
const { mapPage, structuralHash, MapCache } = require('./domap');
const { openBrowser, settle, navError } = require('./browser');

/** Compares every captured unit with the app now: authored content, then the structure of each page it visited; each URL is mapped once. */
async function check(guide, cacheDir) {
  const changed = [];
  const toVisit = [];
  const settings = settingsHash(guide, loadVoice(guide.voice));
  for (const unit of capturables(guide)) {
    const doc = readSteps(cacheDir, unit.id);
    if (!doc) changed.push({ procedure: unit.id, url: null, reason: 'not-captured' });
    else if (doc.source !== sourceHash(unit)) changed.push({ procedure: unit.id, url: null, reason: 'source' });
    else if (doc.settings !== settings) changed.push({ procedure: unit.id, url: null, reason: 'settings' });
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
          try { await b.page.goto(p.url); } catch (e) { throw navError(b.page, p.url, e); }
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
