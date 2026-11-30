#!/usr/bin/env node
'use strict';
const path = require('path');
const { parseArgs } = require('util');
const { COMMANDS, EXIT, GuideError, success, failure } = require('./lib/contract');

const VERSION = require('../../../package.json').version;

const HELP = `anyguide ${VERSION} — illustrated user manuals of any web system

Usage:
  anyguide init                       create userguide/guide.yaml
  anyguide map <url|path>             list the screen's elements by role and accessible name
  anyguide lint                       check structure and voice
  anyguide build [--only id,id]       capture, then write userguide/site/ and userguide/manual.pdf
  anyguide check                      tell which procedures' screens changed since the last build
  anyguide record <id> --start <path> [--module m]   record a procedure in a browser window
  anyguide import <steps.json> [--module m]          add a procedure from an anyguide.steps/1 file
  anyguide import-legacy <modules-dir>               convert devkit user-guide 0.6 modules
  anyguide place [--stack s] [--route /help]         print how to host or embed the site
  anyguide doctor                     check Node, Playwright, the guide and the app

Options:
  --config <dir>   guide folder (default ./userguide)
  --json           one JSON line on stdout; stderr stays empty

Exit codes: 0 ok · 1 failed · 2 usage · 3 Playwright missing · 4 app down · 5 blur failed · 6 screens changed
`;

const HANDLERS = {
  doctor: () => require('./lib/doctor').doctor,
  init: () => require('./lib/doctor').init,
  lint: () => require('./lib/commands').lint,
  map: () => require('./lib/commands').map,
  build: () => require('./lib/commands').build,
  check: () => require('./lib/commands').check,
  record: () => require('./lib/commands').record,
  import: () => require('./lib/commands').importCmd,
  'import-legacy': () => require('./lib/commands').importLegacy,
  place: () => require('./lib/commands').place,
};

function parse(argv) {
  try {
    return parseArgs({
      args: argv, allowPositionals: true, strict: true,
      options: {
        json: { type: 'boolean' }, config: { type: 'string' }, only: { type: 'string' }, start: { type: 'string' },
        module: { type: 'string' }, stack: { type: 'string' }, route: { type: 'string' }, headless: { type: 'boolean' }, fresh: { type: 'boolean' }, 'no-site': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
      },
    });
  } catch (e) {
    throw new GuideError('usage', e.message, EXIT.USAGE);
  }
}

async function main(argv) {
  const json = argv.includes('--json');
  let command = argv.find((a) => !a.startsWith('-')) || 'help';
  let code = EXIT.OK;
  let out;
  let text = '';
  try {
    const { values, positionals } = parse(argv);
    if (values.version) { process.stdout.write(VERSION + '\n'); return EXIT.OK; }
    command = positionals[0] || 'help';
    if (values.help || command === 'help') { process.stdout.write(HELP); return EXIT.OK; }
    if (!COMMANDS.includes(command)) throw new GuideError('usage', `unknown command: ${command}`, EXIT.USAGE);
    const ctx = { values, args: positionals.slice(1), cwd: process.cwd(), configDir: path.resolve(values.config || 'userguide') };
    const r = await HANDLERS[command]()(ctx);
    code = r.exit ?? EXIT.OK;
    out = success(command, r.result);
    out.ok = code === EXIT.OK;
    text = r.text || '';
  } catch (e) {
    if (!(e instanceof GuideError)) e = new GuideError('unexpected', e.stack || String(e));
    code = e.exit;
    out = failure(command, e);
    text = `error: ${e.message}\n`;
  }
  if (json) process.stdout.write(JSON.stringify(out) + '\n');
  else if (code === EXIT.OK) process.stdout.write(text);
  else process.stderr.write(text);
  return code;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
