const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');

const base = { DATABASE_URL: 'postgres://x', PASS_SIGNING_KEY: 'k', ADMIN_TOKEN: 't', GATE_API_URL: 'http://gate' };

test('config loads when every required setting is present', () => {
  const cfg = loadConfig({ ...base, APP_VERSION: '1.0.0' });
  assert.equal(cfg.version, '1.0.0');
  assert.equal(cfg.port, 3000);
});

test('config refuses to start without the signing key', () => {
  const env = { ...base };
  delete env.PASS_SIGNING_KEY;
  assert.throws(() => loadConfig(env), /PASS_SIGNING_KEY/);
});

test('config refuses to start without the gate scanner URL', () => {
  const env = { ...base };
  delete env.GATE_API_URL;
  assert.throws(() => loadConfig(env), /GATE_API_URL/);
});
