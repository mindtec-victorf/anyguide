'use strict';
const fs = require('fs');
const path = require('path');
const { EXIT, GuideError } = require('./contract');

const DEFAULT = path.join(__dirname, '..', '..', 'voices', 'neutral-en.json');

/** Loads a voice file over the neutral English voice, so a voice only lists what it changes. */
function loadVoice(file) {
  const base = JSON.parse(fs.readFileSync(DEFAULT, 'utf8'));
  if (!file) return base;
  let own;
  try { own = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new GuideError('bad_voice', `cannot read voice ${file}: ${e.message}`, EXIT.USAGE); }
  return { ...base, ...own, templates: { ...base.templates, ...own.templates }, labels: { ...base.labels, ...own.labels } };
}

/** Writes the sentence of one step from the voice templates, keeping the label in the screen's own language. */
function stepText(step, voice, label) {
  if (step.text) return step.text;
  const tpl = voice.templates[step.action] || '{label}';
  const name = label || step.target?.name || step.target?.css || '';
  const value = step.say || (step.value != null && !String(step.value).startsWith('env:') && step.action !== 'goto' && step.action !== 'press'
    ? voice.value.replace('{value}', step.value) : voice.no_value);
  return tpl.replace('{label}', name).replace('{value}', value);
}

module.exports = { loadVoice, stepText };
