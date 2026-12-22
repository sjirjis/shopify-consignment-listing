// What gets written about an item: the shop listing, the two social drafts and the download files.
import { NOTICE, SHOP, handleOf, vintage } from './items.js';

export const NEEDED = { price: 'a price', dims: 'its size', condition: 'its condition', title: 'a title' };
export const missing = (item) => Object.keys(NEEDED).filter((k) => !item[k]);

export function listingFor(item) {
  return {
    handle: handleOf(item), sku: item.id, title: item.title, price: item.price, kind: item.kind, category: item.category,
    tags: [item.category, `${item.condition} condition`, 'Consignment', 'Demo'],
    lines: [item.about, `Condition: ${item.condition}. Size: ${item.dims} in (W × D × H). Material: ${item.material}. From the ${item.era}.`, NOTICE],
  };
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const htmlFor = (listing) => listing.lines.map((l) => `<p>${esc(l)}</p>`).join('');

export function postsFor(item, url) {
  const word = (s) => `#${s.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  return {
    facebook: `Just in at ${SHOP}: ${item.title}, $${item.price}. ${item.condition} condition, ${item.dims} in. See it here: ${url}`,
    instagram: `${item.title}. ${item.condition} condition, ${item.dims} in. $${item.price}. Link in bio.\n${[item.category, 'consignment', 'secondhand furniture'].map(word).join(' ')}`,
  };
}

// Excel-safe: byte order mark, commas, every cell quoted, and no cell may start a formula.
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map((v) => {
  const s = String(v ?? '');
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
}).join(',')).join('\r\n') + '\r\n';

export const ETSY_HEADER = ['SKU', 'Title', 'Description', 'Price (USD)', 'Quantity', 'Tags', 'Materials', 'Who made it', 'When it was made', 'Category', 'Width (in)', 'Depth (in)', 'Height (in)', 'Condition', 'Photo file'];
// Etsy allows second-hand goods as "vintage" only when 20 or more years old, so newer pieces are left out.
export function etsyRows(listed) {
  return [ETSY_HEADER, ...listed.filter((i) => vintage(i)).map((i) => {
    const [w, d, h] = i.dims.split('×').map((s) => s.trim());
    return [i.id, `Vintage ${i.title}, ${i.era}`.slice(0, 140), listingFor(i).lines.join(' '), i.price.toFixed(2), 1,
      ['vintage furniture', i.category.toLowerCase(), 'secondhand', i.era].map((t) => t.slice(0, 20)).join(','),
      i.material, 'Another company or person', i.era, `Furniture > ${i.category}`, w, d, h, i.condition, `${i.kind}.png`];
  })];
}
