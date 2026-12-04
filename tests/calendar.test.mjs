import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weeklyMinimum, parseMonth, monthWeeks, shiftMonth, weekCheck } from '../app/lib/calendar.mjs';

test('posting minimum is 4 a week Apr–Oct and 2 a week Nov–Mar', () => {
  assert.equal(weeklyMinimum('2026-04-01'), 4);
  assert.equal(weeklyMinimum('2026-10-31'), 4);
  assert.equal(weeklyMinimum('2026-11-01'), 2);
  assert.equal(weeklyMinimum('2027-03-31'), 2);
});

test('month parsing falls back on bad input', () => {
  assert.deepEqual(parseMonth('2026-12', null), { year: 2026, month: 12 });
  assert.deepEqual(parseMonth('2026-13', { year: 1, month: 1 }), { year: 1, month: 1 });
  assert.deepEqual(parseMonth(undefined, { year: 2, month: 2 }), { year: 2, month: 2 });
});

test('December 2026 is 5 Sunday-first weeks from Nov 29 to Jan 2', () => {
  const w = monthWeeks(2026, 12);
  assert.equal(w.length, 5);
  assert.equal(w[0][0], '2026-11-29');
  assert.equal(w[4][6], '2027-01-02');
  assert.ok(w.every((week) => week.length === 7));
});

test('February 2026 starts on a Sunday and has exactly 4 weeks', () => {
  const w = monthWeeks(2026, 2);
  assert.equal(w.length, 4);
  assert.equal(w[0][0], '2026-02-01');
  assert.equal(w[3][6], '2026-02-28');
});

test('months shift across years', () => {
  assert.equal(shiftMonth(2026, 12, 1), '2027-01');
  assert.equal(shiftMonth(2026, 1, -1), '2025-12');
});

test('a week counts posting days, not posts', () => {
  const week = monthWeeks(2026, 12)[1]; // Dec 6–12
  const items = [{ post_on: '2026-12-08' }, { post_on: '2026-12-08' }, { post_on: '2026-12-12' }];
  assert.deepEqual(weekCheck(week, items), { have: 2, need: 2, ok: true });
  assert.deepEqual(weekCheck(week, items.slice(0, 2)), { have: 1, need: 2, ok: false });
});
