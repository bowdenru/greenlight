import test from 'node:test';
import assert from 'node:assert/strict';
import { viewAs } from '../app/lib/viewas.mjs';

test('GM view: only the Content Manager can switch it on, and the real role is kept', () => {
  const cm = { id: '1', name: 'Russell', role: 'content_manager' };
  const gm = { id: '2', name: 'Emily', role: 'approver' };
  const v = viewAs(cm, 'gm');
  assert.equal(v.role, 'approver'); assert.equal(v.realRole, 'content_manager'); assert.equal(v.preview, true);
  assert.equal(viewAs(cm, undefined).role, 'content_manager');
  assert.equal(viewAs(cm, undefined).preview, false);
  assert.equal(viewAs(gm, 'gm').preview, false);           // an Approver gains nothing
  assert.equal(viewAs(null, 'gm'), null);
});
