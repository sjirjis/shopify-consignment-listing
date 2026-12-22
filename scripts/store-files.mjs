// Builds store/products.csv in Shopify's product import layout. Run: npm run store-files [-- https://public-address-of-the-demo]
// Without an address the photo columns are left empty, because Shopify can only fetch photos from a public web address.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ITEMS } from '../src/items.js';
import { htmlFor, listingFor, toCsv } from '../src/listing.js';

// Header row of Shopify's template:
// https://help.shopify.com/cdn/shopifycloud/product-knowledge/production/csv/product_template.csv
export const HEADER = 'Title,URL handle,Description,Vendor,Product category,Type,Tags,Published on online store,Status,SKU,Variant Barcodes,Option1 name,Option1 value,Option1 Linked To,Option2 name,Option2 value,Option2 Linked To,Option3 name,Option3 value,Option3 Linked To,Price,Compare-at price,Cost per item,Charge tax,Tax code,Unit price total measure,Unit price total measure unit,Unit price base measure,Unit price base measure unit,Inventory tracker,Inventory quantity,Continue selling when out of stock,Weight value (grams),Weight unit for display,Requires shipping,Fulfillment service,Product image URL,Image position,Image alt text,Variant image URL,Gift card,SEO title,SEO description,Color (product.metafields.shopify.color-pattern),Google Shopping / Google product category,Google Shopping / Gender,Google Shopping / Age group,Google Shopping / Manufacturer part number (MPN),Google Shopping / Ad group name,Google Shopping / Ads labels,Google Shopping / Condition,Google Shopping / Custom product,Google Shopping / Custom label 0,Google Shopping / Custom label 1,Google Shopping / Custom label 2,Google Shopping / Custom label 3,Google Shopping / Custom label 4,Packed product length,Packed product width,Packed product height,Packed product dimension unit'.split(',');

export function productRows(base = '') {
  return [HEADER, ...ITEMS.map((item) => {
    // The two sample pieces with a gap get their middle choice, so the store has all twelve.
    const full = { ...item, ...(item.fix ? { [item.fix.field]: item.fix.options[1] } : {}) };
    const l = listingFor(full);
    const cells = {
      Title: l.title, 'URL handle': l.handle, Description: htmlFor(l), Vendor: 'Gable & Wren', Type: l.category, Tags: l.tags.join(', '),
      'Published on online store': 'TRUE', Status: item.listed ? 'Active' : 'Draft', SKU: l.sku, 'Option1 name': 'Title', 'Option1 value': 'Default Title',
      Price: l.price.toFixed(2), 'Charge tax': 'TRUE', 'Inventory tracker': 'shopify', 'Inventory quantity': '0', 'Continue selling when out of stock': 'DENY',
      'Requires shipping': 'TRUE', 'Fulfillment service': 'manual', 'Gift card': 'FALSE',
      ...(base ? { 'Product image URL': `${base.replace(/\/$/, '')}/photos/${item.kind}.png`, 'Image position': '1', 'Image alt text': l.title } : {}),
    };
    return HEADER.map((h) => cells[h] ?? '');
  })];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL('../store/', import.meta.url));
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}products.csv`, toCsv(productRows(process.argv[2])));
  console.log(`Wrote store/products.csv with ${ITEMS.length} products${process.argv[2] ? '' : ' (no photo addresses)'}.`);
}
