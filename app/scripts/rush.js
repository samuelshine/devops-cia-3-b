// Registration-rush load generator, run as a Kubernetes Job inside the cluster.
// Mix: Pro Show sign-ups, gate checks of passes already issued (signature verify), event listings.
// Usage: node scripts/rush.js <baseUrl> <seconds> <concurrency>
const base = process.argv[2] || 'http://festpass';
const seconds = Number(process.argv[3] || 120);
const concurrency = Number(process.argv[4] || 20);
const stopAt = Date.now() + seconds * 1000;
const http = require('http');

// One TCP connection per request (agent: false). With keep-alive, each client stays on the
// pod it first reached, so pods added by the autoscaler would get almost no traffic.
function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(`${base}${path}`, {
      method, agent: false, timeout: 10000,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        let json = {};
        try { json = JSON.parse(raw); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, pod: res.headers['x-served-by'], json });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

// Gate scanners preload the pass list (admin token from the festpass Secret).
async function seedCodes() {
  const r = await new Promise((resolve, reject) => {
    http.get(`${base}/api/ops/passes?event=pro-show`, { headers: { 'X-Admin-Token': process.env.ADMIN_TOKEN || '' } }, (res) => {
      let raw = ''; res.on('data', (c) => { raw += c; }); res.on('end', () => resolve({ status: res.statusCode, raw }));
    }).on('error', reject);
  });
  return r.status === 200 ? JSON.parse(r.raw) : [];
}

const stats = { total: 0, byStatus: {}, pods: {}, times: [] };
let seq = 0;
const codes = [];

async function worker(id) {
  while (Date.now() < stopAt) {
    const n = ++seq;
    const t0 = Date.now();
    try {
      const pick = n % 4;
      const res = pick === 0
        ? await request('GET', '/api/events')
        : pick === 1 && codes.length
        ? await request('GET', `/api/passes/${codes[Math.floor(Math.random() * codes.length)]}`)
        : await request('POST', '/api/events/pro-show/register',
            { name: `Rush User ${id}-${n}`, email: `rush${id}.${n}.${Date.now()}@students.kld.edu`, regNo: String(2500000 + (n % 99999)) });
      if (res.status === 201 && codes.length < 500) codes.push(res.json.code);
      stats.byStatus[res.status] = (stats.byStatus[res.status] || 0) + 1;
      const pod = res.pod || '?';
      stats.pods[pod] = (stats.pods[pod] || 0) + 1;
    } catch {
      stats.byStatus.error = (stats.byStatus.error || 0) + 1;
    }
    stats.total++;
    stats.times.push(Date.now() - t0);
  }
}

const tick = setInterval(() => console.log(`[${new Date().toISOString().slice(11, 19)}] requests=${stats.total} status=${JSON.stringify(stats.byStatus)}`), 15000);
seedCodes().then((c) => { codes.push(...c); console.log(`preloaded ${c.length} pass codes for gate checks`); })
  .catch(() => {}).then(() => Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i + 1))).then(() => {
  clearInterval(tick);
  const t = stats.times.sort((a, b) => a - b);
  const pct = (p) => t[Math.min(t.length - 1, Math.floor(t.length * p))];
  console.log(`rush finished: ${stats.total} requests in ${seconds}s (${(stats.total / seconds).toFixed(1)} req/s)`);
  console.log(`status codes: ${JSON.stringify(stats.byStatus)}`);
  console.log(`latency ms: p50=${pct(0.5)} p95=${pct(0.95)} p99=${pct(0.99)}`);
  console.log(`served by ${Object.keys(stats.pods).length} pods:`);
  for (const [pod, n] of Object.entries(stats.pods).sort()) console.log(`  ${pod}  ${n}`);
}));
