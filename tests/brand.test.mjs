import test from 'node:test';
import assert from 'node:assert/strict';
import { brandIssues, legalLine } from '../app/lib/brand.mjs';

const has = (list, re) => list.some((i) => re.test(i.text));

test('brand check: short character names and the park name', () => {
  const r = brandIssues("Santa and Yogi's hot cocoa at Jellystone Park™ Zion");
  assert.ok(has(r, /Yogi Bear/), JSON.stringify(r));
  assert.ok(has(brandIssues('See you at Jellystone this weekend'), /Jellystone Park/));
  assert.ok(has(brandIssues('Cindy says hi'), /Cindy Bear/));
  assert.ok(has(brandIssues('Ask a Ranger'), /Ranger Smith/));
  assert.ok(has(brandIssues('Boo Boo Bear is here'), /Boo Boo/));
});

test('brand check: ™ on the first plain use, never on a possessive, never plural', () => {
  assert.ok(has(brandIssues('Fun at Jellystone Park Zion'), /™/));
  assert.equal(brandIssues('Fun at Jellystone Park™ Zion. Jellystone Park is the best.').filter((i) => i.level === 'fix').length, 0);
  assert.ok(has(brandIssues('Yogi Bear™ and Yogi Bear™’s friends at Jellystone Park™'), /possessive/i));
  assert.equal(brandIssues("Yogi Bear's cocoa at Jellystone Park™").filter((i) => /Yogi Bear/.test(i.text) && i.level === 'fix').length, 0);
  assert.ok(has(brandIssues('Visit all the Jellystone Parks™'), /plural/i));
});

test('brand check: hashtags and handles are left alone; a clean caption passes', () => {
  const ok = "Santa and Yogi Bear's hot cocoa had a little extra jingle at Jellystone Park™ Zion. #YogiBear #JellystoneZion @jellystonezion";
  assert.deepEqual(brandIssues(ok).filter((i) => i.level === 'fix'), []);
  assert.equal(legalLine(new Date('2026-12-19T12:00:00Z')), 'YOGI BEAR and all related characters and elements © & ™ Hanna-Barbera. (s26)');
  assert.match(legalLine(new Date('2027-01-02T12:00:00Z')), /\(s27\)$/);
  assert.ok(has(brandIssues('Sip of something cold, beer by the pool at Jellystone Park™'), /alcohol/i));
});
