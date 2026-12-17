'use strict';
const fs = require('fs');
const net = require('net');
const path = require('path');
const { EXIT, GuideError } = require('./contract');
const { playwright } = require('./runtime');

const BLOCKED = new WeakMap();

const PRIVATE = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./];

/** Tells whether a host name is localhost, a *.localhost name, a private IPv4 literal or ::1. */
function isLocalHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (net.isIP(h) === 4) return PRIVATE.some((re) => re.test(h));
  return net.isIP(h) === 6 && h === '::1';
}

/** Returns the guide's base URL after checking it is a local address. */
function localBase(guide) {
  if (!guide.system.base) throw new GuideError('no_base', 'guide.yaml needs system.base', EXIT.USAGE);
  let u;
  try { u = new URL(guide.system.base); } catch (_) { throw new GuideError('no_base', `invalid system.base: ${guide.system.base}`, EXIT.USAGE); }
  if (!isLocalHost(u.hostname)) throw new GuideError('host_not_allowed', `capture runs only against local addresses, not ${u.hostname}`, EXIT.USAGE);
  return u;
}

/** Resolves a path or URL against the base and refuses anything that leaves its origin. */
function resolveUrl(base, value) {
  const u = new URL(value, base);
  if (u.origin !== base.origin) throw new GuideError('host_not_allowed', `${u.href} leaves ${base.origin}`, EXIT.USAGE);
  return u.href;
}

/** Opens one headless browser for the guide: local base only, its session, its viewport, navigation kept on the base origin, and local network access granted to the base origin alone, where the browser knows that permission, so a document served through the route still reaches its own WebSocket. */
async function openBrowser(guide, opts = {}) {
  const base = localBase(guide);
  const browser = await playwright().chromium.launch({ headless: opts.headless !== false });
  const state = guide.storageState ? path.resolve(guide.dir, guide.storageState) : null;
  const context = await browser.newContext({
    viewport: guide.viewport, deviceScaleFactor: 1, reducedMotion: 'reduce',
    storageState: state && fs.existsSync(state) ? state : undefined,
  });
  await context.grantPermissions(['local-network-access'], { origin: base.origin }).catch(() => {});
  const blocked = [];
  await context.route('**/*', async (route) => {
    const req = route.request();
    if (req.resourceType() === 'media') return route.abort();
    if (!req.isNavigationRequest() || req.frame().parentFrame()) return route.continue();
    let url;
    try { url = new URL(req.url()); } catch (_) { return route.abort(); }
    if (url.origin !== base.origin) { blocked.push(url.href); return route.abort('blockedbyclient'); }
    let res;
    try { res = await route.fetch({ maxRedirects: 0 }); } catch (_) { return route.abort('connectionrefused'); }
    const loc = res.status() >= 300 && res.status() < 400 && res.headers().location;
    if (loc && new URL(loc, url).origin !== base.origin) { blocked.push(new URL(loc, url).href); return route.abort('blockedbyclient'); }
    return route.fulfill({ response: res });
  });
  const page = await context.newPage();
  BLOCKED.set(page, blocked);
  return { browser, context, page, base, close: () => browser.close() };
}

/** Waits until the page is loaded, the network is quiet for a moment and fonts are ready. */
async function settle(page) {
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await page.waitForTimeout(150);
}

/** Explains a failed navigation: a blocked hop off the base origin is exit 2, anything else means the app is down. */
function navError(page, url, e) {
  const hops = BLOCKED.get(page) || [];
  if (hops.length) return new GuideError('host_not_allowed', `${url} leads to ${hops[hops.length - 1]}, outside the base origin`, EXIT.USAGE);
  return new GuideError('app_down', `cannot open ${url}: ${e.message.split('\n')[0]}`, EXIT.APP_DOWN);
}

module.exports = { isLocalHost, localBase, resolveUrl, openBrowser, settle, navError };
