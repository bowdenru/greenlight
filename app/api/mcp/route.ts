import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { tokenClient, CHECKS, SUPABASE_URL, SUPABASE_ANON_KEY } from '../../lib/supabase';
import { keyFromRequest, keyMatches, toolAllowed, TOOL_ROLES } from '../../lib/mcp-auth.mjs';

export const dynamic = 'force-dynamic';

// Greenlight MCP server (Streamable HTTP, stateless, JSON responses).
// Two locks:
//  1. A server password: MCP_KEY, set in Vercel. Clients send it as "Authorization: Bearer <key>"
//     or ?key=<key>. Without it, nothing answers but initialize and tools/list.
//  2. The server acts as one Greenlight user: MCP_USER_EMAIL / MCP_USER_PASSWORD, set in Vercel.
//     It signs in as that user, reads that user's role from the database, and checks the role
//     before each tool runs (TOOL_ROLES). Then the database checks the rule and RLS again.
// The model can't claim a role: the role comes only from the profile of the configured user.
// This server never uses the service key.

const PROTOCOL = '2025-06-18';

const checkProps = Object.fromEntries(
  CHECKS.map(([k, label]) => [k, { type: 'boolean', description: `Brand check: ${label}` }]),
);

const TOOLS = [
  {
    name: 'list_items',
    title: 'List posts and promos',
    description:
      'List Greenlight posts and promos with their item number, status, post date and latest version. ' +
      'Optionally filter by status: draft, in_review, changes_needed, approved, ready. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['draft', 'in_review', 'changes_needed', 'approved', 'ready'] },
      },
    },
  },
  {
    name: 'submit_version',
    title: 'Submit a new version for review',
    description:
      'Submit a new version of a Greenlight post or promo (by item_id) with its caption, media link and the five brand checks. ' +
      'The item goes back to "in review". Only a Content Manager can submit. Versions can never be edited afterwards.',
    inputSchema: {
      type: 'object',
      properties: {
        item_id: { type: 'integer', description: 'The item number shown in the Greenlight queue' },
        caption: { type: 'string' },
        media_url: { type: 'string', description: 'Link to the photo or video file' },
        ...checkProps,
      },
      required: ['item_id', 'caption'],
    },
  },
  {
    name: 'mark_ready',
    title: 'Mark an item ready to post',
    description:
      'Mark a Greenlight item ready to post. The database refuses this unless the latest version was approved by an Approver ' +
      'who did not submit it, with every brand check passed. Returns the refusal reason when refused.',
    inputSchema: {
      type: 'object',
      properties: { item_id: { type: 'integer' } },
      required: ['item_id'],
    },
  },
];

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> };

const result = (id: Rpc['id'], r: unknown) => ({ jsonrpc: '2.0', id, result: r });
const fail = (id: Rpc['id'], code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], isError });

let cached: { token: string; role: string | null; until: number } | null = null;

async function actingUser() {
  if (cached && cached.until > Date.now()) return cached;
  const email = process.env.MCP_USER_EMAIL;
  const password = process.env.MCP_USER_PASSWORD;
  if (!email || !password) throw new Error('The MCP server has no user configured (MCP_USER_EMAIL / MCP_USER_PASSWORD).');
  const auth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`The MCP server could not sign in: ${error?.message ?? 'no session'}`);
  const { data: profile } = await tokenClient(data.session.access_token).from('profiles').select('role').eq('id', data.user.id).single();
  cached = { token: data.session.access_token, role: profile?.role ?? null, until: Date.now() + 50 * 60 * 1000 };
  return cached;
}

async function callTool(name: string, args: Record<string, unknown>) {
  if (!(name in TOOL_ROLES)) return text(`Unknown tool: ${name}`, true);
  let me;
  try { me = await actingUser(); } catch (e) { return text((e as Error).message, true); }
  if (!toolAllowed(name, me.role)) {
    return text(`Refused by Greenlight: the MCP server acts as a ${me.role ?? 'user with no role'}, and ${name} is only for ${TOOL_ROLES[name as keyof typeof TOOL_ROLES].join(', ')}.`, true);
  }
  const sb = tokenClient(me.token);

  if (name === 'list_items') {
    let q = sb.from('items').select('id, title, status, post_on, platforms, versions(number, caption, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)').order('post_on', { ascending: true });
    if (args.status) q = q.eq('status', String(args.status));
    const { data, error } = await q;
    if (error) return text(`Refused by Greenlight: ${error.message}`, true);
    if (!data?.length) return text('No items match.');
    const lines = data.map((i) => {
      const vs = (i.versions ?? []) as { number: number; caption: string; [k: string]: unknown }[];
      const latest = vs.sort((a, b) => b.number - a.number)[0];
      const failed = latest ? CHECKS.filter(([k]) => !latest[k]).map(([, l]) => l) : [];
      return `#${i.id} ${i.title} · ${i.status}${i.post_on ? ` · posts ${i.post_on}` : ''}` +
        (latest ? ` · latest v${latest.number}: "${latest.caption}"${failed.length ? ` · failed checks: ${failed.join('; ')}` : ''}` : ' · no versions yet');
    });
    return text(lines.join('\n'));
  }

  if (name === 'submit_version') {
    const row: Record<string, unknown> = {
      item_id: Number(args.item_id),
      caption: String(args.caption ?? ''),
      media_url: args.media_url ? String(args.media_url) : null,
    };
    for (const [k] of CHECKS) row[k] = args[k] === true;
    const { data, error } = await sb.from('versions').insert(row).select('number, item_id').single();
    if (error) return text(`Refused by Greenlight: ${error.message}`, true);
    return text(`Submitted v${data.number} of item ${data.item_id}. It is now in review and needs an Approver's sign-off.`);
  }

  if (name === 'mark_ready') {
    const { data, error } = await sb.from('items').update({ status: 'ready' }).eq('id', Number(args.item_id)).select('id, title, status');
    if (error) return text(`Refused by Greenlight: ${error.message}`, true);
    if (!data?.length) return text(`Item ${args.item_id} was not found, or this user can't change it.`, true);
    return text(`"${data[0].title}" is marked ready to post.`);
  }

  return text(`Unknown tool: ${name}`, true);
}

async function handle(msg: Rpc, unlocked: boolean, hint = '') {
  switch (msg.method) {
    case 'initialize':
      return result(msg.id, {
        protocolVersion: (msg.params?.protocolVersion as string) ?? PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'greenlight', title: 'Greenlight · Jellystone Park Zion', version: '1.0.0' },
        instructions: 'Greenlight approval desk. Nothing can be marked ready to post until an Approver signs off on the latest version.',
      });
    case 'ping':
      return result(msg.id, {});
    case 'tools/list':
      return result(msg.id, { tools: TOOLS });
    case 'tools/call': {
      if (!unlocked) return result(msg.id, text(`Refused: wrong or missing MCP server password.${hint}`, true));
      const name = String(msg.params?.name ?? '');
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      return result(msg.id, await callTool(name, args));
    }
    default:
      return fail(msg.id ?? null, -32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: Request) {
  const given = keyFromRequest(req);
  const expected = process.env.MCP_KEY?.trim();
  const unlocked = keyMatches(given?.trim() ?? null, expected);
  // Lengths only, never the key: enough to tell "no key arrived" from "different key".
  const hint = ` (received ${given ? `${given.length} characters` : 'no key'}; server key ${expected ? `${expected.length} characters` : 'not set'})`;
  let body: Rpc | Rpc[];
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(fail(null, -32700, 'Parse error'), { status: 400 });
  }
  const batch = Array.isArray(body) ? body : [body];
  const out = [];
  for (const m of batch) {
    if (m.id === undefined || m.id === null) continue; // notifications get no reply
    out.push(await handle(m, unlocked, hint));
  }
  if (!out.length) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0]);
}

export async function GET() {
  return new Response('Greenlight MCP server: POST JSON-RPC here.', { status: 405, headers: { allow: 'POST' } });
}
