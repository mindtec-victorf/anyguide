'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const { EXIT, GuideError } = require('./contract');
const { capturables } = require('./source');
const { stepText } = require('./voice');
const { mapPage, structuralHash, MapCache } = require('./domap');
const { resolveTarget } = require('./resolve');
const { blur } = require('./censor');
const { openBrowser, resolveUrl, settle, navError } = require('./browser');

const PAD = 90;
const MIN_HEIGHT = 240;
const VALUE_ONLY = ['fill', 'select', 'check', 'upload'];
const BADGE = ['fill', 'select', 'check', 'upload', 'show'];
const ACTION_TIMEOUT = 5000;

const sha = (v) => crypto.createHash('sha1').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

/** Returns the fingerprint of a procedure's authored content, which decides whether it must be shot again. */
function sourceHash(proc) {
  const { module, kind, ...rest } = proc;
  return sha(rest);
}

/** Reads the document boxes of the given locators in the page, shadow roots included; a missing element gives null. */
async function boxesOf(page, cssList) {
  const [sx, sy] = await page.evaluate(() => [scrollX, scrollY]);
  const out = [];
  for (const css of cssList) {
    const b = css ? await page.locator(css).first().boundingBox({ timeout: 1000 }).catch(() => null) : null;
    out.push(b ? [Math.round(b.x + sx), Math.round(b.y + sy), Math.round(b.width), Math.round(b.height)] : null);
  }
  return out;
}

/** Fingerprints the guide settings that change a shot or its text: blur selectors and the voice. */
function settingsHash(guide, voice) {
  return sha({ mask: guide.mask, viewport: guide.viewport, templates: voice.templates, value: voice.value, no_value: voice.no_value });
}

/** Blurs the page and shoots the band that holds the group's targets as WebP, with one mark per step. */
async function shoot(page, cdp, entries, ctx) {
  await blur(page, { mask: ctx.guide.mask, typed: ctx.typed });
  const boxes = await boxesOf(page, entries.map((e) => e.css));
  const doc = await page.evaluate(() => {
    const h = document.querySelector('main h1, h1');
    const r = h && h.getBoundingClientRect();
    return [document.documentElement.scrollWidth, document.documentElement.scrollHeight, scrollY, r && r.height ? r.y + scrollY : null];
  });
  const width = Math.min(doc[0], ctx.guide.viewport.width);
  const present = boxes.filter(Boolean);
  let y0 = present.length ? Math.max(0, Math.min(...present.map((b) => b[1])) - PAD) : doc[2];
  let y1 = present.length ? Math.min(doc[1], Math.max(...present.map((b) => b[1] + b[3])) + PAD) : Math.min(doc[1], doc[2] + ctx.guide.viewport.height);
  if (doc[3] != null && doc[3] < y0 && y1 - doc[3] <= ctx.guide.viewport.height) y0 = Math.max(0, Math.round(doc[3]) - PAD);
  if (y1 - y0 < MIN_HEIGHT) { y1 = Math.min(doc[1], y0 + MIN_HEIGHT); y0 = Math.max(0, y1 - MIN_HEIGHT); }
  const clip = { x: 0, y: y0, width, height: y1 - y0, scale: 1 };
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 80, clip, captureBeyondViewport: true });
  const buffer = Buffer.from(data, 'base64');
  const marks = entries.map((e, i) => (boxes[i] ? {
    n: i + 1, kind: BADGE.includes(e.action) ? 'badge' : 'cursor',
    box: [boxes[i][0], boxes[i][1] - y0, boxes[i][2], boxes[i][3]],
  } : null)).filter(Boolean);
  return { buffer, box: [0, y0, width, y1 - y0], size: [width, y1 - y0], marks };
}

/** Returns a step value, reading env:NAME values from the environment so secrets never live in the guide. */
function valueOf(v) {
  const s = String(v ?? '');
  return s.startsWith('env:') ? process.env[s.slice(4)] ?? '' : s;
}

/** Performs one step on the page through the element the resolver picked. */
async function perform(page, base, step, css, guideDir) {
  const loc = css ? page.locator(css) : null;
  const o = { timeout: ACTION_TIMEOUT };
  switch (step.action) {
    case 'click': return loc.click(o);
    case 'fill': return loc.fill(valueOf(step.value), o);
    case 'select': return loc.selectOption({ label: step.value }, o).catch(() => loc.selectOption(step.value, o));
    case 'check': return loc.check(o);
    case 'upload': return loc.setInputFiles(path.resolve(guideDir, step.value), o);
    case 'hover': return loc.hover(o);
    case 'press': return page.keyboard.press(step.value);
    case 'goto': return page.goto(resolveUrl(base, step.value));
    default: return undefined;
  }
}

/** Opens a URL, reporting a blocked redirect with exit 2 and an unreachable app with exit 4. */
async function open(page, url) {
  try {
    await page.goto(url);
  } catch (e) {
    throw navError(page, url, e);
  }
  await settle(page);
}

/** Runs a procedure once against the app and returns its anyguide.steps/1 document and shot buffers. */
async function captureProcedure(b, proc, ctx) {
  const { page, cdp, base } = b;
  ctx.typed = proc.steps.filter((s) => VALUE_ONLY.includes(s.action) && s.value != null && !String(s.value).startsWith('env:')).map((s) => s.value);
  await open(page, resolveUrl(base, proc.start));
  const ignore = ctx.guide.ignore;
  let map = await mapPage(page, { ignore });
  ctx.maps.put(page.url(), map);
  const pages = [{ url: page.url(), hash: structuralHash(map) }];
  const shots = [];
  const out = [];
  let group = [];
  let pending = null;
  const commit = (shot) => {
    shots.push(shot);
    for (const e of group) e.shot = shots.length - 1;
    group = [];
    pending = null;
  };
  for (const [i, step] of proc.steps.entries()) {
    try {
      let resolved = null;
      if (!['goto', 'press'].includes(step.action)) resolved = resolveTarget(map, step.target, step.action);
      if (step.group && group.length) commit(await shoot(page, cdp, group, ctx));
      const entry = { ...step, css: resolved?.locator.css || null, label: resolved?.element?.name || step.target.name };
      out.push(entry);
      group.push(entry);
      if (step.action === 'show') continue;
      if (!VALUE_ONLY.includes(step.action)) pending = await shoot(page, cdp, group, ctx);
      const before = page.url();
      await perform(page, base, step, entry.css, ctx.guide.dir);
      await settle(page);
      if (step.action === 'goto') entry.label = await page.title();
      const next = await mapPage(page, { ignore });
      const changed = page.url() !== before || structuralHash(next) !== structuralHash(map);
      map = next;
      if (page.url() !== before) {
        ctx.maps.put(page.url(), map);
        if (!pages.some((p) => p.url === page.url())) pages.push({ url: page.url(), hash: structuralHash(map) });
      }
      if (changed) commit(pending || await shoot(page, cdp, group, ctx));
    } catch (e) {
      if (e instanceof GuideError && ['blur_failed', 'app_down', 'host_not_allowed'].includes(e.reason)) throw e;
      const err = e instanceof GuideError ? e : new GuideError('step_failed', e.message.split('\n')[0]);
      err.data = { ...err.data, step: i + 1 };
      throw err;
    }
  }
  if (group.length) commit(await shoot(page, cdp, group, ctx));
  return {
    doc: {
      schema: 'anyguide.steps/1', id: proc.id, kind: proc.kind, module: proc.module, title: proc.title, start: proc.start,
      source: sourceHash(proc), settings: ctx.settings, pages, at: new Date().toISOString(),
      shots: shots.map(({ box, size, marks }) => ({ box, size, marks })),
      steps: out.map((e) => ({
        action: e.action, target: e.target, value: e.value, label: e.label,
        text: stepText(e, ctx.voice, e.label), why: e.why, result: e.result, shot: e.shot,
      })),
    },
    buffers: shots.map((s) => s.buffer),
  };
}

/** Writes a captured procedure: shots get content-hashed names and replace the procedure's previous shots only now. */
function save(cacheDir, captured) {
  const shotsDir = path.join(cacheDir, 'shots');
  const stepsDir = path.join(cacheDir, 'steps');
  fs.mkdirSync(shotsDir, { recursive: true });
  fs.mkdirSync(stepsDir, { recursive: true });
  const { doc, buffers } = captured;
  const old = fs.readdirSync(shotsDir).filter((f) => f.startsWith(doc.id + '--'));
  doc.shots.forEach((s, i) => {
    s.file = `${doc.id}--${i + 1}-${sha(buffers[i]).slice(0, 8)}.webp`;
    fs.writeFileSync(path.join(shotsDir, s.file), buffers[i]);
  });
  const keep = new Set(doc.shots.map((s) => s.file));
  for (const f of old) if (!keep.has(f)) fs.rmSync(path.join(shotsDir, f), { force: true });
  const file = path.join(stepsDir, `${doc.id}.json`);
  fs.writeFileSync(file + '.tmp', JSON.stringify(doc, null, 1));
  fs.renameSync(file + '.tmp', file);
}

/** Reads a procedure's last steps document, or null. */
function readSteps(cacheDir, id) {
  try { return JSON.parse(fs.readFileSync(path.join(cacheDir, 'steps', `${id}.json`), 'utf8')); } catch (_) { return null; }
}

/** Tells whether a captured procedure still matches: same authored content and the same structure on every page it visited. */
async function unchanged(b, proc, doc, ctx) {
  if (!doc || doc.source !== sourceHash(proc) || doc.settings !== ctx.settings) return false;
  for (const p of doc.pages) {
    await open(b.page, p.url);
    const m = await mapPage(b.page, { ignore: ctx.guide.ignore });
    ctx.maps.put(p.url, m);
    if (structuralHash(m) !== p.hash) return false;
  }
  return true;
}

/** Runs the guide's reset command, if any, from the guide folder. */
function reset(guide) {
  if (!guide.reset) return;
  try {
    cp.execSync(guide.reset, { cwd: guide.dir, stdio: 'ignore', timeout: 60000 });
  } catch (e) {
    throw new GuideError('reset_failed', `reset command failed: ${e.message.split('\n')[0]}`);
  }
}

/** Captures every procedure of the guide (or those in only) in one browser, skipping those whose content and screens did not change. */
async function captureGuide(guide, { only, fresh, cacheDir, voice }) {
  const list = capturables(guide).filter((p) => !only || only.includes(p.id));
  const result = { captured: [], skipped: [], failed: [], shots: 0 };
  const b = await openBrowser(guide);
  b.cdp = await b.context.newCDPSession(b.page);
  const ctx = { guide, voice, maps: new MapCache(cacheDir), settings: settingsHash(guide, voice) };
  try {
    for (const proc of list) {
      if (!fresh && await unchanged(b, proc, readSteps(cacheDir, proc.id), ctx)) { result.skipped.push(proc.id); continue; }
      try {
        reset(guide);
        const captured = await captureProcedure(b, proc, ctx);
        save(cacheDir, captured);
        result.captured.push(proc.id);
        result.shots += captured.doc.shots.length;
      } catch (e) {
        if (!(e instanceof GuideError) || ['blur_failed', 'app_down', 'host_not_allowed'].includes(e.reason)) throw e;
        result.failed.push({ id: proc.id, reason: e.reason, message: e.message, ...e.data });
      }
    }
  } finally {
    await b.close();
  }
  return result;
}

module.exports = { captureGuide, captureProcedure, readSteps, sourceHash, settingsHash, unchanged, valueOf, perform, open };
