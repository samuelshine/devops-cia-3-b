const path = require('path');
const express = require('express');
const { loadConfig } = require('./config');
const { makePool, migrate } = require('./db');
const { makeMetrics } = require('./metrics');
const passes = require('./passes');

let cfg;
try {
  cfg = loadConfig();
} catch (err) {
  console.error(`FATAL: ${err.message}`);
  process.exit(1);
}

const pool = makePool(cfg.databaseUrl);
const metrics = makeMetrics(pool, cfg);
const app = express();
app.use(express.json());
app.disable('x-powered-by');

const log = (msg, extra = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), pod: cfg.podName, msg, ...extra }));
const h = (fn) => (req, res, next) => fn(req, res).catch(next);

// ---------- readiness state ----------
let ready = false;
let shuttingDown = false;

// ---------- chaos settings (shared by all pods through Postgres) ----------
let chaos = { errorRate: 0, delayMs: 0 };
async function loadChaos() {
  try {
    const { rows } = await pool.query("SELECT value FROM settings WHERE key = 'chaos'");
    if (rows[0]) chaos = rows[0].value;
    metrics.chaosErrorRate.set(chaos.errorRate);
    metrics.chaosDelay.set(chaos.delayMs);
  } catch { /* keep last value */ }
}

// ---------- request metrics + chaos ----------
const routeOf = (req) => '/api' + req.path
  .replace(/^\/events\/[^/]+/, '/events/:id')
  .replace(/^\/passes\/[^/]+/, '/passes/:code');

app.use('/api', (req, res, next) => {
  const route = routeOf(req);
  const end = metrics.httpDuration.startTimer({ method: req.method, route });
  res.on('finish', () => {
    end();
    metrics.httpRequests.inc({ method: req.method, route, status: res.statusCode });
  });
  res.set('X-Served-By', cfg.podName);
  if (req.path.startsWith('/ops') || req.path.startsWith('/alerts') || req.path.startsWith('/gate') || req.path === '/info') return next();
  const delay = chaos.delayMs ? chaos.delayMs * (0.5 + Math.random()) : 0;
  setTimeout(() => {
    if (Math.random() < chaos.errorRate) return res.status(500).json({ error: 'Injected failure (chaos mode)' });
    next();
  }, delay);
});

// ---------- gate scanner sync (v1.2.0) ----------
// Each new pass is pushed to the gate scanner service so entry works offline at the gate.
// Fire and forget: a slow gate service must never block registration.
function syncToGate(pass) {
  fetch(`${cfg.gateApiUrl}/passes`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pass), signal: AbortSignal.timeout(2000),
  }).then((r) => metrics.gateSync.inc({ result: r.ok ? 'ok' : 'error' }))
    .catch(() => metrics.gateSync.inc({ result: 'error' }));
}

// Stand-in gate scanner API used on this cluster (the real one runs at the venue).
const gateSeen = new Set();
app.post('/api/gate/passes', (req, res) => {
  gateSeen.add(req.body.code);
  res.status(202).json({ accepted: req.body.code, known: gateSeen.size });
});

// ---------- public API ----------
app.get('/api/info', (req, res) => {
  res.json({ fest: cfg.festName, dates: cfg.festDates, version: cfg.version, pod: cfg.podName,
    node: cfg.nodeName, uptime: Math.round(process.uptime()) });
});

app.get('/api/events', h(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT e.*, count(r.id)::int AS registered FROM events e
     LEFT JOIN registrations r ON r.event_id = e.id GROUP BY e.id ORDER BY e.starts_at`);
  res.json(rows.map((e) => ({ ...e, seatsLeft: passes.seatsLeft(e.capacity, e.registered) })));
}));

app.post('/api/events/:id/register', h(async (req, res) => {
  const v = passes.validateRegistration(req.body);
  if (!v.ok) {
    metrics.rejections.inc({ reason: 'invalid' });
    return res.status(400).json({ error: v.errors.join(', ') });
  }
  const code = passes.makePassCode();
  const signature = passes.signPass(code, req.params.id, v.value.email, cfg.signingKey, cfg.signRounds);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    // lock the event row so two pods cannot sell the last seat twice
    const ev = await c.query('SELECT id, title, capacity FROM events WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!ev.rows[0]) { await c.query('ROLLBACK'); return res.status(404).json({ error: 'event not found' }); }
    const taken = (await c.query('SELECT count(*)::int AS n FROM registrations WHERE event_id = $1', [req.params.id])).rows[0].n;
    if (passes.seatsLeft(ev.rows[0].capacity, taken) === 0) {
      await c.query('ROLLBACK');
      metrics.rejections.inc({ reason: 'sold_out' });
      return res.status(409).json({ error: `${ev.rows[0].title} is sold out` });
    }
    const { rows } = await c.query(
      `INSERT INTO registrations (event_id, name, email, reg_no, code, signature, served_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING code, name, email, reg_no, created_at, served_by`,
      [req.params.id, v.value.name, v.value.email, v.value.regNo, code, signature, cfg.podName]);
    await c.query('COMMIT');
    metrics.registrations.inc({ event: req.params.id });
    log('pass issued', { event: req.params.id, code });
    syncToGate({ code, eventId: req.params.id, regNo: v.value.regNo });
    res.status(201).json({ ...rows[0], event: ev.rows[0].title, eventId: req.params.id });
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      metrics.rejections.inc({ reason: 'duplicate' });
      return res.status(409).json({ error: 'this email already has a pass for this event' });
    }
    throw err;
  } finally {
    c.release();
  }
}));

// Gate check: look up a pass and verify its signature (v1.1.0)
app.get('/api/passes/:code', h(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT r.*, e.title AS event, e.venue, e.starts_at FROM registrations r
     JOIN events e ON e.id = r.event_id WHERE r.code = $1`, [req.params.code.trim().toUpperCase()]);
  if (!rows[0]) return res.status(404).json({ error: 'no pass with that code' });
  const valid = passes.verifyPass(rows[0], cfg.signingKey, cfg.signRounds);
  const pass = { ...rows[0] };
  delete pass.signature;
  res.json({ ...pass, valid });
}));

// ---------- ops API (admin token from the Kubernetes Secret) ----------
const admin = (req, res, next) =>
  req.get('X-Admin-Token') === cfg.adminToken ? next() : res.status(401).json({ error: 'admin token required' });

app.get('/api/ops', admin, h(async (req, res) => {
  const [alerts, summary, totals] = await Promise.all([
    pool.query('SELECT * FROM alerts ORDER BY id DESC LIMIT 12'),
    pool.query('SELECT * FROM summaries ORDER BY id DESC LIMIT 5'),
    pool.query(`SELECT count(*)::int AS passes, count(DISTINCT served_by)::int AS pods FROM registrations`),
  ]);
  res.json({ chaos, alerts: alerts.rows, summaries: summary.rows, totals: totals.rows[0],
    pod: cfg.podName, node: cfg.nodeName, version: cfg.version });
}));

// Pass list for gate scanners to preload before the doors open (codes only).
app.get('/api/ops/passes', admin, h(async (req, res) => {
  const { rows } = await pool.query('SELECT code FROM registrations WHERE event_id = $1 ORDER BY id LIMIT 1000',
    [req.query.event || 'pro-show']);
  res.json(rows.map((r) => r.code));
}));

app.post('/api/ops/chaos', admin, h(async (req, res) => {
  const next = {
    errorRate: Math.min(1, Math.max(0, Number(req.body.errorRate) || 0)),
    delayMs: Math.min(5000, Math.max(0, Number(req.body.delayMs) || 0)),
  };
  await pool.query("UPDATE settings SET value = $1 WHERE key = 'chaos'", [next]);
  chaos = next;
  log('chaos updated', next);
  res.json(next);
}));

// Alertmanager webhook (in-cluster only, routed by the AlertmanagerConfig in the chart)
app.post('/api/alerts/webhook', h(async (req, res) => {
  for (const a of req.body.alerts || []) {
    await pool.query('INSERT INTO alerts (alertname, status, severity, summary) VALUES ($1,$2,$3,$4)',
      [a.labels.alertname, a.status, a.labels.severity || null, a.annotations?.summary || null]);
    metrics.alertsReceived.inc({ alertname: a.labels.alertname, status: a.status });
  }
  log('alert notification', { count: (req.body.alerts || []).length, status: req.body.status });
  res.json({ ok: true });
}));

// ---------- probes and metrics ----------
app.get('/healthz', (req, res) => res.json({ status: 'ok' }));
app.get('/readyz', h(async (req, res) => {
  if (!ready || shuttingDown) return res.status(503).json({ status: shuttingDown ? 'draining' : 'starting' });
  await pool.query('SELECT 1');
  res.json({ status: 'ready', version: cfg.version });
}));
app.get('/metrics', h(async (req, res) => {
  await metrics.refreshSeats();
  res.set('Content-Type', metrics.register.contentType);
  res.end(await metrics.register.metrics());
}));

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.use((err, req, res, _next) => {
  log('request failed', { error: err.message, path: req.path });
  res.status(500).json({ error: 'internal error' });
});

// ---------- start-up and graceful shutdown ----------
async function start() {
  for (let attempt = 1; ; attempt++) {
    try { await migrate(pool); break; } catch (err) {
      log('database not ready', { attempt, error: err.message });
      if (attempt >= 30) process.exit(1);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  await loadChaos();
  setInterval(loadChaos, 2000).unref();
  const server = app.listen(cfg.port, () => {
    ready = true;
    log('festpass started', { version: cfg.version, port: cfg.port });
  });
  process.on('SIGTERM', () => {
    // fail readiness first so the Service stops routing here, then finish open requests
    shuttingDown = true;
    log('SIGTERM received, draining');
    setTimeout(() => server.close(() => pool.end().then(() => process.exit(0))), 5000);
  });
}

start();
