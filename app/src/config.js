// Reads settings from the environment (ConfigMap + Secret in Kubernetes).
// A missing required value stops the process, so a bad release fails its probes
// instead of running half-configured.
const REQUIRED = ['DATABASE_URL', 'PASS_SIGNING_KEY', 'ADMIN_TOKEN', 'GATE_API_URL'];

function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) {
    const err = new Error(`missing required setting(s): ${missing.join(', ')}`);
    err.missing = missing;
    throw err;
  }
  return {
    port: Number(env.PORT || 3000),
    version: env.APP_VERSION || 'dev',
    festName: env.FEST_NAME || 'Kaleidoscope 2027',
    festDates: env.FEST_DATES || '12-14 Feb 2027',
    databaseUrl: env.DATABASE_URL,
    signingKey: env.PASS_SIGNING_KEY,
    adminToken: env.ADMIN_TOKEN,
    gateApiUrl: env.GATE_API_URL,
    signRounds: Number(env.PASS_SIGN_ROUNDS || 20000),
    podName: env.POD_NAME || require('os').hostname(),
    nodeName: env.NODE_NAME || 'local',
  };
}

module.exports = { loadConfig, REQUIRED };
