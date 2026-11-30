'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');
const { playwright } = require('../../../skills/guide/scripts/lib/runtime');
const { createApp } = require('./acme-app');
const { blur } = require('../../../skills/guide/scripts/lib/censor');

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
  await privacyImage(browser, `http://127.0.0.1:${app.address().port}/customers`);
  await howImage(browser, base);
  await browser.close();
  srv.close();
  app.close();
}

const CARD = `*{box-sizing:border-box}body{margin:0;font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;background:linear-gradient(135deg,#eef2ff,#ecfeff)}
.wrap{padding:44px 48px}h2{margin:0 0 6px;font-size:30px;letter-spacing:-.02em}p.sub{margin:0 0 30px;color:#475569;font-size:17px}
.tag{display:inline-block;padding:4px 12px;border-radius:999px;font-weight:700;font-size:13px;margin-bottom:10px}
.frame{background:#fff;border-radius:16px;padding:12px;box-shadow:0 20px 50px #0f172a22}.frame img{display:block;width:100%;border-radius:8px}`;

/** Renders an HTML card at a fixed size and saves it as a PNG in the media folder. */
async function card(browser, html, file, width) {
  const page = await browser.newPage({ viewport: { width, height: 400 }, deviceScaleFactor: 2 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(MEDIA, file), fullPage: true });
  await page.close();
  console.log(path.join(MEDIA, file));
}

/** Shoots the same screen raw and as AnyGuide blurs it, side by side. */
async function privacyImage(browser, url) {
  const page = await browser.newPage({ viewport: { width: 960, height: 420 } });
  await page.goto(url);
  const raw = (await page.screenshot()).toString('base64');
  await blur(page, { mask: [], typed: [] });
  const safe = (await page.screenshot()).toString('base64');
  await page.close();
  const html = `<!doctype html><meta charset="utf-8"><style>${CARD}
.cols{display:grid;grid-template-columns:1fr 64px 1fr;align-items:center}.arrow{font-size:40px;color:#4f46e5;text-align:center;font-weight:800}
.raw .tag{background:#fee2e2;color:#991b1b}.safe .tag{background:#dcfce7;color:#166534}
ul{display:flex;flex-wrap:wrap;gap:10px;list-style:none;padding:0;margin:28px 0 0}li{background:#fff;border:1px solid #c7d2fe;border-radius:999px;padding:6px 14px;font-weight:600;color:#3730a3;font-size:14px}</style>
<div class="wrap"><h2>Personal data never reaches the guide</h2><p class="sub">Every screenshot is blurred in the page before it is taken. Values the guide types itself stay readable.</p>
<div class="cols"><div class="raw"><span class="tag">Your app</span><div class="frame"><img src="data:image/png;base64,${raw}"></div></div><div class="arrow">&#8594;</div>
<div class="safe"><span class="tag">In the guide</span><div class="frame"><img src="data:image/png;base64,${safe}"></div></div></div>
<ul><li>E-mails</li><li>CPF / CNPJ</li><li>Phone numbers</li><li>Card numbers</li><li>Names in name columns</li><li>The signed-in user</li><li>Your own selectors</li></ul></div>`;
  await card(browser, html, 'privacy.png', 1400);
}

/** Shows the three stages: intent written by the agent, the marked screenshot of one run, the help center and PDF. */
async function howImage(browser, base) {
  const fig = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  await fig.goto(base + 'customers/create-customer.html');
  const shotData = (await fig.locator('figure.ug-shot').nth(1).screenshot()).toString('base64');
  await fig.close();
  const article = fs.readFileSync(path.join(MEDIA, 'article.png')).toString('base64');
  const yaml = ['- procedure:', '    id: create-customer', '    title: Create a customer', '    start: /customers', '    steps:', '      - click: New customer',
    '      - fill: { Name: Maria Souza,', '                Email: maria@acme.com }', '      - select: { Status: Active }', '      - click: Save']
    .map((l) => esc(l).replace(/(click|fill|select)(?=:)/g, '<b>$1</b>')).join('\n');
  const html = `<!doctype html><meta charset="utf-8"><style>${CARD}
.steps{display:grid;grid-template-columns:1fr 1.25fr 1fr;gap:26px;align-items:start}.n{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#4f46e5;color:#fff;font-weight:800;margin-right:10px}
h3{display:flex;align-items:center;margin:0 0 6px;font-size:20px}.d{color:#475569;margin:0 0 14px;font-size:15px;min-height:46px}
pre{margin:0;background:#0f172a;color:#cbd5e1;border-radius:14px;padding:18px;font:14px/1.6 "DejaVu Sans Mono",Menlo,Consolas,monospace;box-shadow:0 20px 50px #0f172a33}pre b{color:#a5b4fc;font-weight:700}
.thumb{height:360px;overflow:hidden}.pdf{display:inline-block;margin-top:12px;background:#fff;border-radius:10px;padding:8px 14px;font-weight:700;color:#b91c1c;box-shadow:0 6px 18px #0f172a18}</style>
<div class="wrap"><h2>How a guide is made</h2><p class="sub">The agent writes intent. AnyGuide does the rest, once, against your local app.</p><div class="steps">
<div><h3><span class="n">1</span>Write intent</h3><p class="d">Targets are the names on screen. No selectors, no prose.</p><pre>${yaml}</pre></div>
<div><h3><span class="n">2</span>Run it once</h3><p class="d">One headless browser. Fields numbered, the click marked, one shot per screen state.</p><img src="data:image/png;base64,${shotData}" style="display:block;width:100%;border-radius:16px;box-shadow:0 20px 50px #0f172a22"></div>
<div><h3><span class="n">3</span>Publish</h3><p class="d">Sentences from the voice file. A static help center and an A4 PDF.</p><div class="frame thumb"><img src="data:image/png;base64,${article}"></div><span class="pdf">PDF &#8681; manual.pdf</span></div>
</div></div>`;
  await card(browser, html, 'how.png', 1400);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

main();
