// The demo on this PC. With no Shopify settings in the environment it uses the labelled stand-in.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, isDynamic, cookieSid } from './src/worker.js';
import { ShopError, realShop, settings, standInShop } from './src/shopify.js';
import { freshDay, take, today } from './src/limits.js';

const PORT = Number(process.env.PORT) || 4380;
const root = fileURLToPath(new URL('./public', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const boxes = new Map();
const store = { load: async (id) => structuredClone(boxes.get(id)?.box) || null, save: async (id, box) => { boxes.set(id, { box, at: boxes.get(id)?.at || Date.now() }); } };
setInterval(() => { for (const [id, v] of boxes) if (Date.now() - v.at > 86_400_000) boxes.delete(id); }, 3_600_000).unref();

const real = !!settings(process.env);
if (!real && ['SHOPIFY_SHOP', 'SHOPIFY_CLIENT_ID', 'SHOPIFY_CLIENT_SECRET'].some((k) => process.env[k])) console.warn('Shopify settings are incomplete, so the stand-in is being used.');
const cache = {};
let book = freshDay(today());
const gate = async () => {
  if (book.day !== today()) book = freshDay(today());
  if (!take(book, 'local')) throw new ShopError('The live store has reached today’s limit. Try again tomorrow.');
};
// One thing at a time, so two quick clicks can't both deliver the same change.
let queue = Promise.resolve();
const inTurn = (job) => { const next = queue.then(job); queue = next.catch(() => {}); return next; };

createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > 2_000) return res.writeHead(413, { Connection: 'close' }).end(); chunks.push(c); }
    const origin = `http://${req.headers.host}`;
    const request = new Request(`${origin}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    if (isDynamic(request)) {
      const shop = real ? realShop(process.env, { origin, cache }) : standInShop(origin);
      const job = () => handle(request, process.env, store, shop, gate);
      const r = cookieSid(request) ? await inTurn(job) : await job();
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    const path = decodeURIComponent(new URL(request.url).pathname);
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep)) return res.writeHead(404).end('Not found');
    const data = await readFile(file).catch(() => null);
    if (!data) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain', 'Cache-Control': 'no-cache' }).end(data);
  } catch (err) {
    console.error(err);
    res.writeHead(500).end('Server error');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Gable & Wren demo: http://localhost:${PORT}  (Shopify: ${real ? 'REAL store' : 'stand-in'})`));
