// Who may use the Greenlight MCP server, and which tools each role may call (SPEC §2).

/** Which roles may call each MCP tool. The database enforces the rule as well; this is the first gate. */
export const TOOL_ROLES = {
  list_items: ['content_manager', 'approver'],
  get_item: ['content_manager', 'approver'],
  create_item: ['content_manager', 'approver'],
  update_item: ['content_manager', 'approver'],
  add_comment: ['content_manager', 'approver'],
  submit_version: ['content_manager'],
  mark_ready: ['content_manager'],
  review_version: ['approver'],
};

/** Personal keys (made on the Connect to Claude page) start with gl_ and act as their owner. */
export function isPersonalKey(key) {
  return typeof key === 'string' && /^gl_[0-9a-f]{48}$/.test(key);
}

/** The server password an AI client sends: "Authorization: Bearer <key>", "?key=<key>", or /api/mcp/<key>. */
export function keyFromRequest(req) {
  const auth = req.headers.get('authorization') ?? '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim() || null;
  const url = new URL(req.url);
  const fromPath = url.pathname.match(/\/api\/mcp\/([^/]+)\/?$/)?.[1];
  return url.searchParams.get('key') || (fromPath ? decodeURIComponent(fromPath) : null);
}

/** Constant-time compare; an unset server password lets nobody in. */
export function keyMatches(given, expected) {
  if (!given || !expected) return false;
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export function toolAllowed(tool, role) {
  return Boolean(role && TOOL_ROLES[tool]?.includes(role));
}
