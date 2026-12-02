// Smoke test against a live Greenlight address (SPEC "Done means" 10–12).
// Usage: GL_URL=https://your-app.vercel.app GL_MCP_KEY=... node scripts/smoke.mjs
// The MCP key is read from the environment only; never put it in this file.
const base = process.env.GL_URL;
if (!base) throw new Error('Set GL_URL');
const results = [];
const check = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`); };

const health = await fetch(`${base}/api/health`);
const hb = await health.json().catch(() => ({}));
check('12. /api/health returns 200 with the database up', health.status === 200 && hb.database === 'up', JSON.stringify(hb));

const home = await fetch(base, { redirect: 'manual' });
check('10. signed-out visitor is sent to /login', [302, 307, 308].includes(home.status) && /login/.test(home.headers.get('location') ?? ''), `${home.status} → ${home.headers.get('location')}`);

const rpc = async (method, params, token) => {
  const r = await fetch(`${base}/api/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: Math.floor(Math.random() * 1e6), method, params }),
  });
  return r.json();
};
const list = await rpc('tools/list', {});
check('MCP lists exactly two tools', list.result?.tools?.length === 2, list.result?.tools?.map((t) => t.name).join(', '));

const anonCall = await rpc('tools/call', { name: 'mark_ready', arguments: { item_id: 1 } });
check('MCP refuses a call without the server password', anonCall.result?.isError === true, anonCall.result?.content?.[0]?.text);
if (process.env.GL_MCP_KEY) {
  const refused = await rpc('tools/call', { name: 'mark_ready', arguments: { item_id: Number(process.env.GL_ITEM_ID ?? 3) } }, process.env.GL_MCP_KEY);
  check('11. MCP mark_ready on an unapproved item is refused by the database', refused.result?.isError === true && /not approved/i.test(refused.result?.content?.[0]?.text ?? ''), refused.result?.content?.[0]?.text);
}


const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
