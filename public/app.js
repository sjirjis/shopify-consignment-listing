const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 1020px)').matches;
let state; let open = null; let busy = false;

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}
const find = (id) => state.items.find((i) => i.id === id);
const badge = (i) => `<span class="badge s-${i.status}">${esc(state.statuses[i.status])}</span>`;

function row(i) {
  const chosen = ['intake', 'ready', 'sold'].includes(i.status);
  const changed = i.status === 'listed' && i.sent !== null && i.sent !== i.price;
  const extra = i.fix
    ? `<label class="fix">Fill in the ${i.fix.field === 'price' ? 'price' : 'size'}<select data-act="fill" data-id="${i.id}" aria-label="Fill in the ${i.fix.field === 'price' ? 'price' : 'size'} for ${esc(i.title)}"><option value="">Choose…</option>${i.fix.options.map((o, n) => `<option value="${n}">${i.fix.field === 'price' ? `$${o}` : `${o} in`}</option>`).join('')}</select></label>` : '';
  return `<tr data-id="${i.id}"${i.id === open ? ' class="on"' : ''}>
    <td class="pic"><img src="photos/${i.kind}.svg" alt="" width="72" height="54"></td>
    <td class="name"><button type="button" data-open="${i.id}">${esc(i.title)}</button></td>
    <td data-l="Consignor">${i.code}</td>
    <td data-l="Price">${i.price === null ? '<span class="gap">missing</span>' : `<select data-act="price" data-id="${i.id}" aria-label="Price of ${esc(i.title)}">${i.prices.map((p) => `<option value="${p.choice}"${p.price === i.price ? ' selected' : ''}>$${p.price}</option>`).join('')}</select>`}</td>
    <td data-l="Condition">${i.condition}</td>
    <td data-l="Size (in)" class="size">${i.dims ? esc(i.dims) : '<span class="gap">missing</span>'}</td>
    <td class="state">
      <select data-act="status" data-id="${i.id}" class="s-${i.status}" aria-label="Status of ${esc(i.title)}">${chosen ? '' : `<option value="" selected disabled>${esc(state.statuses[i.status])}</option>`}${['intake', 'ready', 'sold'].map((s) => `<option value="${s}"${s === i.status ? ' selected' : ''}>${esc(state.statuses[s])}</option>`).join('')}</select>
      ${extra}
      ${i.note ? `<p class="rownote">${esc(i.note)}</p>` : ''}
      ${changed ? '<p class="rownote">New price isn’t on the shop yet. Choose Ready for Web.</p>' : ''}
      ${i.url ? `<p class="rownote"><a href="${esc(i.url)}" target="gwshop">Shop listing</a> · ${when(i.at)}</p>` : ''}
    </td></tr>`;
}

function drawTable() {
  $('#table').innerHTML = `<table><thead><tr><th scope="col"><span class="sr">Photo</span></th><th scope="col">Item</th><th scope="col">Consignor</th><th scope="col">Price</th><th scope="col">Condition</th><th scope="col">Size (in)</th><th scope="col">Status</th></tr></thead><tbody>${state.items.map(row).join('')}</tbody></table>`;
  $('#retry').innerHTML = state.retry.length ? `<div class="retry"><h3>Waiting to be sent again (${state.retry.length})</h3><ul>${state.retry.map((r) => `<li><span><strong>${esc(find(r.id).title)}</strong><br>${r.action === 'publish' ? 'Publish' : 'Take off the shop'}. ${esc(r.reason)}</span><button type="button" class="main" data-resend="${r.id}">Send again</button></li>`).join('')}</ul></div>` : '';
}

const stepsHtml = (steps) => steps.map((s) => `<li class="${s.state}"><strong>${esc(s.title)}</strong><time>${time(s.at)}</time>${s.note ? `<span>${esc(s.note)}</span>` : ''}</li>`).join('');

function drawPanel(note = '', animate = false) {
  const i = open && find(open);
  if (!i) {
    $('#panel').innerHTML = '<h2>Behind the scenes</h2><p class="hint">Change a status and each step shows up here, with its time.</p>';
    return Promise.resolve();
  }
  const run = state.run?.id === open ? state.run : null;
  const retrying = state.retry.find((r) => r.id === open);
  const tail = `
    ${retrying ? `<button type="button" class="main" data-resend="${i.id}">Send again</button>` : ''}
    ${i.url ? `<p><a class="main open" href="${esc(i.url)}" target="gwshop">Open the shop listing</a></p>` : ''}
    ${i.posts ? ['facebook', 'instagram'].map((n) => `<article class="post"><h3>${n === 'facebook' ? 'Facebook' : 'Instagram'} <span class="sim">Simulated, not posted</span></h3><img src="photos/${i.kind}.svg" alt="" width="600" height="450"><p>${esc(i.posts[n])}</p></article>`).join('') : ''}`;
  $('#panel').innerHTML = `<h2>Behind the scenes</h2>
    <p class="what"><strong>${esc(i.title)}</strong> ${badge(i)}</p>
    ${note ? `<p class="note">${esc(note)}</p>` : ''}
    ${run ? `<ol class="steps">${stepsHtml(run.steps)}</ol>` : `<p class="hint">${esc(i.about)}</p>`}
    <div class="tail">${tail}</div>`;
  if (!run || !animate || calm) return Promise.resolve();
  // Show the steps one after another so they can be followed.
  const later = [...document.querySelectorAll('#panel .steps li'), $('#panel .tail')];
  later.forEach((el) => { el.hidden = true; });
  return later.reduce((p, el) => p.then(() => new Promise((done) => setTimeout(() => { el.hidden = false; done(); }, 320))), Promise.resolve());
}

async function act(path, body, { animate = true, show = true, focus } = {}) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  $('#error').textContent = '';
  document.querySelectorAll('button, select, input').forEach((e) => { e.disabled = true; });
  try {
    state = await api(path, body);
    if (body.id) open = body.id;
    drawTable();
    $('#fail').checked = state.fail;
    if (show && narrow()) $('#panel').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    await drawPanel(state.already ? 'This was already delivered, so nothing was sent twice.' : '', animate);
  } catch (err) {
    $('#error').textContent = err.message;
    $('#error').scrollIntoView({ block: 'nearest' });
    if (state) drawTable();
  } finally {
    busy = false;
    document.querySelectorAll('button, select, input').forEach((e) => { e.disabled = false; });
    document.querySelectorAll('#table option[value=""][disabled]').forEach((o) => { o.disabled = true; });
    document.body.classList.remove('busy');
    if (focus) $(focus)?.focus({ preventScroll: true });
  }
}

document.addEventListener('change', (e) => {
  const { act: what, id } = e.target.dataset;
  if (what === 'status') act('/api/status', { id, status: e.target.value }, { focus: `[data-act=status][data-id="${id}"]` });
  if (what === 'price') act('/api/price', { id, choice: Number(e.target.value) }, { show: false, focus: `[data-act=price][data-id="${id}"]` });
  if (what === 'fill' && e.target.value !== '') act('/api/fill', { id, choice: Number(e.target.value) }, { show: false, focus: `[data-act=status][data-id="${id}"]` });
  if (e.target.id === 'fail') act('/api/fail', { on: e.target.checked }, { animate: false, show: false, focus: '#fail' });
});
document.addEventListener('click', (e) => {
  const send = e.target.closest('[data-resend]');
  if (send) return act('/api/resend', { id: send.dataset.resend }, { focus: '#panel' });
  const pick = e.target.closest('[data-open]');
  if (pick && !busy) {
    open = pick.dataset.open;
    drawTable(); drawPanel();
    if (narrow()) $('#panel').scrollIntoView({ block: 'start' });
    $('#panel').focus({ preventScroll: true });
  }
});
$('#reset').addEventListener('click', async () => { open = null; await act('/api/reset', {}, { animate: false, show: false }); });
// Show changes made in this list after visiting the shop and coming back.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

(async () => {
  document.body.classList.add('busy');
  try {
    state = await api('/api/state');
    $('#homeLink').href = state.links.home;
    $('#upworkLink').href = state.links.upwork;
    $('#fail').checked = state.fail;
    if (state.mode === 'real') {
      $('#mode').hidden = false;
      $('#mode').textContent = 'Connected to a real Shopify demo store that all visitors share. Listings can’t be bought, and the store is reset every night.';
      $('#simulated').textContent = 'The stock list is our own stand-in for Airtable. Facebook and Instagram posts are written but never posted.';
    }
    drawTable(); drawPanel();
  } catch (err) {
    $('#error').textContent = err.message;
  }
  document.body.classList.remove('busy');
})();
