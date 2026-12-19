import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digestWording } from '../app/lib/digest.mjs';

test('the summary email leads with what is waiting on the reader', () => {
  const w = digestWording(['Waiting on you: Russell submitted "Yogi reel" for review', 'Russell commented on "Yogi reel": fixed'], '10:00 AM');
  assert.equal(w.subject, 'Greenlight: 1 post waiting on you');
  assert.match(w.opener, /waiting on you/);
  assert.equal(digestWording(['a', 'b'], '9:30 AM').subject, 'Greenlight: 2 updates since 9:30 AM');
  assert.equal(digestWording(['Waiting on you: x', 'Waiting on you: y'], '9 AM').subject, 'Greenlight: 2 posts waiting on you');
});
