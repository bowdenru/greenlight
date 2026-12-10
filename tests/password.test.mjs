import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNewPassword } from '../app/lib/password.mjs';

test('new password must be at least 10 characters', () => {
  assert.match(checkNewPassword('short1', 'short1'), /10 characters/);
});
test('both boxes must match', () => {
  assert.match(checkNewPassword('longenough123', 'longenough124'), /match/);
});
test('the old demo password is refused', () => {
  assert.match(checkNewPassword('12345678901', '12345678901'), /too easy/);
});
test('a good password passes', () => {
  assert.equal(checkNewPassword('Zion-red-rock-42', 'Zion-red-rock-42'), null);
});
