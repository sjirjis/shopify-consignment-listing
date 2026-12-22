const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const wanted = new URLSearchParams(location.search).get('item');

async function load() {
  await fetch('/api/state'); // makes sure this browser has its demo shop
  const res = await fetch(`/api/shop${wanted ? `?item=${encodeURIComponent(wanted)}` : ''}`);
  const data = await res.json();
  if (!res.ok) {
    $('#shop').innerHTML = `<h1>${esc(data.error)}</h1><p>It may have sold, or not been published yet. <a href="shop.html">See what’s in the shop</a>.</p>`;
    return;
  }
  if (data.listing) {
    const l = data.listing;
    document.title = `${l.title} | Gable & Wren (demo)`;
    $('#shop').innerHTML = `<article class="product"><img src="photos/${esc(l.kind)}.svg" alt="Drawing of the ${esc(l.title)}" width="600" height="450">
      <div><h1>${esc(l.title)}</h1><p class="price">$${l.price}</p>${l.lines.map((t) => `<p>${esc(t)}</p>`).join('')}
      <p class="hint">Item ${esc(l.sku)} · Not available to buy</p></div></article>`;
  } else {
    $('#shop').innerHTML = `<h1>Furniture with a few good years behind it.</h1><p class="lead">Pieces on consignment, checked, measured and priced with their owners.</p>
      ${data.listings.length ? `<ul class="grid">${data.listings.map((l) => `<li><a href="shop.html?item=${esc(l.handle)}"><img src="photos/${esc(l.kind)}.svg" alt="" width="600" height="450"><span>${esc(l.title)}</span><span class="price">$${l.price}</span></a></li>`).join('')}</ul>` : '<p>Nothing is listed right now.</p>'}`;
  }
}
load().catch(() => { $('#shop').innerHTML = '<p>The shop could not load. Reload the page.</p>'; });
