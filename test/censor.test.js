'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { startApp } = require('./fixtures/app');
const { playwright } = require('../skills/guide/scripts/lib/runtime');
const { blur } = require('../skills/guide/scripts/lib/censor');

let app;
let browser;
let page;

test.before(async () => {
  app = await startApp();
  browser = await playwright().chromium.launch();
  page = await browser.newPage();
});
test.after(async () => { await browser.close(); await app.close(); });

const blurred = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-anyguide-blur]'))
  .filter((e) => getComputedStyle(e).filter.includes('blur'))
  .map((e) => (e.value || e.textContent).trim()));

test('e-mails, CPFs and names in a name column are blurred', async () => {
  await page.goto(app.url + '/customers');
  const r = await blur(page, { mask: [], typed: [] });
  const b = await blurred();
  for (const v of ['ana@acme.com', '123.456.789-09', 'Ana Lima']) assert.ok(b.includes(v), v);
  assert.ok(r.count >= 3);
});

test('the signed-in user in the header is blurred', async () => {
  await page.goto(app.url + '/customers');
  await blur(page, { mask: [], typed: [] });
  assert.ok((await blurred()).includes('Carla Dias'));
});

test('headings and labels stay readable', async () => {
  await page.goto(app.url + '/customers');
  await blur(page, { mask: [], typed: [] });
  const b = await blurred();
  for (const v of ['Customers', 'Name', 'Email', 'New customer']) assert.ok(!b.includes(v), v);
});

test('a value the guide typed stays visible while another e-mail is blurred', async () => {
  await page.goto(app.url + '/customers');
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.id = 'typed';
    i.value = 'maria@acme.com';
    document.querySelector('main').append(i);
  });
  await blur(page, { mask: [], typed: ['maria@acme.com'] });
  const b = await blurred();
  assert.ok(!b.includes('maria@acme.com'));
  assert.ok(b.includes('ana@acme.com'));
});

test('mask selectors from the guide are blurred', async () => {
  await page.goto(app.url + '/customers');
  await blur(page, { mask: ['h1'], typed: [] });
  assert.ok((await blurred()).includes('Customers'));
});

test('an invalid mask selector fails closed with exit 5', async () => {
  await page.goto(app.url + '/customers');
  await assert.rejects(blur(page, { mask: ['[[['], typed: [] }), (e) => e.reason === 'blur_failed' && e.exit === 5);
});

test('blurring twice does not stack', async () => {
  await page.goto(app.url + '/customers');
  await blur(page, { mask: [], typed: [] });
  const r = await blur(page, { mask: [], typed: [] });
  const filters = await page.evaluate(() => getComputedStyle(document.querySelector('td')).filter);
  assert.equal(filters, 'blur(6px)');
  assert.ok(r.count >= 3);
});
