// One visitor's table and everything that happens when a status changes.
import { ITEMS, SHOP, byId, handleOf, priceChoices } from './items.js';
import { NEEDED, listingFor, missing, postsFor } from './listing.js';
import { ShopError } from './shopify.js';
import { VISITOR_LIMIT } from './limits.js';

export const STATUS = { intake: 'Intake', ready: 'Ready for Web', listed: 'Listed', held: 'Held', waiting: 'Waiting to retry', sold: 'Sold' };
export const CHOOSABLE = ['intake', 'ready', 'sold'];

export function newBox(shop, now = Date.now()) {
  const box = { items: {}, store: {}, posts: {}, retry: [], fail: false, used: 0, run: null };
  for (const item of ITEMS) {
    const row = { status: 'intake', price: item.price, dims: item.dims, url: '', at: 0, sent: null, note: '' };
    if (item.listed) {
      Object.assign(row, { status: 'listed', url: shop.urlFor(item), at: now - 2 * 86_400_000, sent: item.price });
      if (shop.mode === 'standin') box.store[handleOf(item)] = { ...listingFor(item), status: 'ACTIVE' };
    }
    box.items[item.id] = row;
  }
  return box;
}
// The item as it stands in this visitor's table.
export const current = (box, id) => ({ ...byId(id), price: box.items[id].price, dims: box.items[id].dims });

const step = (run, state, title, note = '') => run.steps.push({ state, title, note, at: Date.now() });

async function deliver(box, id, action, shop, gate, run) {
  const item = current(box, id);
  const row = box.items[id];
  try {
    if (box.fail) throw new ShopError('Shopify didn’t answer (you switched on the failure).');
    if (gate) await gate();
    if (action === 'publish') {
      const done = await shop.publish(item, box);
      step(run, 'ok', done.created ? 'Shopify listing created' : 'Shopify listing updated', done.created ? `$${item.price}, one listing for this item.` : `$${item.price}. Same listing as before, no duplicate.`);
      if (!done.photo) step(run, 'warn', 'No photo sent', 'Shopify needs a public web address for photos. None is set.');
      const again = !!box.posts[id];
      box.posts[id] = postsFor(item, done.url);
      step(run, 'ok', `Facebook post ${again ? 'redrafted' : 'drafted'}`, 'Simulated: nothing was posted.');
      step(run, 'ok', `Instagram post ${again ? 'redrafted' : 'drafted'}`, 'Simulated: nothing was posted.');
      Object.assign(row, { status: 'listed', url: done.url, at: Date.now(), sent: item.price, note: '' });
      step(run, 'ok', 'Link and time written back to the table');
    } else {
      await shop.unlist(item, box);
      Object.assign(row, { status: action === 'sold' ? 'sold' : 'intake', url: '', at: Date.now(), sent: null, note: '' });
      step(run, 'ok', 'Listing taken off sale', 'It no longer shows in the shop.');
      step(run, 'ok', 'Table updated');
    }
    box.retry = box.retry.filter((r) => r.id !== id);
  } catch (err) {
    if (!(err instanceof ShopError)) throw err;
    box.retry = [...box.retry.filter((r) => r.id !== id), { id, action, reason: err.message, at: Date.now() }];
    Object.assign(row, { status: 'waiting', note: action === 'publish' ? 'Not on the shop yet. It is in the retry list.' : 'Still on the shop. It is in the retry list.' });
    step(run, 'fail', 'Shopify did not take the change', err.message);
    step(run, 'wait', 'Added to the retry list', 'Press “Send again” to deliver it.');
  }
}

export async function setStatus(box, id, status, shop, gate) {
  const row = box.items[id];
  const run = (box.run = { id, steps: [] });
  if (status === 'ready') {
    const gaps = missing(current(box, id));
    if (gaps.length) {
      const reason = `Held: ${gaps.map((g) => NEEDED[g]).join(' and ')} ${gaps.length > 1 ? 'are' : 'is'} missing.`;
      Object.assign(row, { status: 'held', note: reason });
      step(run, 'fail', 'Checked for missing details', reason);
      step(run, 'warn', 'Nothing was published', 'Fill in the missing detail, then mark it Ready for Web again.');
      return;
    }
    step(run, 'ok', 'Checked for missing details', 'Title, price, condition and size are all there.');
    return deliver(box, id, 'publish', shop, gate, run);
  }
  // Intake or Sold: anything on the shop, or on its way there, has to come off.
  const onShop = row.url || box.retry.some((r) => r.id === id);
  if (onShop) return deliver(box, id, status === 'sold' ? 'sold' : 'unlist', shop, gate, run);
  Object.assign(row, { status, at: Date.now(), note: '' });
  step(run, 'ok', 'Table updated', 'This piece was not on the shop, so there was nothing to take down.');
}

export async function resend(box, id, shop, gate) {
  const entry = box.retry.find((r) => r.id === id);
  if (!entry) return false;
  const run = (box.run = { id, steps: [] });
  step(run, 'ok', 'Sent again from the retry list');
  await deliver(box, id, entry.action, shop, gate, run);
  return true;
}

export function setPrice(box, id, choice) {
  const item = byId(id);
  const base = item.price ?? item.fix.options[1];
  const price = priceChoices(base)[choice];
  if (price === undefined || box.items[id].price === null) return false;
  box.items[id].price = price;
  return true;
}
export function fill(box, id, choice) {
  const { fix } = byId(id);
  const value = fix?.options[choice];
  if (value === undefined) return false;
  const row = box.items[id];
  row[fix.field] = value;
  if (row.status === 'held') Object.assign(row, { status: 'intake', note: '' });
  box.run = { id, steps: [] };
  step(box.run, 'ok', fix.field === 'price' ? 'Price filled in' : 'Size filled in', 'Now mark it Ready for Web.');
  return true;
}

// Shopify changes are counted only in real mode, where the store is shared.
export function counted(box, gate) {
  return async () => {
    if (box.used >= VISITOR_LIMIT) throw new ShopError('You’ve reached this demo’s limit of changes to the live store.');
    await gate();
    box.used++;
  };
}

export const shopName = SHOP;
