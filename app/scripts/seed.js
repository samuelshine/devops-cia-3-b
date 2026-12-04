// Helm post-install/post-upgrade hook: creates the schema and loads the fest's events.
const { makePool, migrate, seed } = require('../src/db');

(async () => {
  const pool = makePool(process.env.DATABASE_URL);
  for (let attempt = 1; ; attempt++) {
    try { await migrate(pool); break; } catch (err) {
      console.log(`waiting for database (attempt ${attempt}): ${err.message}`);
      if (attempt >= 30) process.exit(1);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  const n = await seed(pool);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM events');
  console.log(`seed complete: ${n} events in seed file, ${rows[0].n} events in database`);
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });
