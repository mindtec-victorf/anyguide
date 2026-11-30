'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./fixtures/app');
const { run, tmpdir, writeGuide } = require('./helpers');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.close());

const MODULE = fs.readFileSync(path.join(__dirname, 'fixtures', 'guides', 'basic', 'customers.yaml'), 'utf8');

function guide(module = MODULE) {
  const dir = tmpdir();
  return writeGuide(dir, { 'guide.yaml': `system: { name: Acme CRM, base: '${app.url}', url: 'https://crm.acme.com/help' }\nmodules: [customers]\n`, 'customers.yaml': module });
}

test('build writes the site and an A4 PDF', async () => {
  const cfg = guide();
  const r = await run(['build', '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.ok(fs.existsSync(path.join(cfg, 'site', 'index.html')));
  const pdf = fs.readFileSync(path.join(cfg, 'site', 'manual.pdf'));
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  assert.ok(r.json.pdfPages >= 3, String(r.json.pdfPages));
  assert.match(fs.readFileSync(path.join(cfg, 'site', 'index.html'), 'utf8'), /href="manual\.pdf"/);
});

test('the print view loads its images eagerly and holds every procedure', async () => {
  const cfg = guide();
  await run(['build', '--json', '--config', cfg]);
  const html = fs.readFileSync(path.join(cfg, 'site', 'print.html'), 'utf8');
  assert.doesNotMatch(html, /loading="lazy"/);
  assert.match(html, /Create a customer/);
  assert.match(html, /href="#create-customer"/);
  assert.match(html, /<a href="https:\/\/crm\.acme\.com\/help">https:\/\/crm\.acme\.com\/help<\/a>/);
});

test('site: in guide.yaml writes the site to another folder', async () => {
  const cfg = guide();
  fs.appendFileSync(path.join(cfg, 'guide.yaml'), 'site: ../public/help\n');
  const r = await run(['build', '--json', '--config', cfg]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.ok(fs.existsSync(path.join(cfg, '..', 'public', 'help', 'index.html')));
  assert.ok(fs.existsSync(path.join(cfg, '..', 'public', 'help', 'manual.pdf')));
  assert.ok(!fs.existsSync(path.join(cfg, 'site')));
});

test('a failed procedure still yields the site, with exit 1', async () => {
  const cfg = guide(MODULE.replace('- click: Save', '- click: Nowhere'));
  const r = await run(['build', '--json', '--config', cfg]);
  assert.equal(r.code, 1);
  assert.ok(fs.existsSync(path.join(cfg, 'site', 'customers', 'create-customer.html')));
});
