// Smoke test against a live Greenlight address. Runs after every deploy (.github/workflows/deploy-check.yml).
// Usage: GL_URL=https://your-app.vercel.app [GL_EXPECT_VERSION=abc1234] [GL_MCP_KEY=...] node scripts/smoke.mjs
// Secrets come from the environment only; never put them in this file.
const base = (process.env.GL_URL ?? '').replace(/\/$/, '');
if (!base) throw new Error('Set GL_URL');
const results = [];
// Vercel previews sit behind Deployment Protection; its bypass secret lets this script through.
const bypass = process.env.GL_BYPASS ? { 'x-vercel-protection-bypass': process.env.GL_BYPASS } : {};
const _fetch = globalThis.fetch;
globalThis.fetch = (url, opts = {}) => _fetch(url, { ...opts, headers: { ...bypass, ...(opts.headers ?? {}) } });
const check = (name, pass, detail = '') => {
  results.push({ name, pass });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

// Wait until the expected deploy is the one answering (Vercel takes a minute after a merge).
const want = process.env.GL_EXPECT_VERSION;
let hb = {}, status = 0;
for (let i = 0; i < 30; i++) {
  const r = await fetch(`${base}/api/health`, { cache: 'no-store' });
  status = r.status; hb = await r.json().catch(() => ({}));
  if (!want || hb.version === want) break;
  await new Promise((res) => setTimeout(res, 10000));
}
if (want) check('the new deploy is live', hb.version === want, `answering ${hb.version}, expected ${want}`);
check('12. /api/health returns 200 with the database up', status === 200 && hb.database === 'up', JSON.stringify(hb));

for (const path of ['/', '/calendar', '/promotions', '/team', '/items/1']) {
  const r = await fetch(base + path, { redirect: 'manual' });
  check(`10. signed out, ${path} sends you to /login`, [302, 307, 308].includes(r.status) && /\/login/.test(r.headers.get('location') ?? ''), `${r.status} → ${r.headers.get('location')}`);
}
const login = await fetch(`${base}/login`);
check('the login page loads', login.status === 200 && /Sign in/.test(await login.text()));

const wk = await fetch(`${base}/.well-known/oauth-protected-resource`, { redirect: 'manual' });
check('MCP clients see no OAuth (404, not a login redirect)', wk.status === 404, String(wk.status));

const rpc = async (path, method, params, key) => {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return r.json();
};
const init = await rpc('/api/mcp', 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } });
check('MCP answers initialize', init.result?.serverInfo?.name === 'greenlight');
const list = await rpc('/api/mcp', 'tools/list', {});
const names = (list.result?.tools ?? []).map((t) => t.name).sort().join(', ');
check('MCP lists its 8 tools', names === 'add_comment, create_item, get_item, list_items, mark_ready, review_version, submit_version, update_item', names);
for (const [label, path, key] of [['no password', '/api/mcp', null], ['a wrong password in the path', '/api/mcp/not-the-key', null], ['a wrong Bearer password', '/api/mcp', 'not-the-key']]) {
  const r = await rpc(path, 'tools/call', { name: 'list_items', arguments: {} }, key);
  check(`MCP refuses ${label}`, r.result?.isError === true && /password/i.test(r.result?.content?.[0]?.text ?? ''));
}
const fake = await rpc('/api/mcp/gl_' + '0'.repeat(48), 'tools/call', { name: 'list_items', arguments: {} });
check('MCP refuses a made-up personal key', fake.result?.isError === true && /not valid|revoked/i.test(fake.result?.content?.[0]?.text ?? ''));
const manifest = await fetch(`${base}/manifest.webmanifest`);
check('the install manifest loads without a login', manifest.status === 200 && /Greenlight/.test(await manifest.text()));
if (process.env.GL_MCP_KEY) {
  const listed = await rpc('/api/mcp', 'tools/call', { name: 'list_items', arguments: { status: 'in_review' } }, process.env.GL_MCP_KEY);
  check('MCP with the password lists items', listed.result?.isError === false);
  const refused = await rpc('/api/mcp', 'tools/call', { name: 'mark_ready', arguments: { item_id: Number(process.env.GL_ITEM_ID ?? 3) } }, process.env.GL_MCP_KEY);
  check('11. MCP mark_ready on an unapproved item is refused by the database', refused.result?.isError === true && /not approved/i.test(refused.result?.content?.[0]?.text ?? ''));
}

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
