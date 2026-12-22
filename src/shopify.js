// The one Shopify connection, in two modes.
//   stand-in (default): listings are kept with the visitor's own demo data. Nothing leaves this computer.
//   real: the Shopify GraphQL Admin API. Used only when the settings below are present in the environment.
// Real mode is tested against a fake Shopify server, and was tried on the real demo store on 2026-12-21 (tests/real-store.mjs).
import { htmlFor, listingFor } from './listing.js';
import { handleOf } from './items.js';

export const API_VERSION = '2026-10';
export class ShopError extends Error {}
// The demo's own store. It is only contacted when a key is also set.
export const DEFAULT_SHOP = 'gable-n-wren';

export function settings(env) {
  const shop = String(env.SHOPIFY_SHOP || DEFAULT_SHOP).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.myshopify\.com\/?$/, '');
  const hasKey = env.SHOPIFY_ADMIN_TOKEN || (env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET);
  if (!shop || !hasKey || !/^[a-z0-9][a-z0-9-]*$/.test(shop)) return null;
  // Tests may point at a fake server on this PC. Anything else is ignored, so the key only ever goes to Shopify.
  const fake = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.SHOPIFY_API_BASE || '') ? env.SHOPIFY_API_BASE : '';
  return { shop, base: fake || `https://${shop}.myshopify.com` };
}

export function standInShop(origin) {
  return {
    mode: 'standin',
    urlFor: (item) => `${origin}/shop.html?item=${handleOf(item)}`,
    async publish(item, box) {
      const created = !box.store[handleOf(item)];
      box.store[handleOf(item)] = { ...listingFor(item), status: 'ACTIVE' };
      return { created, url: this.urlFor(item), photo: true };
    },
    async unlist(item, box) {
      const listing = box.store[handleOf(item)];
      if (listing) listing.status = 'DRAFT';
      return { found: !!listing };
    },
  };
}

const Q = {
  find: `query Find($identifier: ProductIdentifierInput!) { productByIdentifier(identifier: $identifier) { id media(first: 1) { nodes { id } } variants(first: 1) { nodes { id } } } }`,
  set: `mutation Set($identifier: ProductSetIdentifiers, $input: ProductSetInput!) { productSet(identifier: $identifier, input: $input, synchronous: true) { product { id handle onlineStoreUrl } userErrors { field message } } }`,
  channels: `query Channels { publications(first: 25) { nodes { id catalog { title } channels(first: 5) { nodes { handle name } } } } }`,
  publish: `mutation Publish($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`,
  update: `mutation Update($product: ProductUpdateInput!) { productUpdate(product: $product) { product { id status } userErrors { field message } } }`,
};

export function realShop(env, { origin = '', fetcher = (...a) => fetch(...a), cache = {}, timeout = 15000 } = {}) {
  const { shop, base } = settings(env);
  const images = (env.SHOPIFY_IMAGE_BASE_URL || (origin.startsWith('https://') ? origin : '')).replace(/\/$/, '');
  const publicUrl = (handle) => `https://${shop}.myshopify.com/products/${handle}`;

  async function call(url, init) {
    try {
      return await fetcher(url, { ...init, signal: AbortSignal.timeout(timeout) });
    } catch {
      throw new ShopError('Shopify didn’t answer.');
    }
  }
  async function token() {
    if (env.SHOPIFY_ADMIN_TOKEN) return env.SHOPIFY_ADMIN_TOKEN;
    if (cache.token && cache.until > Date.now()) return cache.token;
    const res = await call(`${base}/admin/oauth/access_token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) throw new ShopError('Shopify would not give an access token. Check the app’s ID and secret, and that it is installed on the store.');
    cache.token = data.access_token;
    cache.until = Date.now() + ((data.expires_in || 86399) - 300) * 1000;
    return cache.token;
  }
  async function gql(query, variables, again = true) {
    const res = await call(`${base}/admin/api/${API_VERSION}/graphql.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await token() },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 401 && again && !env.SHOPIFY_ADMIN_TOKEN) { cache.token = null; return gql(query, variables, false); }
    if (res.status === 401 || res.status === 403) throw new ShopError('Shopify refused the key.');
    if (res.status === 429) throw new ShopError('Shopify asked us to slow down.');
    if (!res.ok) throw new ShopError(`Shopify had a problem (error ${res.status}).`);
    const body = await res.json().catch(() => null);
    if (!body) throw new ShopError('Shopify sent an answer that could not be read.');
    if (body.errors?.length) {
      const code = body.errors[0].extensions?.code;
      console.error('Shopify error:', code || '', body.errors[0].message);
      if (code === 'THROTTLED') throw new ShopError('Shopify asked us to slow down.');
      if (code === 'ACCESS_DENIED') throw new ShopError('The Shopify app is missing a permission.');
      throw new ShopError('Shopify could not run the request.');
    }
    return body.data;
  }
  const check = (result) => {
    if (result.userErrors.length) throw new ShopError(`Shopify rejected the listing: ${result.userErrors[0].message}`);
    return result;
  };
  const find = async (item) => (await gql(Q.find, { identifier: { handle: handleOf(item) } })).productByIdentifier;

  async function onlineStore() {
    if (env.SHOPIFY_PUBLICATION_ID) return env.SHOPIFY_PUBLICATION_ID;
    if (cache.publication) return cache.publication;
    const nodes = (await gql(Q.channels, {})).publications.nodes;
    const isStore = (s) => /online[ _-]?store/i.test(s || '');
    const hit = nodes.find((p) => isStore(p.catalog?.title) || p.channels?.nodes.some((c) => isStore(c.handle) || isStore(c.name)));
    if (!hit) throw new ShopError('The store’s Online Store channel was not found.');
    return (cache.publication = hit.id);
  }

  return {
    mode: 'real',
    urlFor: (item) => publicUrl(handleOf(item)),
    async publish(item) {
      const listing = listingFor(item);
      const old = await find(item);
      const variant = {
        ...(old?.variants.nodes[0] ? { id: old.variants.nodes[0].id } : {}),
        optionValues: [{ optionName: 'Title', name: 'Default Title' }],
        price: listing.price.toFixed(2),
        sku: listing.sku,
        // Tracked, none in stock, no overselling: the product can be seen but never put in a cart.
        inventoryPolicy: 'DENY',
        inventoryItem: { tracked: true },
      };
      const input = {
        handle: listing.handle, title: listing.title, descriptionHtml: htmlFor(listing), status: 'ACTIVE',
        vendor: 'Gable & Wren', productType: listing.category, tags: listing.tags,
        productOptions: [{ name: 'Title', values: [{ name: 'Default Title' }] }], variants: [variant],
      };
      const addPhoto = images && !old?.media.nodes.length;
      if (addPhoto) input.files = [{ originalSource: `${images}/photos/${item.kind}.png`, alt: listing.title, contentType: 'IMAGE' }];
      const { product } = check((await gql(Q.set, { identifier: { handle: listing.handle }, input })).productSet);
      check((await gql(Q.publish, { id: product.id, input: [{ publicationId: await onlineStore() }] })).publishablePublish);
      return { created: !old, url: product.onlineStoreUrl || publicUrl(product.handle), photo: !!(addPhoto || old?.media.nodes.length) };
    },
    async unlist(item) {
      const old = await find(item);
      if (old) check((await gql(Q.update, { product: { id: old.id, status: 'DRAFT' } })).productUpdate);
      return { found: !!old };
    },
  };
}
