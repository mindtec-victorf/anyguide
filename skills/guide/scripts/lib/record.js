'use strict';
const { openBrowser, resolveUrl, settle } = require('./browser');
const { inPageMap } = require('./domap');
const { humanize, authored, appendProcedure } = require('./author');
const { ID } = require('./source');
const { EXIT, GuideError } = require('./contract');

/** Builds the script injected in every page of a recording: it reports clicks and changes by accessible name. */
function recorderScript() {
  return `window.__anyguideMap = ${inPageMap.toString()};
(() => {
  const SEL = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=combobox],[role=switch],[onclick]';
  const send = (action, el, value) => {
    const i = window.__anyguideMap([], el).elements[0] || {};
    window.__anyguideRecord({ action, name: i.name || '', css: i.css || '', value });
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest(SEL);
    if (!el) return;
    const type = (el.type || '').toLowerCase();
    if ((el.tagName === 'INPUT' && !['submit', 'button', 'reset', 'image'].includes(type)) || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
    send('click', el);
  }, true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    const type = (el.type || '').toLowerCase();
    if (el.tagName === 'SELECT') send('select', el, (el.options[el.selectedIndex] || {}).text.trim());
    else if (type === 'checkbox' || type === 'radio') { if (el.checked) send('check', el); }
    else if (type === 'file') send('upload', el, el.files[0] ? el.files[0].name : '');
  }, true);
  document.addEventListener('input', (e) => {
    const el = e.target;
    const type = (el.type || '').toLowerCase();
    const secret = type === 'password' || /one-time-code|cc-|password/.test(el.autocomplete || '');
    if ((el.tagName === 'INPUT' && !['checkbox', 'radio', 'file'].includes(type)) || el.tagName === 'TEXTAREA') send('fill', el, secret ? 'env:ANYGUIDE_SECRET' : el.value);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) window.__anyguideDone(); }, true);
})();`;
}

/** Opens the start page in a browser window, records what the person does until the window closes or Ctrl+Enter, and appends the procedure to the module. */
async function record(id, start, guide, { headless = false, module, drive } = {}) {
  if (!ID.test(String(id))) throw new GuideError('usage', `id "${id}" must be letters, digits, - or _`, EXIT.USAGE);
  const b = await openBrowser(guide, { headless });
  const events = [];
  let done;
  const finished = new Promise((r) => { done = r; });
  await b.context.exposeBinding('__anyguideRecord', (_src, ev) => { events.push(ev); });
  await b.context.exposeBinding('__anyguideDone', () => done());
  await b.context.addInitScript({ content: recorderScript() });
  b.page.on('close', () => done());
  try {
    await b.page.goto(resolveUrl(b.base, start));
    await settle(b.page);
    if (drive) {
      await drive(b.page);
      await b.page.waitForTimeout(200);
    } else {
      await finished;
    }
  } finally {
    await b.close().catch(() => {});
  }
  const steps = authored(events.map((e) => ({ action: e.action, target: e.name ? { name: e.name } : { css: e.css }, value: e.value })));
  appendProcedure(guide.dir, module || guide.modules[0]?.id || 'guide', { id, title: humanize(id), start, steps });
  return steps;
}

module.exports = { record };
