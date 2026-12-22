// Entry point on Cloudflare. Each visitor gets a private Durable Object that erases itself after a day.
// In real mode one shared Durable Object does all the talking to Shopify, one change at a time.
import { tourVideo } from './tour-video.js';
import { DurableObject } from 'cloudflare:workers';
import { cookieSid, handle, isDynamic } from './worker.js';
import { ShopError, realShop, settings, standInShop } from './shopify.js';
import { freshDay, take, today } from './limits.js';
import { resetStore } from './reset.js';
import { byId } from './items.js';

const DAY = 86_400_000;

export class Shop extends DurableObject {
  queue = Promise.resolve();
  cache = {};

  // Errors are returned as data, because custom error types don't survive the trip between objects.
  run(job) {
    const next = this.queue.then(job).then((value) => ({ value }), (err) => {
      if (!(err instanceof ShopError)) console.error(err);
      return { error: err instanceof ShopError ? err.message : 'The Shopify connection had a problem.' };
    });
    this.queue = next;
    return next;
  }
  shop(origin) { return realShop(this.env, { origin, cache: this.cache }); }
  publish(item, origin) { return this.run(() => this.shop(origin).publish(item)); }
  unlist(item, origin) { return this.run(() => this.shop(origin).unlist(item)); }
  take(who) {
    return this.run(async () => {
      const saved = await this.ctx.storage.get('book');
      const book = saved?.day === today() ? saved : freshDay(today());
      if (!take(book, who)) throw new ShopError('The live store has reached today’s limit. Try again tomorrow.');
      await this.ctx.storage.put('book', book);
    });
  }
  async reset() {
    const origin = await this.ctx.storage.get('origin');
    return this.run(() => resetStore(this.shop(origin || '')));
  }
  async remember(origin) { await this.ctx.storage.put('origin', origin); }
}
const theShop = (env) => env.SHOP.get(env.SHOP.idFromName('store'));

function shopFor(env, origin) {
  if (!settings(env)) return standInShop(origin);
  const unwrap = async (promise) => {
    const { value, error } = await promise;
    if (error) throw new ShopError(error);
    return value;
  };
  const local = realShop(env, { origin });
  return {
    mode: 'real',
    urlFor: local.urlFor,
    publish: (item) => unwrap(theShop(env).publish(item, origin)),
    unlist: (item) => unwrap(theShop(env).unlist(item, origin)),
    take: (who) => unwrap(theShop(env).take(who)),
  };
}

export class VisitorBox extends DurableObject {
  queue = Promise.resolve();

  fetch(request) {
    const run = this.queue.then(() => this.answer(request));
    this.queue = run.catch(() => {});
    return run;
  }

  async answer(request) {
    const { storage } = this.ctx;
    const store = {
      load: async () => (await storage.get('box')) || null,
      save: async (id, box) => {
        if ((await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + DAY);
        await storage.put('box', box);
      },
    };
    const origin = new URL(request.url).origin;
    const shop = shopFor(this.env, origin);
    if (shop.mode === 'real') await theShop(this.env).remember(origin);
    const gate = () => shop.take(request.headers.get('X-Who') || 'unknown');
    return handle(request, this.env, store, shop, gate, request.headers.get('X-New-Visitor'));
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

// The visitor's address is only kept as a one-day fingerprint, to count changes to the live store.
async function fingerprint(request) {
  const data = new TextEncoder().encode(`${today()}|${request.headers.get('CF-Connecting-IP') || 'local'}`);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/tour.mp4') return tourVideo(request, env.ASSETS);
    if (!isDynamic(request)) return env.ASSETS.fetch(request);
    let body;
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (Number(request.headers.get('Content-Length')) > 2_000) return new Response(null, { status: 413 });
      body = await request.arrayBuffer();
      if (body.byteLength > 2_000) return new Response(null, { status: 413 });
    }
    const sid = cookieSid(request) || crypto.randomUUID();
    const headers = new Headers(request.headers);
    headers.set('X-New-Visitor', sid);
    headers.set('X-Who', await fingerprint(request));
    try {
      return await env.VISITORS.get(env.VISITORS.idFromName(sid)).fetch(new Request(request.url, { method: request.method, headers, body }));
    } catch (err) {
      console.error(err);
      return Response.json({ error: 'Something went wrong in the demo. Try again.' }, { status: 500 });
    }
  },
  async scheduled(event, env, ctx) {
    if (settings(env)) ctx.waitUntil(theShop(env).reset().then((r) => console.log('Store reset', JSON.stringify(r))));
  },
};
