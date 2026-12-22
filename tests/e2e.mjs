// npm test                 practice server, stand-in shop, plus real mode against a fake Shopify
// node tests/e2e.mjs cloud Cloudflare's local runtime (wrangler dev), including the nightly reset
// TEST_URL=https://...     the published site, visible browser, paced
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { ITEMS, byId, handleOf, vintage } from '../src/items.js';
import { toCsv, ETSY_HEADER } from '../src/listing.js';
import { realShop, settings, standInShop } from '../src/shopify.js';
import { handle } from '../src/worker.js';
import { resetStore } from '../src/reset.js';
import * as limits from '../src/limits.js';
import { HEADER } from '../scripts/store-files.mjs';
import { fakeShopify } from './fake-shopify.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = join(root, 'screenshots');
const outDir = join(root, 'tests/out');
mkdirSync(shots, { recursive: true }); mkdirSync(outDir, { recursive: true });
const LIVE = !!process.env.TEST_URL; const CLOUD = process.argv.includes('cloud');
const BASE = (process.env.TEST_URL || 'http://localhost:4380').replace(/\/$/, '');
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SHOPIFY_'))); // tests never touch a real store
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');

let passed = 0; let failed = 0; const errors = []; let browser; let server;
const test = async (name, fn) => { try { await fn(); passed++; console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n  ', String(e.message).slice(0, 500)); } };
const up = async () => { try { await fetch(BASE); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start(extra = []) {
  server = spawn(process.execPath, CLOUD ? [wrangler, 'dev', '--port', '4380', '--log-level', 'error', '--test-scheduled', ...extra] : [join(root, 'server.mjs')], { cwd: root, stdio: ['ignore', 'inherit', 'pipe'], env: clean });
  server.stderr.on('data', () => {}); // expected failures are logged by the server; the tests check what visitors see
  for (let i = 0; i < 80; i++) { if (await up()) return; await sleep(500); }
  throw new Error('server did not start');
}
async function stop() {
  if (!server) return;
  const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone; server = null;
  for (let i = 0; i < 20 && await up(); i++) await sleep(250);
}

async function open(width = 1440, height = 900) {
  const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  const page = await context.newPage();
  context.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
  context.on('weberror', (e) => errors.push(String(e.error())));
  await page.goto(BASE); await page.waitForSelector('#table tbody tr'); await idle(page);
  if (LIVE) await page.waitForTimeout(3000);
  return page;
}
const idle = (page) => page.waitForFunction(() => !document.body.classList.contains('busy'), null, { timeout: 45000 });
const pace = async (page) => { if (LIVE) await page.waitForTimeout(2000 + Math.random() * 2000); };
const mark = async (page, id, status) => { await pace(page); await page.selectOption(`[data-act=status][data-id=${id}]`, status); await idle(page); };
const row = (page, id) => page.locator(`tr[data-id=${id}]`).innerText();
const rowStatus = (page, id) => page.locator(`[data-act=status][data-id=${id}] option:checked`).innerText();
const panel = (page) => page.locator('#panel').innerText();
const fits = async (page) => { const [w, v] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert(w <= v, `page is ${w}px in a ${v}px window`); };
const shopApi = (page) => page.evaluate(async () => (await (await fetch('/api/shop')).json()).listings);
async function listingPage(page) {
  const [shop] = await Promise.all([page.context().waitForEvent('page'), page.click('#panel .open')]);
  await shop.waitForSelector('#shop h1'); await shop.waitForLoadState('load');
  return shop;
}
// A strict reader: byte order mark, comma separated, quoted cells, CRLF.
function readCsv(text) {
  assert.equal(text.charCodeAt(0), 0xfeff, 'no byte order mark');
  const rows = [[]];
  const re = /"((?:[^"]|"")*)"(,|\r\n)/y;
  re.lastIndex = 1;
  while (re.lastIndex < text.length) {
    const m = re.exec(text);
    assert(m, `bad cell in row ${rows.length}`);
    rows.at(-1).push(m[1].replace(/""/g, '"'));
    if (m[2] === '\r\n' && re.lastIndex < text.length) rows.push([]);
  }
  return rows;
}

async function normalPath() {
  const page = await open();
  await test('table: 12 pieces with photo, price, condition, size, status; portfolio and Upwork links', async () => {
    assert.equal(await page.locator('#table tbody tr').count(), 12); await fits(page);
    assert.equal(await page.locator('#table img').evaluateAll((a) => a.filter((i) => i.complete && i.naturalWidth).length), 12);
    assert.match(await row(page, 'GW-102'), /Oak nightstand[\s\S]*C-014[\s\S]*\$75[\s\S]*Good[\s\S]*20 × 16 × 24/);
    assert.match(await page.textContent('.stock .head'), /Airtable-style table \(simulated\)/);
    assert.match(await page.getAttribute('#homeLink', 'href'), /live-website\.com\/$/);
    assert.match(await page.getAttribute('#upworkLink', 'href'), /upwork\.com\/freelancers/);
    assert.equal((await shopApi(page)).length, 3);
  });
  await test('Ready for Web: steps with times, listed, link and time written back', async () => {
    await mark(page, 'GW-102', 'ready');
    const t = await panel(page);
    for (const s of [/Checked for missing details/, /Shopify listing created/, /Facebook post drafted/, /Instagram post drafted/, /Link and time written back/, /\d:\d\d:\d\d/, /Simulated, not posted/]) assert.match(t, s);
    assert.equal(await rowStatus(page, 'GW-102'), 'Listed'); assert.match(await row(page, 'GW-102'), /Shop listing · \w+ \d+/);
    assert.equal((await shopApi(page)).length, 4);
    if (!LIVE) { await page.locator('#panel').screenshot({ path: join(shots, 'panel.png') }); await page.screenshot({ path: join(shots, 'desktop.png') }); }
  });
  await test('the listing opens: photo, price, not for sale, no buy button', async () => {
    const shop = await listingPage(page);
    const t = await shop.innerText('body');
    assert.match(t, /Oak nightstand[\s\S]*\$75/); assert.match(t, /nothing here is for sale/); assert.match(t, /Simulated shop page/);
    assert.equal(await shop.locator('button, form').count(), 0); await fits(shop);
    assert(await shop.locator('.product img').evaluate((i) => i.naturalWidth > 0));
    await shop.screenshot({ path: join(shots, 'listing.png') }); await shop.close();
  });
  await test('marked again with a new price: same listing updated, no duplicate', async () => {
    await page.selectOption('[data-act=price][data-id=GW-102]', '1'); await idle(page);
    assert.match(await row(page, 'GW-102'), /New price isn.t on the shop yet/);
    await mark(page, 'GW-102', 'ready');
    assert.match(await panel(page), /Shopify listing updated[\s\S]*no duplicate[\s\S]*Facebook post redrafted/);
    const all = await shopApi(page); assert.equal(all.length, 4); assert.equal(all.filter((l) => l.sku === 'GW-102').length, 1); assert.equal(all.find((l) => l.sku === 'GW-102').price, 68);
  });
  await test('Sold takes the listing off sale', async () => {
    const link = await page.getAttribute('tr[data-id=GW-102] .rownote a', 'href');
    await mark(page, 'GW-102', 'sold');
    assert.match(await panel(page), /Listing taken off sale/); assert.equal(await rowStatus(page, 'GW-102'), 'Sold');
    assert.equal((await shopApi(page)).length, 3);
    const gone = await page.context().newPage(); await gone.goto(link); await gone.waitForSelector('#shop h1');
    assert.match(await gone.innerText('#shop'), /isn.t on the shop/); await gone.close();
  });
  await test('Etsy-ready file: BOM, commas, every column checked, newer pieces left out', async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#etsy')]); const f = join(outDir, 'etsy.csv'); await d.saveAs(f);
    const rows = readCsv(readFileSync(f, 'utf8'));
    assert.deepEqual(rows[0], ETSY_HEADER);
    assert.deepEqual(rows.slice(1).map((r) => r[0]), ['GW-101', 'GW-111']); // GW-103 is from the 2010s, GW-102 is sold
    for (const r of rows.slice(1)) {
      const item = byId(r[0]);
      assert(vintage(item)); assert.equal(r.length, ETSY_HEADER.length);
      const col = (n) => r[ETSY_HEADER.indexOf(n)];
      assert(col('Title').includes(item.title) && col('Title').length <= 140); assert.match(col('Description'), /nothing here is for sale/);
      assert.equal(col('Price (USD)'), item.price.toFixed(2)); assert.equal(col('Quantity'), '1');
      const tags = col('Tags').split(','); assert(tags.length <= 13 && tags.every((t) => t.length <= 20));
      assert.equal(col('Materials'), item.material); assert.equal(col('When it was made'), item.era); assert.equal(col('Category'), `Furniture > ${item.category}`);
      assert.deepEqual([col('Width (in)'), col('Depth (in)'), col('Height (in)')], item.dims.split(' × '));
      assert.equal(col('Condition'), item.condition); assert.equal(col('Photo file'), `${item.kind}.png`);
    }
  });
  await test('Start over puts the table and shop back', async () => { await page.click('#reset'); await idle(page); assert.equal(await rowStatus(page, 'GW-102'), 'Intake'); assert.equal((await shopApi(page)).length, 3); });
}

async function heldAndFailing() {
  const page = await open();
  await test('missing size: held with a plain reason, nothing published; filled in, then lists', async () => {
    await mark(page, 'GW-107', 'ready');
    assert.match(await panel(page), /Held: its size is missing\.[\s\S]*Nothing was published/); assert.equal(await rowStatus(page, 'GW-107'), 'Held');
    assert.equal((await shopApi(page)).length, 3); await page.screenshot({ path: join(shots, 'held.png') });
    await page.selectOption('[data-act=fill][data-id=GW-107]', '1'); await idle(page);
    await mark(page, 'GW-107', 'ready'); assert.equal(await rowStatus(page, 'GW-107'), 'Listed');
  });
  await test('missing price: held the same way', async () => { await mark(page, 'GW-109', 'ready'); assert.match(await panel(page), /Held: a price is missing/); assert.equal((await shopApi(page)).length, 4); });
  await test('Shopify fails: waits in the retry list; Send again while still failing keeps one entry', async () => {
    await pace(page); await page.check('#fail'); await idle(page);
    await mark(page, 'GW-105', 'ready');
    assert.equal(await rowStatus(page, 'GW-105'), 'Waiting to retry'); assert.equal((await shopApi(page)).length, 4);
    await page.click('#retry [data-resend=GW-105]'); await idle(page);
    assert.match(await page.innerText('#retry'), /Waiting to be sent again \(1\)/);
    await page.screenshot({ path: join(shots, 'retry.png') });
  });
  await test('Send again delivers it once', async () => {
    await pace(page); await page.uncheck('#fail'); await idle(page);
    await page.click('#retry [data-resend=GW-105]'); await idle(page);
    assert.equal(await rowStatus(page, 'GW-105'), 'Listed'); assert.equal(await page.locator('#retry .retry').count(), 0);
    assert.equal((await shopApi(page)).filter((l) => l.sku === 'GW-105').length, 1);
    const again = await page.evaluate(async () => (await fetch('/api/resend', { method: 'POST', body: JSON.stringify({ id: 'GW-105' }) })).json());
    assert.equal(again.already, true); assert.equal((await shopApi(page)).length, 5);
  });
  await test('Sold while Shopify fails: stays on the shop until sent again', async () => {
    await pace(page); await page.check('#fail'); await idle(page); await mark(page, 'GW-101', 'sold');
    assert.equal((await shopApi(page)).filter((l) => l.sku === 'GW-101').length, 1); assert.match(await row(page, 'GW-101'), /Still on the shop/);
    await page.uncheck('#fail'); await idle(page); await page.click('#retry [data-resend=GW-101]'); await idle(page);
    assert.equal(await rowStatus(page, 'GW-101'), 'Sold'); assert.equal((await shopApi(page)).filter((l) => l.sku === 'GW-101').length, 0);
  });
}

async function phone() {
  const page = await open(390, 844);
  await test('phone: fits, keyboard works, other visitors’ changes not visible', async () => {
    await fits(page); assert.equal((await shopApi(page)).length, 3);
    await page.screenshot({ path: join(shots, 'mobile.png') });
    await page.focus('[data-act=status][data-id=GW-104]'); await page.keyboard.press('r'); await idle(page);
    assert.equal(await rowStatus(page, 'GW-104'), 'Listed'); await fits(page);
    await page.screenshot({ path: join(shots, 'mobile-panel.png') });
    await page.focus('#panel .open'); const [shop] = await Promise.all([page.context().waitForEvent('page'), page.keyboard.press('Enter')]);
    await shop.waitForSelector('#shop h1'); await fits(shop);
    await shop.goto(`${BASE}/shop.html`); await shop.waitForSelector('.grid li'); assert.equal(await shop.locator('.grid li').count(), 4); await fits(shop);
    await shop.screenshot({ path: join(shots, 'shop.png') }); await shop.close();
  });
}

async function outsiders() {
  await test('outsiders: other sites, no session, free text and huge bodies refused', async () => {
    const post = async (path, h, body = '{}') => (await fetch(`${BASE}${path}`, { method: 'POST', headers: h, body })).status;
    assert.equal(await post('/api/reset', {}), 401); assert.equal(await post('/api/reset', {}, 'x'.repeat(3000)), 413);
    const cookie = (await fetch(`${BASE}/api/state`)).headers.get('set-cookie').split(';')[0];
    assert.equal(await post('/api/reset', { cookie, origin: 'https://evil.example' }), 403);
    assert.equal(await post('/api/status', { cookie }, JSON.stringify({ id: 'GW-102', status: 'listed' })), 400);
    assert.equal(await post('/api/status', { cookie }, JSON.stringify({ id: '<b>', status: 'ready' })), 404);
    assert.equal(await post('/api/price', { cookie }, JSON.stringify({ id: 'GW-102', choice: 7 })), 400);
    assert.equal(await post('/api/fill', { cookie }, JSON.stringify({ id: 'GW-107', choice: '1; drop' })), 400);
  });
}

// ---- Real mode, against the fake Shopify. No network, no real store. ----
const ENV = { SHOPIFY_SHOP: 'gw-test.myshopify.com', SHOPIFY_CLIENT_ID: 'id', SHOPIFY_CLIENT_SECRET: 'shh', SHOPIFY_IMAGE_BASE_URL: 'https://demo.example' };
const make = (env = ENV, extra = {}) => { const fake = fakeShopify(); return { fake, shop: realShop(env, { fetcher: fake.fetch, cache: {}, ...extra }) }; };
function visitor(shop, gate = async () => {}) {
  const saved = new Map(); const store = { load: async (id) => structuredClone(saved.get(id)) || null, save: async (id, b) => { saved.set(id, b); } };
  let cookie = '';
  return async (path, body) => {
    const res = await handle(new Request(`https://demo.example${path}`, { method: body ? 'POST' : 'GET', headers: cookie ? { cookie } : {}, body: body && JSON.stringify(body) }), {}, store, shop, gate);
    cookie ||= res.headers.get('set-cookie')?.split(';')[0] || '';
    return res.json();
  };
}
const itemOf = (v, id) => v.items.find((i) => i.id === id);

async function realMode() {
  await test('real mode needs a key; the store defaults to the demo’s own; otherwise the stand-in', () => {
    assert.equal(settings({}), null); assert.equal(settings({ SHOPIFY_SHOP: 'a' }), null); assert.equal(settings({ SHOPIFY_SHOP: 'evil.com/x', SHOPIFY_ADMIN_TOKEN: 't' }), null);
    assert.equal(settings({ SHOPIFY_ADMIN_TOKEN: 't' }).base, 'https://gable-n-wren.myshopify.com');
    assert.equal(settings({ SHOPIFY_CLIENT_ID: 'id' }), null);
    assert.equal(settings(ENV).base, 'https://gw-test.myshopify.com');
    assert.equal(settings({ ...ENV, SHOPIFY_API_BASE: 'https://evil.example' }).base, 'https://gw-test.myshopify.com');
    assert.equal(standInShop('x').mode, 'standin');
  });
  await test('real mode: token, then product set by fixed handle, out of stock, published to Online Store', async () => {
    const { fake, shop } = make();
    const done = await shop.publish(byId('GW-102'), {});
    assert.equal(done.created, true); assert.equal(done.url, `https://gw-test.myshopify.com/products/${handleOf(byId('GW-102'))}`);
    assert.equal(fake.log[0].url, 'https://gw-test.myshopify.com/admin/oauth/access_token');
    assert.equal(fake.log[0].body, 'grant_type=client_credentials&client_id=id&client_secret=shh');
    assert.equal(fake.log[1].url, 'https://gw-test.myshopify.com/admin/api/2026-10/graphql.json'); assert.equal(fake.log[1].headers['X-Shopify-Access-Token'], 'tok1');
    const p = fake.products.get('gw-102-oak-nightstand');
    assert.deepEqual([p.status, p.variants[0].price, p.variants[0].inventoryPolicy, p.variants[0].inventoryItem.tracked, p.variants[0].sku, p.published],
      ['ACTIVE', '75.00', 'DENY', true, 'GW-102', 'gid://shopify/Publication/2']);
    assert.equal(p.variants[0].inventoryQuantities, undefined); assert.equal(p.files[0].originalSource, 'https://demo.example/photos/nightstand.png');
    const n = fake.log.length; const again = await shop.publish(byId('GW-102'), {});
    assert.equal(again.created, false); assert.equal(fake.products.size, 1); assert.equal(fake.tokens, 1);
    const set = JSON.parse(fake.log.slice(n).find((l) => l.body.includes('mutation Set')).body).variables;
    assert.equal(set.input.files, undefined, 'photo sent twice'); assert(set.input.variants[0].id);
  });
  await test('real mode: sold becomes a draft; unknown product is left alone', async () => {
    const { fake, shop } = make();
    assert.deepEqual(await shop.unlist(byId('GW-104'), {}), { found: false }); assert.equal(fake.products.size, 0);
    await shop.publish(byId('GW-104'), {}); await shop.unlist(byId('GW-104'), {});
    assert.equal(fake.products.get(handleOf(byId('GW-104'))).status, 'DRAFT');
  });
  await test('real mode: each kind of failure gives a plain reason', async () => {
    const cases = { down: /had a problem \(error 503\)/, slowdown: /slow down/, throttled: /slow down/, scope: /missing a permission/, reject: /rejected the listing: Title is too long/, offline: /didn.t answer/, hang: /didn.t answer/, badsecret: /would not give an access token/ };
    for (const [fault, reason] of Object.entries(cases)) {
      const { fake, shop } = make(ENV, { timeout: 50 }); fake.fault = fault;
      // eslint-disable-next-line
      await assert.rejects(shop.publish(byId('GW-102'), {}), (e) => (assert.match(e.message, reason), !/shh|tok\d/.test(e.message)), fault);
    }
  });
  await test('real mode: an expired token is fetched again', async () => { const { fake, shop } = make(); fake.fault = 'expired'; await shop.publish(byId('GW-102'), {}); assert.equal(fake.tokens, 2); });
  await test('real mode: answer lost after saving, Send again still leaves one product', async () => {
    const { fake, shop } = make(); const v = visitor(shop); await v('/api/state');
    fake.fault = 'lost';
    let s = await v('/api/status', { id: 'GW-102', status: 'ready' });
    assert.equal(itemOf(s, 'GW-102').status, 'waiting'); assert.equal(s.retry.length, 1); assert.equal(fake.products.size, 1);
    s = await v('/api/resend', { id: 'GW-102' });
    assert.equal(itemOf(s, 'GW-102').status, 'listed'); assert.equal(s.retry.length, 0); assert.equal(fake.products.size, 1);
  });
  await test('real mode: held items and visitor text never reach Shopify', async () => {
    const { fake, shop } = make(); const v = visitor(shop); await v('/api/state');
    await v('/api/status', { id: 'GW-107', status: 'ready' }); assert.equal(fake.log.length, 0);
    await v('/api/status', { id: 'GW-102', status: 'ready', title: 'HACK', price: 1 });
    assert(!fake.log.some((l) => l.body.includes('HACK'))); assert.equal(fake.products.get(handleOf(byId('GW-102'))).variants[0].price, '75.00');
  });
  await test('real mode: per-visitor and daily limits stop further changes', async () => {
    const { fake, shop } = make(); const v = visitor(shop); await v('/api/state');
    let s; for (let i = 0; i <= limits.VISITOR_LIMIT; i++) s = await v('/api/status', { id: 'GW-102', status: 'ready' });
    assert.match(s.retry[0].reason, /limit/); assert.equal(fake.log.filter((l) => l.body.includes('mutation Set')).length, limits.VISITOR_LIMIT);
    const book = limits.freshDay('d'); let one = 0; while (limits.take(book, 'a')) one++; assert.equal(one, limits.IP_LIMIT);
    let all = one; for (let i = 0; limits.take(book, `b${i}`); i++) all++; assert.equal(all, limits.DAY_CAP);
  });
  await test('real mode: the scheduled reset puts the store back', async () => {
    const { fake, shop } = make();
    await shop.publish(byId('GW-102'), {}); await shop.publish({ ...byId('GW-101'), price: 1 }, {});
    await shop.unlist(byId('GW-101'), {});
    assert.deepEqual(await resetStore(shop), { items: 12, failed: 0 });
    const active = [...fake.products.values()].filter((p) => p.status === 'ACTIVE').map((p) => [p.variants[0].sku, p.variants[0].price]).sort();
    assert.deepEqual(active, [['GW-101', '285.00'], ['GW-103', '340.00'], ['GW-111', '390.00']]);
    assert.equal(fake.products.get(handleOf(byId('GW-102'))).status, 'DRAFT');
  });
}

async function files() {
  await test('product import file: BOM, Shopify’s columns, every row checked column by column', () => {
    const rows = readCsv(readFileSync(join(root, 'store/products.csv'), 'utf8'));
    assert.deepEqual(rows[0], HEADER); assert.equal(rows.length, 13);
    rows.slice(1).forEach((r, n) => {
      assert.equal(r.length, HEADER.length);
      const col = (name) => r[HEADER.indexOf(name)];
      const item = ITEMS[n];
      assert.equal(col('Title'), item.title); assert.equal(col('URL handle'), handleOf(item)); assert.equal(col('SKU'), item.id);
      assert.match(col('Price'), /^\d+\.00$/); assert.equal(col('Status'), item.listed ? 'Active' : 'Draft');
      assert.equal(col('Inventory quantity'), '0'); assert.equal(col('Continue selling when out of stock'), 'DENY'); assert.equal(col('Inventory tracker'), 'shopify');
      assert.equal(col('Option1 value'), 'Default Title'); assert.match(col('Description'), /^<p>.*nothing here is for sale\.<\/p>$/);
    });
  });
  await test('downloads can’t start a spreadsheet formula', () => assert.equal(toCsv([['=1+1', 'a"b']]), '﻿"\'=1+1","a""b"\r\n'));
}

async function cloudOnly() {
  const page = await open();
  await test('cloud: nightly reset trigger runs without error in stand-in mode', async () => assert.equal((await fetch(`${BASE}/__scheduled?cron=0+9+*+*+*`)).status, 200));
  await page.close();
}
async function cloudRealMode() {
  // Real-mode settings pointing at a port where nothing listens: every call fails, and nothing leaves this PC.
  await stop(); await start(['--var', 'SHOPIFY_SHOP:gw-test', '--var', 'SHOPIFY_ADMIN_TOKEN:not-a-key', '--var', 'SHOPIFY_API_BASE:http://127.0.0.1:1']);
  const page = await open();
  await test('cloud, real-mode wiring: page says the store is shared; a failed call reaches the retry list', async () => {
    assert.match(await page.innerText('#mode'), /real Shopify demo store/);
    await mark(page, 'GW-102', 'ready');
    assert.equal(await rowStatus(page, 'GW-102'), 'Waiting to retry'); assert.match(await page.innerText('#retry'), /Shopify didn.t answer/);
    assert.equal((await fetch(`${BASE}/__scheduled?cron=0+9+*+*+*`)).status, 200);
  });
}

try {
  if (!LIVE) {
    if (await up()) { console.error('Port 4380 is in use. Stop that server first.'); process.exit(1); }
    await start();
  }
  browser = await chromium.launch({ channel: 'msedge', headless: !LIVE, ignoreDefaultArgs: LIVE ? ['--no-sandbox'] : [] });
  if (LIVE) { for (const group of [normalPath, heldAndFailing, phone]) { await group(); await sleep(30000); } }
  else await Promise.all([normalPath(), heldAndFailing(), phone(), outsiders(), realMode(), files()]);
  if (CLOUD) { await cloudOnly(); await cloudRealMode(); }
  await test('no browser errors', () => assert.deepEqual(errors, []));
} finally { await browser?.close(); await stop(); }
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
