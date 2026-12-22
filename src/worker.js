// Request in, Response out. Storage and the Shopify connection are passed in, so this runs on Cloudflare and on this PC.
import * as engine from './engine.js';
import { ITEMS, NOTICE, byHandle, byId, handleOf, priceChoices } from './items.js';
import { etsyRows, toCsv } from './listing.js';

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { ...HEADERS, ...headers } });
export const cookieSid = (req) => /(?:^|;\s*)gwsid=([0-9a-f-]{36})/.exec(req.headers.get('Cookie') || '')?.[1];
export const isDynamic = (request) => new URL(request.url).pathname.startsWith('/api/');

const view = (box, env, shop) => ({
  mode: shop.mode, fail: box.fail, run: box.run, notice: NOTICE, statuses: engine.STATUS,
  items: ITEMS.map((i) => {
    const row = box.items[i.id];
    const base = i.price ?? i.fix.options[1];
    return {
      ...engine.current(box, i.id), ...row, about: i.about, handle: handleOf(i),
      prices: row.price === null ? [] : [...new Set([row.price, ...priceChoices(base)])].map((p) => ({ price: p, choice: priceChoices(base).indexOf(p) })).filter((p) => p.choice >= 0).sort((a, b) => a.choice - b.choice),
      fix: i.fix && !row[i.fix.field] ? i.fix : null,
      posts: box.posts[i.id] || null,
    };
  }),
  retry: box.retry,
  links: { home: env.HOMEPAGE_URL || 'https://stevenjirjisportfolio-d30rdy6d3p.live-website.com/', upwork: env.UPWORK_URL || 'https://www.upwork.com/freelancers/~01fefd062f114e8558' },
});

export async function handle(request, env, store, shop, gate, newSid) {
  const url = new URL(request.url);
  const path = url.pathname;
  const post = request.method === 'POST';
  let sid = cookieSid(request);
  let box = sid ? await store.load(sid) : null;
  let cookie;
  if (!box) {
    if (post || path !== '/api/state') return json({ error: 'Your demo session ended. Reload the page.' }, 401);
    sid = newSid || crypto.randomUUID();
    box = engine.newBox(shop);
    cookie = `gwsid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${url.protocol === 'https:' ? '; Secure' : ''}`;
  }
  if (!post) {
    if (path === '/api/etsy.csv') {
      const listed = ITEMS.filter((i) => box.items[i.id].status === 'listed').map((i) => engine.current(box, i.id));
      return new Response(toCsv(etsyRows(listed)), { headers: { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gable-and-wren-etsy-ready.csv"' } });
    }
    if (path === '/api/shop') {
      // The stand-in shop. In real mode the listings live on Shopify instead.
      const active = Object.values(box.store).filter((l) => l.status === 'ACTIVE');
      const wanted = url.searchParams.get('item');
      if (!wanted) return json({ notice: NOTICE, listings: active });
      const listing = active.find((l) => l.handle === wanted);
      return listing ? json({ notice: NOTICE, listing }) : json({ notice: NOTICE, error: byHandle(wanted) ? 'This piece isn’t on the shop.' : 'No such piece.' }, 404);
    }
    if (path !== '/api/state') return json({ error: 'Not found' }, 404);
    if (cookie) await store.save(sid, box);
    return json(view(box, env, shop), 200, cookie ? { 'Set-Cookie': cookie } : {});
  }
  // Changes must come from this site's own pages.
  const origin = request.headers.get('Origin');
  if (origin && URL.parse(origin)?.host !== url.host) return json({ error: 'Not allowed' }, 403);
  const body = (await request.json().catch(() => null)) || {};
  const item = typeof body.id === 'string' ? byId(body.id) : null;
  if (['/api/status', '/api/price', '/api/fill', '/api/resend'].includes(path) && !item) return json({ error: 'Item not found.' }, 404);
  const limited = shop.mode === 'real' ? engine.counted(box, gate) : null;
  const bad = () => json({ error: 'That choice isn’t available.' }, 400);
  if (path === '/api/status') {
    if (!engine.CHOOSABLE.includes(body.status)) return bad();
    await engine.setStatus(box, item.id, body.status, shop, limited);
  } else if (path === '/api/price') {
    if (!Number.isInteger(body.choice) || !engine.setPrice(box, item.id, body.choice)) return bad();
    box.run = null;
  } else if (path === '/api/fill') {
    if (!Number.isInteger(body.choice) || !engine.fill(box, item.id, body.choice)) return bad();
  } else if (path === '/api/resend') {
    if (!(await engine.resend(box, item.id, shop, limited))) return json({ ...view(box, env, shop), already: true });
  } else if (path === '/api/fail') {
    box.fail = body.on === true;
  } else if (path === '/api/reset') {
    const { used } = box;
    box = { ...engine.newBox(shop), used };
  } else return json({ error: 'Not found' }, 404);
  await store.save(sid, box);
  return json(view(box, env, shop));
}
