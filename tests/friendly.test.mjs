import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendly } from '../app/lib/friendly.mjs';

test('database errors become sentences staff can act on', () => {
  assert.match(friendly('duplicate key value violates unique constraint "promotions_promo_code_key"'), /promo code is already used/);
  assert.match(friendly('new row for relation "promotions" violates check constraint "promotions_check"'), /end date/);
  assert.match(friendly('new row violates row-level security policy for table "items"'), /Your role can’t do that/);
  assert.match(friendly('Invalid login credentials'), /don’t match/);
  assert.equal(friendly('Greenlight rule: "X" is not approved.'), '"X" is not approved.');
});
