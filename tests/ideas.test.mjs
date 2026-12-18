import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitIdeas, ideaTitle } from '../app/lib/ideas.mjs';

test('a numbered ChatGPT list becomes one idea per number, keeping each idea’s extra lines', () => {
  const text = `Here are 3 video ideas for Jellystone Zion:

1. **Canyon Sunrise Drone Reel** – 20 seconds of golden light over the red rocks.
   Hook: "Wake up here."
2. **Hot Cocoa Bar Story** – show the winter cocoa station.
3. **Pickleball Challenge** – staff vs guests.

Let me know if you want scripts!`;
  const ideas = splitIdeas(text);
  assert.equal(ideas.length, 3);
  assert.match(ideas[0], /Canyon Sunrise/);
  assert.match(ideas[0], /Wake up here/);
  assert.equal(ideaTitle(ideas[0]), 'Canyon Sunrise Drone Reel');
});

test('bullets and Grok-style dashes work too; a plain paragraph list splits on blank lines', () => {
  assert.equal(splitIdeas('- Idea one about pools\n- Idea two about cabins\n• Idea three about trails').length, 3);
  assert.equal(splitIdeas('Fall foliage time-lapse\n\nKids craft hour recap').length, 2);
  assert.equal(splitIdeas('Just one idea about a splash pad').length, 1);
  assert.equal(splitIdeas('   ').length, 0);
});

test('titles are short and clean', () => {
  assert.equal(ideaTitle('### Night sky timelapse: stars over the RV sites, 15s'), 'Night sky timelapse');
  assert.ok(ideaTitle('x'.repeat(200)).length <= 80);
});
