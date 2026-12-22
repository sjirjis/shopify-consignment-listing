// Tries the real Shopify connection on the demo store with one test piece, and leaves it as a hidden draft.
// Needs SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET in the environment. Prints no keys.
import assert from 'node:assert/strict';
import { realShop, settings, API_VERSION } from '../src/shopify.js';
import { byId, handleOf } from '../src/items.js';
const env = { ...process.env, SHOPIFY_IMAGE_BASE_URL: 'https://consignment-demo.steven-cc4.workers.dev' };
const cache = {}; const shop = realShop(env, { cache }); const { base } = settings(env); const item = byId('GW-102');
const step = (x) => console.log('PASS', x);
const res = await fetch(`${base}/admin/oauth/access_token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET }) });
const text = await res.text(); let t = {}; try { t = JSON.parse(text); } catch { /* not JSON */ }
if (!t.access_token) { console.log('FAIL sign-in', res.status, t.error || '', t.error_description || text.match(/<title>(.*?)<\/title>/)?.[1] || ''); process.exit(1); }
step('signed in, permissions: ' + t.scope);
const ask = async (query, variables) => { const r = await (await fetch(`${base}/admin/api/${API_VERSION}/graphql.json`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': t.access_token }, body: JSON.stringify({ query, variables }) })).json(); if (r.errors) throw new Error(JSON.stringify(r.errors)); return r.data; };
const look = () => ask('query($h:String!){ products(first:5, query:$h){ nodes { handle } } productByIdentifier(identifier:{handle:$h2}){ id status title totalInventory media(first:3){ nodes { status } } variants(first:3){ nodes { price inventoryPolicy } } } }'.replace('$h:String!', '$h:String!,$h2:String!'), { h: `handle:${handleOf(item)}*`, h2: handleOf(item) });
console.log('Channels:', JSON.stringify((await ask('{ publications(first:25){ nodes { catalog { title } channels(first:5){ nodes { handle name } } } } }')).publications.nodes));
if (process.argv[2] === 'read') process.exit(0);
const before = await look(); console.log('Already there:', !!before.productByIdentifier);
const a = await shop.publish(item); assert.equal(a.created, !before.productByIdentifier); step(`listed: ${a.url}, photo ${a.photo}`);
const b = await shop.publish(item); assert.equal(b.created, false); step('listed again: updated, not added twice');
let now; for (let i = 0; i < 8; i++) { now = (await look()).productByIdentifier; if (now.media.nodes.every((m) => ['READY', 'FAILED'].includes(m.status))) break; await new Promise((r) => setTimeout(r, 2500)); }
console.log('On Shopify:', JSON.stringify(now)); assert.equal(now.status, 'ACTIVE'); assert.equal(now.media.nodes.length, 1); assert.equal(now.media.nodes[0].status, 'READY'); assert.equal(now.variants.nodes[0].inventoryPolicy, 'DENY'); step('live, one photo, can’t be oversold');
const page = await fetch(a.url, { redirect: 'manual' }); console.log('Public page answers', page.status, page.headers.get('location') || '');
await shop.unlist(item); assert.equal((await look()).productByIdentifier.status, 'DRAFT'); step('marked sold: hidden again');
