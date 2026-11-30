'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const CLI = path.join(__dirname, '..', 'skills', 'guide', 'scripts', 'anyguide.js');

/** Creates an empty temporary directory removed when the process exits. */
function tmpdir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anyguide-'));
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

/** Runs the CLI and returns its exit code, stdout, stderr and the parsed JSON line when present. */
function run(args, opts = {}) {
  const r = cp.spawnSync(process.execPath, [CLI, ...args], { cwd: opts.cwd, encoding: 'utf8', env: { ...process.env, ANYGUIDE_HOME: opts.home || tmpdir(), ...opts.env }, timeout: opts.timeout || 120000 });
  let json = null;
  try { json = JSON.parse(r.stdout.trim().split('\n').pop()); } catch (_) { json = null; }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

/** Writes a guide folder from an object of file name to content. */
function writeGuide(dir, files) {
  const g = path.join(dir, 'userguide');
  fs.mkdirSync(g, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(g, name), content);
  return g;
}

module.exports = { CLI, tmpdir, run, writeGuide };
