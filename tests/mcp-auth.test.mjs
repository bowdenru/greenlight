// MCP access rules (SPEC §2): the server needs its own password, and each tool
// checks the role the server acts as before it touches the database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyFromRequest, keyMatches, toolAllowed, isPersonalKey, TOOL_ROLES } from '../app/lib/mcp-auth.mjs';

const req = (url, headers = {}) => new Request(url, { method: 'POST', headers });

test('the server password comes from the Authorization header or ?key=', () => {
  assert.equal(keyFromRequest(req('https://x/api/mcp', { authorization: 'Bearer s3cret' })), 's3cret');
  assert.equal(keyFromRequest(req('https://x/api/mcp?key=s3cret')), 's3cret');
  assert.equal(keyFromRequest(req('https://x/api/mcp')), null);
});

test('a wrong, missing or unset password is refused', () => {
  assert.equal(keyMatches('s3cret', 's3cret'), true);
  assert.equal(keyMatches('nope', 's3cret'), false);
  assert.equal(keyMatches(null, 's3cret'), false);
  assert.equal(keyMatches('anything', undefined), false); // no password set → nobody gets in
  assert.equal(keyMatches('', ''), false);
});

test('changing tools are for the Content Manager only; anyone on staff can list', () => {
  assert.deepEqual(TOOL_ROLES, {
    list_items: ['content_manager', 'approver'],
    get_item: ['content_manager', 'approver'],
    create_item: ['content_manager', 'approver'],
    update_item: ['content_manager', 'approver'],
    add_comment: ['content_manager', 'approver'],
    submit_version: ['content_manager'],
    mark_ready: ['content_manager'],
    review_version: ['approver'],
  });
  assert.equal(toolAllowed('review_version', 'approver'), true);
  assert.equal(toolAllowed('review_version', 'content_manager'), false);
  assert.equal(toolAllowed('list_items', 'approver'), true);
  assert.equal(toolAllowed('list_items', null), false);
  assert.equal(toolAllowed('submit_version', 'content_manager'), true);
  assert.equal(toolAllowed('mark_ready', 'approver'), false);
  assert.equal(toolAllowed('submit_version', null), false);
  assert.equal(toolAllowed('delete_everything', 'content_manager'), false);
  assert.equal(toolAllowed('create_item', 'approver'), true);
  assert.equal(toolAllowed('get_item', null), false);
});

test('the server password can also be the last part of the path (/api/mcp/<key>)', () => {
  assert.equal(keyFromRequest(req('https://x/api/mcp/s3cret')), 's3cret');
  assert.equal(keyFromRequest(req('https://x/api/mcp/')), null);
});

test('personal keys are told apart from the server password', () => {
  assert.equal(isPersonalKey('gl_' + 'a'.repeat(48)), true);
  assert.equal(isPersonalKey('12345678'), false);
  assert.equal(isPersonalKey(null), false);
});
