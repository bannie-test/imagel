import test from 'node:test';
import assert from 'node:assert/strict';
import { makePinRecord, verifyPin, pinKey, seal, unseal, validPin, lockoutMs } from '../src/pin.js';

test('pin format', () => {
  assert.ok(validPin('1234') && validPin('12345678'));
  assert.ok(!validPin('123') && !validPin('12a4') && !validPin('123456789'));
});

test('pin record verifies only the right pin and does not contain it', async () => {
  const rec = await makePinRecord('2580', 1000);
  assert.equal(await verifyPin('2580', rec), true);
  assert.equal(await verifyPin('2581', rec), false);
  assert.ok(!JSON.stringify(rec).includes('2580'));
});

test('tokens sealed with the pin key round-trip, wrong pin cannot open', async () => {
  const rec = await makePinRecord('4711', 1000);
  const sealed = await seal(await pinKey('4711', rec), { facebook: 'EAAG-secret' });
  assert.ok(!JSON.stringify(sealed).includes('EAAG'));
  assert.deepEqual(await unseal(await pinKey('4711', rec), sealed), { facebook: 'EAAG-secret' });
  await assert.rejects(unseal(await pinKey('4712', rec), sealed));
});

test('lockout grows after 5 misses', () => {
  assert.equal(lockoutMs(4), 0);
  assert.equal(lockoutMs(5), 30e3);
  assert.equal(lockoutMs(6), 60e3);
  assert.equal(lockoutMs(30), 15 * 60e3);
});
