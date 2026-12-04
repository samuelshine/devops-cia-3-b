const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = () => localStorage.getItem('festpass-admin') || '';
const ago = (t) => { const s = Math.round((Date.now() - new Date(t)) / 1000); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`; };
const time = (t) => new Date(t).toLocaleTimeString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' });

function gate(msg = '') {
  $('#root').innerHTML = `<div class="card gate">
    <h2>Admin token</h2>
    <p class="empty">The ops console needs the admin token stored in the <b>festpass</b> Kubernetes Secret.</p>
    <form id="tok"><input id="t" type="password" placeholder="admin token"><div class="err">${esc(msg)}</div>
    <div class="row"><button class="btn">Open console</button></div></form></div>`;
  $('#tok').onsubmit = (e) => { e.preventDefault(); localStorage.setItem('festpass-admin', $('#t').value); load(); };
}

let drawn = false;
async function load() {
  const r = await fetch('/api/ops', { headers: { 'X-Admin-Token': token() } });
  if (r.status === 401) { drawn = false; return gate(token() ? 'That token was rejected.' : ''); }
  const d = await r.json();
  $('#ver').textContent = `v${d.version}`;
  $('#served').innerHTML = `served by <b>${esc(d.pod)}</b> on ${esc(d.node)} · v${esc(d.version)}`;
  if (!drawn) { layout(d); drawn = true; }
  fill(d);
}

function layout(d) {
  $('#root').innerHTML = `<div class="ops">
    <div class="card span-4"><h2>This pod</h2><div class="kv" id="pod"></div></div>
    <div class="card span-4"><h2>Chaos controls</h2>
      <div class="slider">Error rate <span class="val" id="erv"></span><input id="er" type="range" min="0" max="0.5" step="0.05"></div>
      <div class="slider">Added latency <span class="val" id="dlv"></span><input id="dl" type="range" min="0" max="2000" step="100"></div>
      <div class="row" style="margin-top:0"><button class="btn" id="apply">Apply to all pods</button><button class="btn ghost" id="reset">Reset</button></div>
    </div>
    <div class="card span-4"><h2>Registration summary <small style="text-transform:none">(CronJob)</small></h2><div id="sum"></div></div>
    <div class="card span-12"><h2>Alerts from Alertmanager</h2><div id="alerts"></div></div>
  </div>`;
  $('#er').value = d.chaos.errorRate; $('#dl').value = d.chaos.delayMs;
  const show = () => { $('#erv').textContent = `${Math.round($('#er').value * 100)}%`; $('#dlv').textContent = `${$('#dl').value} ms`; };
  $('#er').oninput = show; $('#dl').oninput = show; show();
  const send = async (errorRate, delayMs) => {
    await fetch('/api/ops/chaos', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token() }, body: JSON.stringify({ errorRate, delayMs }) });
    load();
  };
  $('#apply').onclick = () => send(Number($('#er').value), Number($('#dl').value));
  $('#reset').onclick = () => { $('#er').value = 0; $('#dl').value = 0; show(); send(0, 0); };
}

function fill(d) {
  $('#pod').innerHTML = `<span>pod</span><span>${esc(d.pod)}</span><span>node</span><span>${esc(d.node)}</span>
    <span>version</span><span>${esc(d.version)}</span><span>passes</span><span>${d.totals.passes}</span>
    <span>issued by</span><span>${d.totals.pods} different pods</span>
    <span>chaos now</span><span>${Math.round(d.chaos.errorRate * 100)}% errors, ${d.chaos.delayMs} ms</span>`;
  $('#sum').innerHTML = d.summaries.length ? `<table><tr><th>Run</th><th>Passes</th><th>Seats left</th><th>Busiest</th></tr>${
    d.summaries.map((s) => `<tr><td>${time(s.run_at)}</td><td>${s.registrations}</td><td>${s.seats_left}</td><td>${esc(s.busiest_event || '–')}</td></tr>`).join('')}</table>`
    : '<div class="empty">No CronJob run yet.</div>';
  $('#alerts').innerHTML = d.alerts.length ? `<table><tr><th>Received</th><th>Alert</th><th>Status</th><th>Severity</th><th>Summary</th></tr>${
    d.alerts.map((a) => `<tr><td>${time(a.received_at)} <span class="empty">(${ago(a.received_at)})</span></td><td><b>${esc(a.alertname)}</b></td>
      <td><span class="pill ${esc(a.status)}">${esc(a.status)}</span></td><td><span class="pill ${esc(a.severity)}">${esc(a.severity || '–')}</span></td><td>${esc(a.summary)}</td></tr>`).join('')}</table>`
    : '<div class="empty">No alert notifications yet. Alertmanager posts here when a FestPass rule fires.</div>';
}

load();
setInterval(() => { if (drawn) load(); }, 3000);
