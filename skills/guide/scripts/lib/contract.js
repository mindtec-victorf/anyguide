'use strict';

const COMMANDS = ['doctor', 'init', 'lint', 'map', 'build', 'check', 'record', 'import', 'import-legacy', 'place'];

const SCHEMA = Object.freeze(Object.fromEntries(COMMANDS.map((c) => [c, `anyguide.${c}/1`])));

const EXIT = Object.freeze({ OK: 0, FAILED: 1, USAGE: 2, NO_PLAYWRIGHT: 3, APP_DOWN: 4, BLUR_FAILED: 5, CHANGED: 6 });

class GuideError extends Error {
  constructor(reason, message, exit = EXIT.FAILED, data = {}) {
    super(message);
    this.reason = reason;
    this.exit = exit;
    this.data = data;
  }
}

/** Builds the JSON result of a command that finished. */
function success(command, fields) {
  return { schema: SCHEMA[command] || 'anyguide.help/1', ok: true, ...fields };
}

/** Builds the JSON result of a command that failed. */
function failure(command, err) {
  return { schema: SCHEMA[command] || 'anyguide.help/1', ok: false, reason: err.reason || 'unexpected', message: err.message, ...(err.data || {}) };
}

module.exports = { COMMANDS, SCHEMA, EXIT, GuideError, success, failure };
