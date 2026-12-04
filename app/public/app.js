const CAT_COLORS = {
  Music: '#ff5a36', Tech: '#0e7c74', Dance: '#5b3cc4', Headliner: '#16140f',
  Literary: '#b7791f', Media: '#c2410c', Adventure: '#15803d', Fashion: '#be185d',
};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let events = [];
let filter = 'All';

function when(iso) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' }).toUpperCase(),
    time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }),
  };
}

async function loadInfo() {
  const r = await fetch('/api/info');
  const i = await r.json();
  $('#ver').textContent = `v${i.version}`;
  $('#dates').textContent = `Inter-college cultural & tech fest · ${i.dates}`;
  $('#served').innerHTML = `served by <b>${esc(i.pod)}</b> on ${esc(i.node)} · v${esc(i.version)}`;
}

async function loadEvents() {
  const r = await fetch('/api/events');
  if (!r.ok) throw new Error((await r.json()).error || r.statusText);
  events = await r.json();
  $('#t-events').textContent = events.length;
  $('#t-passes').textContent = events.reduce((s, e) => s + e.registered, 0).toLocaleString('en-IN');
  $('#t-seats').textContent = events.reduce((s, e) => s + e.seatsLeft, 0).toLocaleString('en-IN');
  renderFilters();
  renderGrid();
}

function renderFilters() {
  const cats = ['All', ...new Set(events.map((e) => e.category))];
  $('#filters').innerHTML = cats.map((c) => `<button class="${c === filter ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  $('#filters').querySelectorAll('button').forEach((b) => b.onclick = () => { filter = b.dataset.c; renderFilters(); renderGrid(); });
}

function renderGrid() {
  const list = events.filter((e) => filter === 'All' || e.category === filter);
  $('#grid').innerHTML = list.map((e) => {
    const w = when(e.starts_at);
    const pct = Math.round((e.seatsLeft / e.capacity) * 100);
    const low = e.seatsLeft > 0 && pct <= 25;
    return `<article class="ticket">
      <div class="top">
        <div class="when"><span>${w.day} · ${w.time}</span><span class="cat" style="background:${CAT_COLORS[e.category] || '#16140f'}">${esc(e.category)}</span></div>
        <h3>${esc(e.title)}</h3>
      </div>
      <div class="body">
        <div class="venue">${esc(e.venue)}</div>
        <p class="blurb">${esc(e.blurb)}</p>
        <div class="meter"><i class="${low ? 'low' : ''}" style="width:${pct}%"></i></div>
        <div class="seats"><span>${e.seatsLeft} of ${e.capacity} seats left${low ? '<span class="hot-badge">ALMOST FULL</span>' : ''}</span><span>${pct}%</span></div>
        <button class="btn" data-id="${esc(e.id)}" ${e.seatsLeft === 0 ? 'disabled' : ''}>${e.seatsLeft === 0 ? 'Sold out' : 'Register'}</button>
      </div>
    </article>`;
  }).join('');
  $('#grid').querySelectorAll('button[data-id]').forEach((b) => b.onclick = () => openForm(b.dataset.id));
}

function openForm(id) {
  const e = events.find((x) => x.id === id);
  const w = when(e.starts_at);
  $('#modal').innerHTML = `
    <div class="kicker">${w.day} · ${w.time} · ${esc(e.venue)}</div>
    <h3>Register for ${esc(e.title)}</h3>
    <form id="reg">
      <label for="name">Full name</label><input id="name" name="name" autocomplete="name" required>
      <label for="email">College email</label><input id="email" name="email" type="email" required>
      <label for="regNo">Register number</label><input id="regNo" name="regNo" inputmode="numeric" placeholder="7 digits" required>
      <div class="err" id="err"></div>
      <div class="row"><button class="btn" type="submit">Issue my pass</button><button class="btn ghost" type="button" id="cancel">Cancel</button></div>
    </form>`;
  $('#overlay').classList.add('open');
  $('#cancel').onclick = closeModal;
  $('#name').focus();
  $('#reg').onsubmit = async (ev) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.target));
    $('#err').textContent = '';
    const r = await fetch(`/api/events/${id}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) { $('#err').textContent = data.error || 'Registration failed'; return; }
    showPass({ ...data, starts_at: e.starts_at, venue: e.venue });
    loadEvents();
  };
}

// Decorative 21x21 code drawn from the pass code, so every pass looks different.
function qr(code) {
  let h = 2166136261;
  const bits = [];
  for (let i = 0; i < 441; i++) { h ^= code.charCodeAt(i % code.length) + i; h = Math.imul(h, 16777619) >>> 0; bits.push(h & 1); }
  const finder = (x, y) => [[0, 0], [14, 0], [0, 14]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
  const ring = (x, y) => { for (const [fx, fy] of [[0, 0], [14, 0], [0, 14]]) { const dx = x - fx, dy = y - fy; if (dx >= 0 && dx < 7 && dy >= 0 && dy < 7) return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4); } return false; };
  let rects = '';
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (finder(x, y) ? ring(x, y) : bits[y * 21 + x]) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  return `<svg class="qr" viewBox="0 0 21 21" width="108" height="108" shape-rendering="crispEdges" fill="#16140f">${rects}</svg>`;
}

function passHtml(p) {
  const w = when(p.starts_at);
  return `<div class="epass">
    <div class="main">
      <div class="kicker" style="color:#d6cbb6">Kaleidoscope 2027 · e-pass</div>
      <div class="code">${esc(p.code)}</div>
      <dl>
        <dt>Event</dt><dd>${esc(p.event)}</dd>
        <dt>When</dt><dd>${w.day} · ${w.time}</dd>
        <dt>Venue</dt><dd>${esc(p.venue)}</dd>
        <dt>Holder</dt><dd>${esc(p.name)} · ${esc(p.reg_no)}</dd>
      </dl>
    </div>
    <div class="stub">${qr(p.code)}<small>ADMIT ONE<br>show at gate</small></div>
  </div>`;
}

function showPass(p) {
  $('#modal').innerHTML = `
    <div class="kicker">Pass issued by ${esc(p.served_by)}</div>
    <h3>You're in, ${esc(p.name.split(' ')[0])}.</h3>
    ${passHtml(p)}
    <div class="ok">✓ signed e-pass saved · keep the code handy</div>
    <div class="row"><button class="btn" id="done">Done</button></div>`;
  $('#done').onclick = closeModal;
}

$('#finder').onsubmit = async (ev) => {
  ev.preventDefault();
  const code = $('#code').value.trim();
  if (!code) return;
  const r = await fetch(`/api/passes/${encodeURIComponent(code)}`);
  const p = await r.json();
  if (!r.ok) { $('#found').innerHTML = `<div class="verdict bad">✗ ${esc(p.error)}</div>`; return; }
  $('#found').innerHTML = passHtml(p) + (p.valid
    ? '<div class="verdict good">✓ signature valid · this pass will scan at the gate</div>'
    : '<div class="verdict bad">✗ signature does not match · pass has been tampered with</div>');
};

function closeModal() { $('#overlay').classList.remove('open'); }
$('#overlay').onclick = (e) => { if (e.target.id === 'overlay') closeModal(); };

loadInfo().catch(() => {});
loadEvents().catch((e) => { $('#grid').innerHTML = `<p class="err">Could not load events: ${esc(e.message)}</p>`; });
setInterval(() => loadEvents().catch(() => {}), 10000);
