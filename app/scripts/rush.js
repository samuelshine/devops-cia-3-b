// Registration-rush load generator, run as a Kubernetes Job inside the cluster.
// Mix: Pro Show sign-ups, gate checks of passes already issued (signature verify), event listings.
// Usage: node scripts/rush.js <baseUrl> <seconds> <concurrency>
const base = process.argv[2] || 'http://festpass';
const seconds = Number(process.argv[3] || 120);
const concurrency = Number(process.argv[4] || 20);
const stopAt = Date.now() + seconds * 1000;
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
        ? await fetch(`${base}/api/events`)
        : pick === 1 && codes.length
        ? await fetch(`${base}/api/passes/${codes[Math.floor(Math.random() * codes.length)]}`)
        : await fetch(`${base}/api/events/pro-show/register`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: `Rush User ${id}-${n}`, email: `rush${id}.${n}.${Date.now()}@students.kld.edu`, regNo: String(2500000 + (n % 99999)) }),
          });
      const body = await res.json().catch(() => ({}));
      if (res.status === 201 && codes.length < 500) codes.push(body.code);
      stats.byStatus[res.status] = (stats.byStatus[res.status] || 0) + 1;
      const pod = res.headers.get('x-served-by') || '?';
      stats.pods[pod] = (stats.pods[pod] || 0) + 1;
    } catch {
      stats.byStatus.error = (stats.byStatus.error || 0) + 1;
    }
    stats.total++;
    stats.times.push(Date.now() - t0);
  }
}

const tick = setInterval(() => console.log(`[${new Date().toISOString().slice(11, 19)}] requests=${stats.total} status=${JSON.stringify(stats.byStatus)}`), 15000);
Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i + 1))).then(() => {
  clearInterval(tick);
  const t = stats.times.sort((a, b) => a - b);
  const pct = (p) => t[Math.min(t.length - 1, Math.floor(t.length * p))];
  console.log(`rush finished: ${stats.total} requests in ${seconds}s (${(stats.total / seconds).toFixed(1)} req/s)`);
  console.log(`status codes: ${JSON.stringify(stats.byStatus)}`);
  console.log(`latency ms: p50=${pct(0.5)} p95=${pct(0.95)} p99=${pct(0.99)}`);
  console.log(`served by ${Object.keys(stats.pods).length} pods:`);
  for (const [pod, n] of Object.entries(stats.pods).sort()) console.log(`  ${pod}  ${n}`);
});
