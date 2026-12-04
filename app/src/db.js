const { Pool } = require('pg');

function makePool(url) {
  return new Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30000 });
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  category   TEXT NOT NULL,
  venue      TEXT NOT NULL,
  starts_at  TIMESTAMPTZ NOT NULL,
  capacity   INT  NOT NULL CHECK (capacity > 0),
  blurb      TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS registrations (
  id         SERIAL PRIMARY KEY,
  event_id   TEXT NOT NULL REFERENCES events(id),
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  reg_no     TEXT NOT NULL,
  code       TEXT NOT NULL UNIQUE,
  signature  TEXT NOT NULL,
  served_by  TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, email)
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
  id          SERIAL PRIMARY KEY,
  alertname   TEXT NOT NULL,
  status      TEXT NOT NULL,
  severity    TEXT,
  summary     TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS summaries (
  id            SERIAL PRIMARY KEY,
  run_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  registrations INT NOT NULL,
  seats_left    INT NOT NULL,
  busiest_event TEXT
);
`;

// Several pods start at once, so the schema is created under an advisory lock.
async function migrate(pool) {
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(2027)');
    await c.query(SCHEMA);
    await c.query(`INSERT INTO settings (key, value) VALUES ('chaos', '{"errorRate":0,"delayMs":0}')
                   ON CONFLICT (key) DO NOTHING`);
  } finally {
    await c.query('SELECT pg_advisory_unlock(2027)').catch(() => {});
    c.release();
  }
}

const EVENTS = [
  ['battle-of-bands', 'Battle of the Bands', 'Music', 'Main Stage', '2027-02-12T18:00:00+05:30', 400,
    'Twelve college bands, one trophy. Original sets only.'],
  ['hack-24', 'Hack/24', 'Tech', 'Block IV Labs', '2027-02-12T09:00:00+05:30', 120,
    'A 24-hour build sprint. Teams of three, mentors on call.'],
  ['street-dance', 'Street Dance Face-off', 'Dance', 'Open Air Theatre', '2027-02-13T16:00:00+05:30', 250,
    'Crews battle in knockout rounds judged by the crowd and a panel.'],
  ['pro-show', 'Pro Show Night', 'Headliner', 'Main Ground', '2027-02-14T19:30:00+05:30', 3000,
    'Closing night concert. One pass per student, ID checked at the gate.'],
  ['quiz-bowl', 'Quiz Bowl', 'Literary', 'Auditorium', '2027-02-13T11:00:00+05:30', 150,
    'Pop culture, science and campus trivia. Teams of two.'],
  ['film-sprint', '48h Film Sprint', 'Media', 'Media Studio', '2027-02-12T10:00:00+05:30', 60,
    'Shoot and edit a five-minute short around a theme revealed at kickoff.'],
  ['treasure-hunt', 'Campus Treasure Hunt', 'Adventure', 'Starts at Gate 2', '2027-02-13T14:00:00+05:30', 200,
    'Clues hidden across all four blocks. Bring a charged phone.'],
  ['fashion-walk', 'Threads: Fashion Walk', 'Fashion', 'Main Auditorium', '2027-02-14T15:00:00+05:30', 300,
    'Sustainable fashion showcase with student designers.'],
];

async function seed(pool) {
  for (const e of EVENTS) {
    await pool.query(
      `INSERT INTO events (id, title, category, venue, starts_at, capacity, blurb)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`, e);
  }
  return EVENTS.length;
}

module.exports = { makePool, migrate, seed, EVENTS };
