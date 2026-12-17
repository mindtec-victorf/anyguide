'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const yaml = require('./bundled/js-yaml');
const { EXIT, GuideError } = require('./contract');
const { playwright } = require('./runtime');

const MIN_NODE = [22, 13];

const TEMPLATE = `system:
  name: My system
  base: http://localhost:8080
modules: []
`;

/** Resolves true when the URL answers below 500 within three seconds, without following redirects. */
function reachable(url) {
  return new Promise((resolve) => {
    let lib;
    try { lib = new URL(url).protocol === 'https:' ? https : http; } catch (_) { return resolve(false); }
    const req = lib.get(url, { timeout: 3000, rejectUnauthorized: false }, (res) => { res.resume(); resolve(res.statusCode < 500); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    return undefined;
  });
}

/** Checks Node, Playwright, the guide file and whether the app answers. */
async function doctor(ctx) {
  const [maj, min] = process.versions.node.split('.').map(Number);
  const checks = { node: maj > MIN_NODE[0] || (maj === MIN_NODE[0] && min >= MIN_NODE[1]) };
  try { playwright(); checks.playwright = true; } catch (_) { checks.playwright = false; }
  const file = path.join(ctx.configDir, 'guide.yaml');
  let base = null;
  if (fs.existsSync(file)) {
    try { base = (yaml.load(fs.readFileSync(file, 'utf8')) || {}).system?.base || null; checks.guide = true; } catch (_) { checks.guide = false; }
  }
  if (base) checks.app = await reachable(base);
  let exit = EXIT.OK;
  if (!checks.node || checks.guide === false) exit = EXIT.FAILED;
  else if (!checks.playwright) exit = EXIT.NO_PLAYWRIGHT;
  else if (checks.app === false) exit = EXIT.APP_DOWN;
  const text = Object.entries(checks).map(([k, v]) => `${v ? 'ok  ' : 'FAIL'} ${k}`).join('\n') + '\n';
  return { exit, result: { checks, base }, text };
}

/** Creates the guide folder with a starter guide.yaml and a .gitignore for the cache. */
async function init(ctx) {
  const file = path.join(ctx.configDir, 'guide.yaml');
  if (fs.existsSync(file)) throw new GuideError('exists', `${file} already exists`, EXIT.USAGE);
  fs.mkdirSync(ctx.configDir, { recursive: true });
  fs.writeFileSync(file, TEMPLATE);
  const ignore = path.join(ctx.configDir, '.gitignore');
  const current = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  if (!/^\.anyguide\/?$/m.test(current)) fs.writeFileSync(ignore, current + (current && !current.endsWith('\n') ? '\n' : '') + '.anyguide/\n');
  return { result: { guide: file }, text: `created ${file}\n` };
}

module.exports = { doctor, init, reachable };
