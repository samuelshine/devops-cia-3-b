const client = require('prom-client');

function makeMetrics(pool, cfg) {
  const register = new client.Registry();
  client.collectDefaultMetrics({ register, prefix: 'festpass_' });

  const m = {
    register,
    httpRequests: new client.Counter({
      name: 'festpass_http_requests_total', help: 'HTTP requests by method, route and status',
      labelNames: ['method', 'route', 'status'], registers: [register],
    }),
    httpDuration: new client.Histogram({
      name: 'festpass_http_request_duration_seconds', help: 'HTTP request latency',
      labelNames: ['method', 'route'], buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [register],
    }),
    registrations: new client.Counter({
      name: 'festpass_registrations_total', help: 'Passes issued, by event',
      labelNames: ['event'], registers: [register],
    }),
    rejections: new client.Counter({
      name: 'festpass_registration_rejections_total', help: 'Registrations refused, by reason',
      labelNames: ['reason'], registers: [register],
    }),
    alertsReceived: new client.Counter({
      name: 'festpass_alert_notifications_total', help: 'Alertmanager notifications received by the webhook',
      labelNames: ['alertname', 'status'], registers: [register],
    }),
    gateSync: new client.Counter({
      name: 'festpass_gate_sync_total', help: 'Passes pushed to the gate scanner service, by result',
      labelNames: ['result'], registers: [register],
    }),
    chaosErrorRate: new client.Gauge({ name: 'festpass_chaos_error_rate', help: 'Injected error ratio (0-1)', registers: [register] }),
    chaosDelay: new client.Gauge({ name: 'festpass_chaos_delay_ms', help: 'Injected delay in ms', registers: [register] }),
  };

  new client.Gauge({
    name: 'festpass_build_info', help: 'Running version (always 1)', labelNames: ['version', 'pod'],
    registers: [register],
    collect() { this.set({ version: cfg.version, pod: cfg.podName }, 1); },
  });

  // Seat gauges are read from Postgres at scrape time, so every pod reports the same numbers.
  const seats = new client.Gauge({ name: 'festpass_seats_remaining', help: 'Seats left per event', labelNames: ['event'], registers: [register] });
  const capacity = new client.Gauge({ name: 'festpass_event_capacity', help: 'Seats per event', labelNames: ['event'], registers: [register] });
  const refresh = async () => {
    try {
      const { rows } = await pool.query(
        `SELECT e.id, e.capacity, count(r.id)::int AS taken FROM events e
         LEFT JOIN registrations r ON r.event_id = e.id GROUP BY e.id`);
      for (const r of rows) {
        seats.set({ event: r.id }, Math.max(0, r.capacity - r.taken));
        capacity.set({ event: r.id }, r.capacity);
      }
    } catch { /* database down: keep the last values */ }
  };
  m.refreshSeats = refresh;
  return m;
}

module.exports = { makeMetrics };
