'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { renderSite } = require('../skills/guide/scripts/lib/render');
const { loadGuide } = require('../skills/guide/scripts/lib/source');
const { loadVoice } = require('../skills/guide/scripts/lib/voice');
const { MapCache } = require('../skills/guide/scripts/lib/domap');
const { tmpdir, writeGuide } = require('./helpers');

const MODULE = `title: Customers <b>
summary: Keep the **customer** base up to date.
blocks:
  - concept: { id: customer, title: What a customer is, definition: A person the team sells to. }
  - procedure:
      id: create-customer
      title: Create a customer
      start: /customers
      featured: true
      minutes: 2
      steps:
        - click: New customer
        - fill: { Name: Maria Souza }
        - click: Save
      result: The customer appears in the list.
  - procedure:
      id: export
      title: Export customers
      start: /customers
      steps:
        - click: Export
  - fields: { route: /customers/new }
  - faq: { items: [{ q: Can I delete one?, a: No. }] }
  - changelog: { entries: [{ version: '1.1', date: '2026-11-01', changes: [Export added.] }] }
`;

function fixture(themeCss) {
  const dir = tmpdir();
  const cfg = writeGuide(dir, { 'guide.yaml': "system: { name: Acme CRM, base: 'http://127.0.0.1:8080' }\nmodules: [customers]\n", 'customers.yaml': MODULE });
  const cache = path.join(cfg, '.anyguide');
  fs.mkdirSync(path.join(cache, 'steps'), { recursive: true });
  fs.mkdirSync(path.join(cache, 'shots'), { recursive: true });
  for (const f of ['create-customer--1-aa.webp', 'create-customer--2-bb.webp']) fs.writeFileSync(path.join(cache, 'shots', f), 'RIFF0000WEBP');
  fs.writeFileSync(path.join(cache, 'steps', 'create-customer.json'), JSON.stringify({
    schema: 'anyguide.steps/1', id: 'create-customer', kind: 'procedure', module: 'customers',
    shots: [
      { file: 'create-customer--1-aa.webp', size: [1280, 300], marks: [{ n: 1, kind: 'cursor', box: [16, 100, 100, 20] }] },
      { file: 'create-customer--2-bb.webp', size: [1280, 400], marks: [{ n: 1, kind: 'badge', box: [60, 80, 180, 22] }, { n: 2, kind: 'cursor', box: [16, 200, 50, 24] }] },
    ],
    steps: [
      { action: 'click', text: 'Click **New customer**.', shot: 0 },
      { action: 'fill', text: 'In **Name**, type **Maria Souza**.', shot: 1, why: 'The name shows on invoices.' },
      { action: 'click', text: 'Click **Save**.', shot: 1 },
    ],
  }));
  new MapCache(cache).put('http://127.0.0.1:8080/customers/new', { url: 'x', title: 'New', elements: [
    { role: 'textbox', name: 'Name', required: true, visible: true }, { role: 'textbox', name: 'Email', visible: true, type: 'email' }] });
  let theme = null;
  if (themeCss) {
    theme = path.join(dir, 'theme');
    fs.mkdirSync(path.join(theme, 'fonts'), { recursive: true });
    fs.writeFileSync(path.join(theme, 'theme.css'), themeCss);
    fs.writeFileSync(path.join(theme, 'fonts', 'brand.woff2'), 'font');
    fs.writeFileSync(path.join(theme, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  }
  const guide = loadGuide(cfg);
  guide.theme = theme;
  const out = path.join(cfg, 'site');
  const r = renderSite(guide, { cacheDir: cache, voice: loadVoice(), out });
  const pages = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.html') && pages.push(path.join(d, e.name))));
  walk(out);
  return { out, r, pages, read: (p) => fs.readFileSync(path.join(out, p), 'utf8') };
}

test('writes one page per module and per procedure', () => {
  const f = fixture();
  for (const p of ['index.html', 'customers/index.html', 'customers/create-customer.html', 'customers/export.html']) assert.ok(fs.existsSync(path.join(f.out, p)), p);
  assert.equal(f.r.pages, 4);
});

test('assets are linked relatively from every depth', () => {
  const f = fixture();
  assert.match(f.read('index.html'), /href="assets\/guide\.css"/);
  assert.match(f.read('customers/create-customer.html'), /href="\.\.\/assets\/guide\.css"/);
});

test('every image is lazy, sized and present on disk', () => {
  const f = fixture();
  for (const page of f.pages) {
    const html = fs.readFileSync(page, 'utf8');
    for (const tag of html.match(/<img [^>]*>/g) || []) {
      assert.match(tag, /loading="lazy"/);
      assert.match(tag, /width="\d+"/);
      assert.match(tag, /height="\d+"/);
      const src = tag.match(/src="([^"]+)"/)[1];
      assert.ok(fs.existsSync(path.resolve(path.dirname(page), src)), src);
    }
  }
});

test('the article shows each shot with its steps and marks placed in percent', () => {
  const html = fixture().read('customers/create-customer.html');
  assert.equal((html.match(/<figure/g) || []).length, 2);
  assert.match(html, /In <b>Name<\/b>, type <b>Maria Souza<\/b>\./);
  assert.match(html, /The name shows on invoices\./);
  assert.match(html, /class="ug-mark" style="left:[\d.]+%;top:[\d.]+%"/);
  assert.match(html, /class="ug-mark" style="left:18\.75%;top:20%"/);
  assert.match(html, /class="ug-cursor"/);
  assert.match(html, /The customer appears in the list\./);
});

test('a procedure never captured still lists its steps', () => {
  const html = fixture().read('customers/export.html');
  assert.match(html, /Click <b>Export<\/b>\./);
  assert.doesNotMatch(html, /<figure/);
});

test('the fields table comes from the mapped screen', () => {
  const html = fixture().read('customers/index.html');
  assert.match(html, /<td><b>Name<\/b><\/td><td class="ug-req">Yes<\/td>/);
  assert.match(html, /<td><b>Email<\/b><\/td><td>No<\/td><td>email<\/td>/);
});

test('search data loads on demand', () => {
  const f = fixture();
  assert.doesNotMatch(f.read('index.html'), /<script[^>]+search\.json/);
  const index = JSON.parse(f.read('search.json'));
  assert.ok(index.some((e) => e.t === 'Create a customer' && e.h === 'customers/create-customer.html'));
});

test('a badge sits on the top-right corner of its field, never over the next one', () => {
  const css = fixture().read('assets/guide.css');
  assert.match(css, /\.ug \.ug-mark \{[^}]*transform: translate\(-50%, -50%\)/);
});

test('screenshots keep their aspect ratio when the column is narrower', () => {
  const f = fixture();
  assert.match(f.read('assets/guide.css'), /\.ug-shot img \{[^}]*height: auto/);
});

test('embed mode hides the site header', () => {
  const f = fixture();
  assert.match(f.read('index.html'), /embed=1/);
  assert.match(f.read('assets/guide.css'), /\.embed \.ug-top\s*\{[^}]*display:\s*none/);
});

test('a theme replaces the default tokens on every page', () => {
  const f = fixture(':root { --ug-accent: #123456; }');
  assert.match(f.read('assets/theme/theme.css'), /#123456/);
  for (const page of f.pages) assert.match(fs.readFileSync(page, 'utf8'), /assets\/theme\/theme\.css/);
});

test('the whole theme folder ships with the site, fonts and logo included', () => {
  const f = fixture(':root { --ug-accent: #123456; }');
  assert.equal(f.read('assets/theme/fonts/brand.woff2'), 'font');
  assert.match(f.read('index.html'), /<img src="assets\/theme\/logo\.svg"/);
});

test('without a theme the neutral one is used', () => {
  assert.match(fixture().read('assets/theme/theme.css'), /--ug-accent/);
});

test('authored text is escaped', () => {
  const html = fixture().read('customers/index.html');
  assert.match(html, /Customers &lt;b&gt;/);
  assert.match(html, /Keep the <b>customer<\/b> base/);
});

test('home lists topics, common tasks and what is new', () => {
  const html = fixture().read('index.html');
  assert.match(html, /href="customers\/index\.html"/);
  assert.match(html, /href="customers\/create-customer\.html"/);
  assert.match(html, /Export added\./);
  assert.match(html, /<span class="ug-count">2 procedures<\/span>/);
  assert.match(fixture().read('customers/index.html'), /<span>1 step<\/span>/);
});
