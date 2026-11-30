'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { playwright } = require('../../../skills/guide/scripts/lib/runtime');
const { createApp } = require('./acme-app');

const OUT = path.join(__dirname, '..', 'agent.gif');
const CLI = path.join(__dirname, '..', '..', '..', 'skills', 'guide', 'scripts', 'anyguide.js');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'anyguide-agent-'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const YAML = `title: Customers
blocks:
  - procedure:
      id: create-customer
      title: Create a customer
      start: /customers
      steps:
        - click: New customer
        - fill: { Name: Maria Souza, Email: maria@acme.com }
        - select: { Status: Active }
        - click: Save
      result: The customer appears in the list.
`;

/** Runs the CLI in the demo folder without blocking the demo app and resolves its output. */
function cli(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, ...args], { cwd: tmp });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => resolve({ code, out: out.trim() }));
  });
}

/** Builds the animated terminal page of an agent using AnyGuide, from the real outputs. */
function page(d) {
  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;background:#0d1117;color:#c9d1d9;font:14px/21px "DejaVu Sans Mono",Menlo,Consolas,monospace;height:100vh;overflow:hidden}
.bar{height:36px;background:#161b22;border-bottom:1px solid #21262d;display:flex;align-items:center;padding:0 14px;gap:8px;color:#8b949e;font:13px system-ui,sans-serif}
.d{width:11px;height:11px;border-radius:50%}#log{padding:14px 22px;height:calc(100vh - 36px);overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end}
.m{margin:6px 0}.u{color:#fff}.u i{color:#58a6ff;font-style:normal}.a{color:#e6edf3}.a i{color:#7ee787;font-style:normal}
.t{background:#161b22;border:1px solid #30363d;border-left:3px solid #d29922;border-radius:6px;padding:7px 11px;margin:6px 0;color:#e6edf3;font-size:13px}
.t b{color:#d29922;font-weight:600}.w{border-left-color:#a371f7}.w b{color:#a371f7}
.o{background:#010409;border:1px solid #21262d;border-radius:6px;padding:7px 11px;margin:6px 0;color:#8b949e;white-space:pre;font-size:13px;line-height:19px}
.k{color:#a5b4fc}.h{color:#7ee787}.o img{display:block;width:520px;border-radius:6px;border:1px solid #30363d;margin-top:4px}
.cur{display:inline-block;width:8px;height:15px;background:#c9d1d9;vertical-align:-2px}</style>
<div class="bar"><span class="d" style="background:#ff5f56"></span><span class="d" style="background:#ffbd2e"></span><span class="d" style="background:#27c93f"></span>&nbsp;AI agent &middot; AnyGuide skill</div>
<div id="log"></div><script>
const D=${JSON.stringify(d)};const L=document.getElementById('log');
const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const add=(c,h)=>{const e=document.createElement('div');e.className=c;e.innerHTML=h;L.appendChild(e);return e;};
async function type(e,pre,txt,ms){let s='';for(const ch of txt){s+=ch;e.innerHTML=pre+s+'<span class="cur"></span>';await w(ms);}e.innerHTML=pre+s;}
async function lines(c,ls,ms){const o=add(c,'');for(const l of ls){o.innerHTML+=l+'\\n';await w(ms);}return o;}
(async()=>{await w(500);
 await type(add('m u'),'<i>you &gt;</i> ',D.user,32);await w(600);
 await type(add('m a'),'<i>agent &gt;</i> ',D.say1,20);await w(300);
 await type(add('t'),'<b>Bash</b> ',D.map,14);await w(400);
 await lines('o',D.mapOut,90);await w(700);
 await type(add('m a'),'<i>agent &gt;</i> ',D.say2,20);await w(300);
 add('t w','<b>Write</b> userguide/customers.yaml');await lines('o',D.yaml,70);await w(700);
 await type(add('t'),'<b>Bash</b> ',D.build,14);await w(500);
 await lines('o',D.buildOut,250);await w(600);
 add('o','<img src="'+D.img+'">');await w(900);
 await type(add('m a'),'<i>agent &gt;</i> ',D.done,20);
})();</script>`;
}

/** Records the agent demo GIF against the styled demo CRM. */
async function main() {
  const app = createApp();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  try {
    fs.mkdirSync(path.join(tmp, 'userguide'));
    fs.writeFileSync(path.join(tmp, 'userguide', 'guide.yaml'), `system: { name: Acme CRM, base: '${base}' }\nmodules: [customers]\nviewport: { width: 960, height: 640 }\n`);
    const map = await cli(['map', '/customers/new']);
    if (map.code !== 0) throw new Error(map.out);
    fs.writeFileSync(path.join(tmp, 'userguide', 'customers.yaml'), YAML);
    const build = await cli(['build']);
    if (build.code !== 0) throw new Error(build.out);
    const browser = await playwright().chromium.launch();
    const shot = await browser.newPage({ viewport: { width: 1000, height: 660 }, deviceScaleFactor: 1 });
    await shot.goto('file://' + path.join(tmp, 'userguide', 'site', 'customers', 'create-customer.html'));
    await shot.evaluate(() => window.scrollTo(0, 440));
    const img = 'data:image/png;base64,' + (await shot.screenshot()).toString('base64');
    await shot.close();
    const hide = (s) => s.split(tmp).join('.');
    const html = path.join(tmp, 'agent.html');
    fs.writeFileSync(html, page({
      user: 'Write the help article for creating a customer.',
      say1: 'Reading the form first.',
      map: 'anyguide map /customers/new',
      mapOut: map.out.split('\n').map(hide).map(esc),
      say2: 'Writing the procedure as intent.',
      yaml: YAML.trim().split('\n').map(esc).map((l) => l.replace(/(click|fill|select)(?=:)/g, '<span class="k">$1</span>')),
      build: 'anyguide build',
      buildOut: build.out.split('\n').map(hide).map(esc).map((l) => `<span class="h">${l}</span>`),
      img,
      done: 'Done: the article, the help site and manual.pdf, personal data blurred.',
    }));
    const W = 900;
    const H = 640;
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: tmp, size: { width: W, height: H } } });
    const p = await ctx.newPage();
    await p.goto('file://' + html);
    await p.waitForTimeout(Number(process.env.DEMO_MS) || 21000);
    const video = p.video();
    await ctx.close();
    await browser.close();
    const webm = path.join(tmp, 'agent.webm');
    fs.renameSync(await video.path(), webm);
    const pal = path.join(tmp, 'pal.png');
    const vf = `fps=10,scale=${W}:-1:flags=lanczos`;
    execFileSync(FFMPEG, ['-y', '-i', webm, '-vf', `${vf},palettegen=max_colors=96`, pal], { stdio: 'ignore' });
    execFileSync(FFMPEG, ['-y', '-i', webm, '-i', pal, '-lavfi', `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5`, '-loop', '0', OUT], { stdio: 'ignore' });
    console.log(OUT, `${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
  } finally {
    app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
