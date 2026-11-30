'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');
const { playwright } = require('../../../skills/guide/scripts/lib/runtime');
const { createApp } = require('./acme-app');

const MEDIA = path.join(__dirname, '..');
const CLI = path.join(__dirname, '..', '..', '..', 'skills', 'guide', 'scripts', 'anyguide.js');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'anyguide-media-'));

const MODULE = `title: Customers
summary: Register the people and companies the team sells to.
blocks:
  - procedure:
      id: create-customer
      title: Create a customer
      summary: Add a person or company to the customer base.
      start: /customers
      featured: true
      minutes: 2
      steps:
        - click: New customer
        - fill: { Name: Maria Souza, Email: maria@acme.com }
        - select: { Status: Active }
        - click: Save
          why: The customer is listed right away.
      result: The customer appears in the list.
  - screen:
      id: customer-form
      title: The customer form
      route: /customers/new
      callouts:
        - { target: Phone, text: Only digits; the mask adds the brackets and the dash. }
        - { target: Status, text: Inactive customers leave the lists but keep their history. }
  - fields: { route: /customers/new }
  - concept: { id: customer, title: What a customer is, definition: A person or company the team sells to., related: [create-customer] }
  - faq: { items: [{ q: Can I delete a customer?, a: No. Set the status to **Inactive** instead. }] }
  - changelog: { entries: [{ version: '1.1', date: '2026-11-30', changes: [Phone mask on the customer form.] }] }
`;

/** Runs the CLI without blocking the demo app that lives in this process. */
function cli(args, cwd) {
  return new Promise((resolve) => spawn(process.execPath, [CLI, ...args], { cwd, stdio: 'inherit' }).on('close', resolve));
}

/** Serves a folder over HTTP so the site search works while recording. */
function serve(dir) {
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf' };
  const srv = http.createServer((req, res) => {
    let f = path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (f.endsWith('/')) f += 'index.html';
    fs.readFile(f, (e, b) => { res.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(e ? '' : b); });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

/** Converts a recorded video into a looping GIF with its own palette. */
function toGif(webm, gif, width, fps) {
  const pal = path.join(tmp, 'pal.png');
  const vf = `fps=${fps},scale=${width}:-1:flags=lanczos`;
  execFileSync(FFMPEG, ['-y', '-i', webm, '-vf', `${vf},palettegen=max_colors=96`, pal], { stdio: 'ignore' });
  execFileSync(FFMPEG, ['-y', '-i', webm, '-i', pal, '-lavfi', `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5`, '-loop', '0', gif], { stdio: 'ignore' });
  console.log(gif, `${(fs.statSync(gif).size / 1024).toFixed(0)} KB`);
}

/** Builds the demo guide and records the README media: a tour GIF and an article screenshot. */
async function main() {
  const app = createApp();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const g = path.join(tmp, 'userguide');
  fs.mkdirSync(g);
  fs.writeFileSync(path.join(g, 'guide.yaml'), `system: { name: Acme CRM, base: 'http://127.0.0.1:${app.address().port}' }\nmodules: [customers]\nviewport: { width: 960, height: 640 }\n`);
  fs.writeFileSync(path.join(g, 'customers.yaml'), MODULE);
  await cli(['build', '--config', g], tmp);
  const srv = await serve(path.join(g, 'site'));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await playwright().chromium.launch();
  const viewport = { width: 1100, height: 720 };
  const ctx = await browser.newContext({ viewport, recordVideo: { dir: tmp, size: viewport } });
  const page = await ctx.newPage();
  await page.goto(base + 'index.html');
  await page.waitForTimeout(1200);
  const search = page.locator('.ug-search-hero input');
  await search.click();
  await search.pressSequentially('create', { delay: 110 });
  await page.waitForTimeout(1300);
  await page.locator('.ug-results a').first().click();
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  for (let y = 0; y < 1900; y += 14) { await page.mouse.wheel(0, 14); await page.waitForTimeout(16); }
  await page.waitForTimeout(1600);
  await page.goto(base + 'customers/index.html');
  await page.waitForTimeout(800);
  for (let y = 0; y < 1300; y += 14) { await page.mouse.wheel(0, 14); await page.waitForTimeout(16); }
  await page.waitForTimeout(1800);
  const video = page.video();
  await ctx.close();
  const webm = path.join(tmp, 'tour.webm');
  fs.renameSync(await video.path(), webm);
  toGif(webm, path.join(MEDIA, 'tour.gif'), 1000, 12);
  const shot = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await shot.goto(base + 'customers/create-customer.html');
  await shot.waitForTimeout(500);
  await shot.screenshot({ path: path.join(MEDIA, 'article.png'), fullPage: true });
  await browser.close();
  srv.close();
  app.close();
}

main();
