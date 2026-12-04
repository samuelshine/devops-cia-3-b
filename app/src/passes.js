// Pure e-pass logic: no database, no HTTP, so it is easy to unit test.
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, easier to read at the gate

function makePassCode(prefix = 'KLD', rand = crypto.randomBytes) {
  const bytes = rand(8);
  let body = '';
  for (let i = 0; i < 8; i++) body += ALPHABET[bytes[i] % ALPHABET.length];
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4)}`;
}

// The signature ties a pass code to its event and holder. PBKDF2 makes forging
// passes slow, and it is also the CPU-heavy part of a registration.
function signPass(code, eventId, email, key, rounds = 20000) {
  return crypto.pbkdf2Sync(`${code}|${eventId}|${email.toLowerCase()}`, key, rounds, 16, 'sha256').toString('hex');
}

function verifyPass(pass, key, rounds = 20000) {
  const expected = signPass(pass.code, pass.event_id, pass.email, key, rounds);
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(pass.signature, 'hex'));
}

function seatsLeft(capacity, registered) {
  return Math.max(0, capacity - registered);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REG_NO = /^\d{7}$/;

function validateRegistration(body = {}) {
  const errors = [];
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const regNo = String(body.regNo || '').trim();
  if (name.length < 2) errors.push('name is required');
  if (!EMAIL.test(email)) errors.push('a valid email is required');
  if (!REG_NO.test(regNo)) errors.push('register number must be 7 digits');
  return { ok: errors.length === 0, errors, value: { name, email, regNo } };
}

module.exports = { makePassCode, signPass, verifyPass, seatsLeft, validateRegistration, ALPHABET };
