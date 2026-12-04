const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../src/passes');

test('pass codes have the KLD-XXXX-XXXX format', () => {
  const code = p.makePassCode();
  assert.match(code, /^KLD-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
});

test('pass codes never use confusing characters', () => {
  for (let i = 0; i < 200; i++) assert.doesNotMatch(p.makePassCode(), /[01IO]/);
});

test('a signed pass verifies, a tampered pass does not', () => {
  const pass = { code: 'KLD-ABCD-EFGH', event_id: 'pro-show', email: 'a@b.edu' };
  pass.signature = p.signPass(pass.code, pass.event_id, pass.email, 'key', 1000);
  assert.equal(p.verifyPass(pass, 'key', 1000), true);
  assert.equal(p.verifyPass({ ...pass, event_id: 'hack-24' }, 'key', 1000), false);
});

test('seats left never goes below zero', () => {
  assert.equal(p.seatsLeft(100, 40), 60);
  assert.equal(p.seatsLeft(60, 60), 0);
  assert.equal(p.seatsLeft(60, 75), 0);
});

test('registration needs a name, an email and a 7-digit register number', () => {
  assert.equal(p.validateRegistration({ name: 'Samuel', email: 'sam@kld.edu', regNo: '2547149' }).ok, true);
  const bad = p.validateRegistration({ name: 'S', email: 'nope', regNo: '12' });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 3);
});

test('emails are stored in lower case', () => {
  assert.equal(p.validateRegistration({ name: 'Sam', email: 'Sam@KLD.edu', regNo: '2547149' }).value.email, 'sam@kld.edu');
});

test('a pass signed with a different key does not verify', () => {
  const pass = { code: 'KLD-WXYZ-2345', event_id: 'quiz-bowl', email: 'q@kld.edu' };
  pass.signature = p.signPass(pass.code, pass.event_id, pass.email, 'real-key', 1000);
  assert.equal(p.verifyPass(pass, 'other-key', 1000), false);
});
