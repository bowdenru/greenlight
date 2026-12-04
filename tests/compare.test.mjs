import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordDiff, versionChanges } from '../app/lib/compare.mjs';

const CHECKS = [['check_real_photos', 'Real photos'], ['check_no_closed', 'No closed attractions']];

test('word diff marks added and removed words, keeping the rest', () => {
  assert.deepEqual(wordDiff('Winter in Zion, $699 a month.', 'Winter in Zion, $699 a month. No pet fees.'), [
    { type: 'same', text: 'Winter in Zion, $699 a month.' },
    { type: 'add', text: ' No pet fees.' },
  ]);
  assert.deepEqual(wordDiff('Steam rising over the pool', 'Steam rising over the hot tub'), [
    { type: 'same', text: 'Steam rising over the ' },
    { type: 'del', text: 'pool' },
    { type: 'add', text: 'hot tub' },
  ]);
});

test('identical captions have no changes', () => {
  assert.deepEqual(wordDiff('Same words', 'Same words'), [{ type: 'same', text: 'Same words' }]);
});

test('version changes list the caption, media and every check that flipped', () => {
  const v1 = { caption: 'A', media_url: 'x.png', check_real_photos: false, check_no_closed: true };
  const v2 = { caption: 'A', media_url: 'y.png', check_real_photos: true, check_no_closed: true };
  const c = versionChanges(v1, v2, CHECKS);
  assert.equal(c.captionChanged, false);
  assert.equal(c.mediaChanged, true);
  assert.deepEqual(c.checks, [{ label: 'Real photos', now: true }]);
  assert.equal(c.any, true);
  assert.equal(versionChanges(v1, v1, CHECKS).any, false);
});
