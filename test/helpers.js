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

/** Runs the CLI without blocking the test process and resolves its exit code, stdout, stderr and parsed JSON line. */
function run(args, opts = {}) {
  return new Promise((resolve) => {
    const child = cp.spawn(process.execPath, [CLI, ...args], { cwd: opts.cwd, env: { ...process.env, ANYGUIDE_HOME: opts.home || tmpdir(), ...opts.env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    if (opts.input != null) child.stdin.end(opts.input);
    child.on('close', (code) => {
      let json = null;
      try { json = JSON.parse(stdout.trim().split('\n').pop()); } catch (_) { json = null; }
      resolve({ code, stdout, stderr, json });
    });
  });
}

/** Writes a guide folder from an object of file name to content. */
function writeGuide(dir, files) {
  const g = path.join(dir, 'userguide');
  fs.mkdirSync(g, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(g, name), content);
  return g;
}

module.exports = { CLI, tmpdir, run, writeGuide };
