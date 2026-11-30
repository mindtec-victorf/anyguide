'use strict';
const { EXIT } = require('./contract');
const { loadGuide } = require('./source');
const { loadVoice } = require('./voice');
const { lint: lintGuide } = require('./lint');

/** Lints the guide; exits 1 when any issue is an error. */
async function lint(ctx) {
  const guide = loadGuide(ctx.configDir);
  const issues = lintGuide(guide, loadVoice(guide.voice));
  const errors = issues.filter((i) => i.level === 'error').length;
  const text = issues.map((i) => `${i.level === 'error' ? 'error' : 'warn '} ${i.module}${i.id ? '#' + i.id : ''} ${i.rule}: ${i.message}`).join('\n');
  return { exit: errors ? EXIT.FAILED : EXIT.OK, result: { errors, warnings: issues.length - errors, issues }, text: (text || 'lint ok') + '\n' };
}

module.exports = { lint };
