import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStep, STAGES, stageOf } from '../app/lib/nextstep.mjs';
import { ideaBlurb } from '../app/lib/ideas.mjs';

test('every status says what happens next and whose turn it is', () => {
  assert.equal(nextStep('requested', 'content_manager').turn, 'editor');
  assert.equal(nextStep('requested', 'content_manager').action, 'start');
  assert.equal(nextStep('draft', 'content_manager').action, 'upload');
  assert.equal(nextStep('draft', 'approver').action, null);              // approvers just wait
  assert.equal(nextStep('in_review', 'approver').action, 'decide');
  assert.equal(nextStep('in_review', 'content_manager').turn, 'approver');
  assert.equal(nextStep('changes_needed', 'content_manager').action, 'upload');
  assert.equal(nextStep('approved', 'approver').action, 'suggest');        // approvers suggest a day; the Content Manager schedules
  assert.equal(nextStep('approved', 'approver').turn, 'editor');
  assert.equal(nextStep('ready', 'content_manager').action, 'publish');
  assert.equal(nextStep('scheduled', 'content_manager').action, 'scheduled');
  assert.equal(nextStep('posted', 'approver').action, 'archive');
  assert.equal(nextStep('archived', 'approver').action, null);
  for (const s of ['requested', 'draft', 'in_review', 'changes_needed', 'approved', 'ready', 'scheduled', 'posted', 'archived'])
    assert.ok(nextStep(s, 'approver').title.length > 3);
});

test('the progress strip has 5 plain steps and every status maps onto one', () => {
  assert.deepEqual(STAGES, ['Request', 'Editing', 'Review', 'Approved', 'Posted']);
  assert.equal(stageOf('changes_needed'), 1);
  assert.equal(stageOf('ready'), 3);
  assert.equal(stageOf('archived'), 4);
  assert.equal(stageOf('scheduled'), 3);
});

test('idea cards show a clean one-liner without repeating the title or markdown', () => {
  assert.equal(ideaBlurb('**Hot Cocoa Bar Story** – show the winter cocoa station.'), 'show the winter cocoa station.');
  assert.equal(ideaBlurb('Just a title'), '');
});
