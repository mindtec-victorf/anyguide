'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { blockType } = require('./source');
const { readSteps } = require('./capture');
const { esc, inline, procedureBody, blockHtml, chips, ICONS } = require('./render');
const { playwright } = require('./runtime');

const ASSETS = path.join(__dirname, '..', '..', 'assets');

/** Builds the print view of the whole guide: cover, linked contents and every module with its procedures, images loaded eagerly. */
function printHtml(ctx) {
  const L = ctx.labels;
  const g = ctx.guide;
  const date = new Date().toISOString().slice(0, 10);
  const contents = g.modules.map((m) => `<a href="#m-${esc(m.id)}">${esc(m.title)}</a>${ctx.procs[m.id].map((p) => `<a class="l2" href="#${esc(p.id)}">${esc(p.title)}</a>`).join('')}`).join('');
  const modules = g.modules.map((m) => {
    const procs = ctx.procs[m.id].map((p) => `<section class="ug-procedure" id="${esc(p.id)}"><h2>${esc(p.title)}</h2>${p.summary ? `<p class="ug-lead">${inline(p.summary)}</p>` : ''}${chips(p, ctx)}${procedureBody(p, readSteps(ctx.cacheDir, p.id), ctx, '')}${p.result ? `<div class="ug-result">${ICONS.check}<div><b>${esc(L.result)}</b> ${inline(p.result)}</div></div>` : ''}</section>`).join('');
    const blocks = m.blocks.map((b, i) => (blockType(b) === 'procedure' ? '' : blockHtml(b, i, m, ctx, ''))).join('');
    return `<section class="ug-module" id="m-${esc(m.id)}"><h1>${esc(m.title)}</h1>${m.summary ? `<p class="ug-lead">${inline(m.summary)}</p>` : ''}${procs}${blocks}</section>`;
  }).join('');
  const html = `<!doctype html>
<html lang="${esc(ctx.voice.locale)}">
<head><meta charset="utf-8"><title>${esc(g.system.name)}</title>
<link rel="stylesheet" href="assets/theme/theme.css"><link rel="stylesheet" href="assets/guide.css"><link rel="stylesheet" href="assets/print.css"></head>
<body class="ug ug-print">
<section class="ug-cover">${ctx.logo ? `<img src="assets/theme/${ctx.logo}" alt="">` : ''}<h1>${esc(g.system.name)}</h1><p>${esc(L.home)}</p><p>${esc(L.updated)} ${date}</p>${g.system.url ? `<p><a href="${esc(g.system.url)}">${esc(g.system.url)}</a></p>` : ''}</section>
<section class="ug-contents"><h2>${esc(L.contents)}</h2>${contents}</section>
${modules}
</body></html>
`;
  return html.replace(/ loading="lazy"/g, '');
}

/** Writes print.html into the site and prints it to an A4 PDF with page numbers; returns the page count. */
async function renderPdf(ctx, siteDir, out) {
  fs.copyFileSync(path.join(ASSETS, 'print.css'), path.join(siteDir, 'assets', 'print.css'));
  const file = path.join(siteDir, 'print.html');
  fs.writeFileSync(file, printHtml(ctx));
  const browser = await playwright().chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.pdf({
      path: out, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font-size:8pt;color:#777;text-align:right;padding-right:15mm"><span class="pageNumber"></span></div>',
    });
  } finally {
    await browser.close();
  }
  return (fs.readFileSync(out, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
}

module.exports = { printHtml, renderPdf };
