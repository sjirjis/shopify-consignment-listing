// A pretend Shopify Admin API, handed to the real-mode connection in place of the network.
export function fakeShopify() {
  const fake = { products: new Map(), log: [], tokens: 0, fault: null };
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  fake.fetch = async (url, init) => {
    fake.log.push({ url, headers: init.headers, body: init.body });
    if (url.endsWith('/admin/oauth/access_token')) {
      fake.tokens++;
      return fake.fault === 'badsecret' ? reply({ error: 'application_cannot_be_found' }, 400) : reply({ access_token: `tok${fake.tokens}`, expires_in: 86399, scope: 'write_products' });
    }
    const { query, variables } = JSON.parse(init.body);
    const op = /(?:query|mutation) (\w+)/.exec(query)[1];
    if (fake.fault === 'down') return reply({}, 503);
    if (fake.fault === 'slowdown') return reply({}, 429);
    if (fake.fault === 'offline') throw new TypeError('fetch failed');
    if (fake.fault === 'hang') return new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('aborted'))));
    if (fake.fault === 'expired') { fake.fault = null; return reply({}, 401); }
    if (fake.fault === 'throttled') return reply({ errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }] });
    if (fake.fault === 'scope') return reply({ errors: [{ message: 'Access denied', extensions: { code: 'ACCESS_DENIED' } }] });
    const byGid = (id) => [...fake.products.values()].find((p) => p.id === id);
    if (op === 'Find') {
      const p = fake.products.get(variables.identifier.handle);
      return reply({ data: { productByIdentifier: p ? { id: p.id, media: { nodes: p.files ? [{ id: 'm1' }] : [] }, variants: { nodes: [{ id: `${p.id}-v` }] } } : null } });
    }
    if (op === 'Set') {
      if (fake.fault === 'reject') return reply({ data: { productSet: { product: null, userErrors: [{ field: ['input'], message: 'Title is too long' }] } } });
      const handle = variables.identifier.handle;
      const old = fake.products.get(handle);
      const p = { ...old, ...variables.input, id: old?.id || `gid://shopify/Product/${fake.products.size + 1}`, published: old?.published || false };
      fake.products.set(handle, p);
      if (fake.fault === 'lost') { fake.fault = null; throw new TypeError('connection reset'); } // saved, but the answer never arrives
      return reply({ data: { productSet: { product: { id: p.id, handle, onlineStoreUrl: null }, userErrors: [] } } });
    }
    if (op === 'Channels') return reply({ data: { publications: { nodes: [{ id: 'gid://shopify/Publication/1', catalog: null, channels: { nodes: [{ handle: 'point_of_sale', name: 'Point of Sale' }] } }, { id: 'gid://shopify/Publication/2', catalog: null, channels: { nodes: [{ handle: 'online_store', name: 'Online Store' }] } }] } } });
    if (op === 'Publish') { byGid(variables.id).published = variables.input[0].publicationId; return reply({ data: { publishablePublish: { userErrors: [] } } }); }
    if (op === 'Update') { byGid(variables.product.id).status = variables.product.status; return reply({ data: { productUpdate: { product: variables.product, userErrors: [] } } }); }
    return reply({ errors: [{ message: 'unknown operation' }] });
  };
  return fake;
}
