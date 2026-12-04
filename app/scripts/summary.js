// CronJob: snapshots registrations and seats left, shown on the ops page.
const { makePool } = require('../src/db');

(async () => {
  const pool = makePool(process.env.DATABASE_URL);
  const { rows } = await pool.query(`
    SELECT e.id, e.capacity, count(r.id)::int AS taken
    FROM events e LEFT JOIN registrations r ON r.event_id = e.id GROUP BY e.id ORDER BY taken DESC`);
  const registrations = rows.reduce((s, r) => s + r.taken, 0);
  const seatsLeft = rows.reduce((s, r) => s + Math.max(0, r.capacity - r.taken), 0);
  const busiest = rows[0] && rows[0].taken > 0 ? rows[0].id : null;
  await pool.query('INSERT INTO summaries (registrations, seats_left, busiest_event) VALUES ($1,$2,$3)',
    [registrations, seatsLeft, busiest]);
  for (const r of rows) console.log(`${r.id.padEnd(16)} ${String(r.taken).padStart(5)} / ${r.capacity}`);
  console.log(`summary saved: ${registrations} passes issued, ${seatsLeft} seats left, busiest=${busiest}`);
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });
