'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const { GuideError, EXIT } = require('./contract');

let pw = null;

/** Returns the tool's own state directory. */
function HOME() {
  return process.env.ANYGUIDE_HOME || path.join(os.homedir(), '.anyguide');
}

function runtimeFile() {
  return path.join(HOME(), 'runtime.json');
}

function cachedDir() {
  try { return JSON.parse(fs.readFileSync(runtimeFile(), 'utf8')).playwright || null; } catch (_) { return null; }
}

function globalDir() {
  try {
    const o = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' };
    const root = cp.execFileSync('npm', ['root', '-g'], o).trim();
    return root ? path.join(root, 'playwright') : null;
  } catch (_) {
    return null;
  }
}

function remember(dir) {
  try {
    fs.mkdirSync(HOME(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(runtimeFile(), JSON.stringify({ playwright: dir }));
  } catch (_) {
    return;
  }
}

/** Loads Playwright, resolving its location once and remembering it for the next runs. */
function playwright() {
  if (pw) return pw;
  const cached = cachedDir();
  if (cached) {
    try { pw = require(cached); return pw; } catch (_) { pw = null; }
  }
  for (const next of [() => 'playwright', () => process.env.ANYGUIDE_PLAYWRIGHT_DIR, globalDir]) {
    const candidate = next();
    if (!candidate) continue;
    try {
      pw = require(candidate);
      remember(path.dirname(require.resolve(path.join(candidate, 'package.json'))));
      return pw;
    } catch (_) {
      pw = null;
    }
  }
  throw new GuideError('no_playwright', 'Playwright not found. Install it: npm i -g playwright && npx playwright install --only-shell chromium', EXIT.NO_PLAYWRIGHT);
}

module.exports = { HOME, playwright };
