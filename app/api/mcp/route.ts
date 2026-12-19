import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { tokenClient, CHECKS, SUPABASE_URL, SUPABASE_ANON_KEY } from '../../lib/supabase';
import { keyFromRequest, keyMatches, toolAllowed, isPersonalKey, TOOL_ROLES } from '../../lib/mcp-auth.mjs';
import { friendly } from '../../lib/friendly.mjs';
import { brandIssues, legalLine } from '../../lib/brand.mjs';

/** Brand words to fix in a caption, as one line an AI can act on. */
const brandNote = (caption: unknown) => {
  const fixes = (brandIssues(String(caption ?? '')) as { level: string; text: string }[]).map((i) => i.text);
  return fixes.length ? ` Brand check: ${fixes.join(' ')}` : ' Brand check: words look right.';
};

const BRAND_RULES = () =>
  'Brand rules (Warner Bros. and Jellystone Park Zion): always the full names Jellystone Park, Yogi Bear, Boo Boo, Cindy Bear, Ranger Smith (never "Yogi" or "Jellystone" alone); ' +
  '™ on the first plain use (Jellystone Park™, Yogi Bear™), never on a possessive (Yogi Bear\'s); never plural ("Jellystone Parks"); never split a name across lines. ' +
  'Characters never endorse anything and never appear with alcohol, smoking, weapons or danger. No other brands or characters in shots. Real park footage only, no AI-made or AI-altered park imagery. ' +
  'Posts are experience-focused for families with kids 6 to 12, water attractions first. Legal line where required: ' + legalLine();

export const dynamic = 'force-dynamic';

// Greenlight MCP server (Streamable HTTP, stateless, JSON responses).
// Two locks:
//  1. A server password: MCP_KEY, set in Vercel. Clients send it as "Authorization: Bearer <key>"
//     or ?key=<key>. Without it, nothing answers but initialize and tools/list.
//  2. The server acts as one Greenlight user: MCP_USER_EMAIL / MCP_USER_PASSWORD, set in Vercel.
//     It signs in as that user, reads that user's role from the database, and checks the role
//     before each tool runs (TOOL_ROLES). Then the database checks the rule and RLS again.
// The model can't claim a role: the role comes only from the profile of the configured user.
//
// Personal keys (gl_…, made on the Connect to Claude page) replace both locks: the database
// checks the key and runs each tool as its owner, so each person's Claude has their role only.
// This server never uses the service key.

const PROTOCOL = '2025-06-18';

const checkProps = Object.fromEntries(
  CHECKS.map(([k, label]) => [k, { type: 'boolean', description: `Brand check: ${label}` }]),
);

const TOOLS = [
  {
    name: 'get_item',
    title: 'Read everything about one item',
    description:
      'Read one Greenlight item in full: name, status, type, due and post dates, platforms, the request details ' +
      '(shot list, cast, music, caption ideas, reference links), every version with its caption, file and brand checks, ' +
      'every review note, and every comment with the second it is pinned to.',
    inputSchema: { type: 'object', properties: { item_id: { type: 'integer' } }, required: ['item_id'] },
  },
  {
    name: 'create_item',
    title: 'Add a new item (a reel, post or request)',
    description:
      'Create a Greenlight item. A Content Manager\'s item starts in Editing; an Approver\'s starts as a Request. ' +
      'Put the full brief in details: idea, length, shot list, cast, music, caption, reference links. Returns the new item id.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Name, e.g. "Reel 8: canyon sunrise"' },
        kind: { type: 'string', enum: ['short_form', 'long_form', 'photo', 'sign', 'other'] },
        due_on: { type: 'string', description: 'Due date, YYYY-MM-DD (optional)' },
        post_on: { type: 'string', description: 'Planned post date, YYYY-MM-DD (optional)' },
        platforms: { type: 'string', description: 'e.g. "Instagram, TikTok" (optional)' },
        details: { type: 'string', description: 'The full brief (optional)' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_item',
    title: 'Edit an item\'s details',
    description:
      'Change an item\'s name, type, dates, platforms or details. Leave out anything that should stay the same. ' +
      'Posted and archived items are locked. Status is not changed here: it moves by submitting and reviewing.',
    inputSchema: {
      type: 'object',
      properties: {
        item_id: { type: 'integer' }, title: { type: 'string' },
        kind: { type: 'string', enum: ['short_form', 'long_form', 'photo', 'sign', 'other'] },
        due_on: { type: 'string' }, post_on: { type: 'string' }, platforms: { type: 'string' }, details: { type: 'string' },
      },
      required: ['item_id'],
    },
  },
  {
    name: 'add_comment',
    title: 'Comment on the latest version',
    description:
      'Leave a note on an item\'s latest version (or a given version), optionally pinned to a moment in the video in seconds.',
    inputSchema: {
      type: 'object',
      properties: {
        item_id: { type: 'integer' }, note: { type: 'string' },
        at_seconds: { type: 'number', description: 'Where in the video, in seconds (optional)' },
        version: { type: 'integer', description: 'Version number (optional; latest if left out)' },
      },
      required: ['item_id', 'note'],
    },
  },
  {
    name: 'list_items',
    title: 'List posts and promos',
    description:
      'List Greenlight posts and promos with their item number, status, post date and latest version. ' +
      'Optionally filter by status: requested, draft, in_review, changes_needed, approved, ready, posted, archived. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['requested', 'draft', 'in_review', 'changes_needed', 'approved', 'ready', 'posted', 'archived'] },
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
    name: 'review_version',
    title: 'Approve or send back the latest version',
    description:
      'Approvers only. Approve the latest version of a Greenlight post, or send it back with a note saying what to change. ' +
      'The database refuses approval if any brand check failed or if you submitted the version yourself.',
    inputSchema: {
      type: 'object',
      properties: {
        item_id: { type: 'integer' },
        decision: { type: 'string', enum: ['approved', 'changes_needed'] },
        note: { type: 'string', description: 'What to change, or why it is good to go' },
      },
      required: ['item_id', 'decision'],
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

const PERSONAL_ONLY = ['get_item', 'create_item', 'update_item', 'add_comment'];

async function callTool(name: string, args: Record<string, unknown>) {
  if (!(name in TOOL_ROLES)) return text(`Unknown tool: ${name}`, true);
  if (PERSONAL_ONLY.includes(name)) return text(`${name} needs a personal key. Make one on Greenlight's Claude page and use that connector link.`, true);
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
    return text(`Submitted v${data.number} of item ${data.item_id}. It is now in review and needs an Approver's sign-off.${brandNote(args.caption)}`);
  }

  if (name === 'mark_ready') {
    const { data, error } = await sb.from('items').update({ status: 'ready' }).eq('id', Number(args.item_id)).select('id, title, status');
    if (error) return text(`Refused by Greenlight: ${error.message}`, true);
    if (!data?.length) return text(`Item ${args.item_id} was not found, or this user can't change it.`, true);
    return text(`"${data[0].title}" is marked ready to post.`);
  }

  return text(`Unknown tool: ${name}`, true);
}

// ── Personal keys: every call goes through a database function that checks the key ──────
const anon = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function personalRole(key: string) {
  const { data, error } = await anon().rpc('mcp_whoami', { p_key: key });
  if (error || !data?.length) return null;
  return data[0] as { name: string; role: string };
}

async function personalCall(key: string, name: string, args: Record<string, unknown>) {
  if (!(name in TOOL_ROLES)) return text(`Unknown tool: ${name}`, true);
  const me = await personalRole(key);
  if (!me) return text('Refused: this Greenlight key is not valid or was revoked. Make a new one on the Connect to Claude page.', true);
  if (!toolAllowed(name, me.role)) {
    return text(`Refused by Greenlight: ${me.name} is ${me.role === 'approver' ? 'an Approver' : 'the Content Manager'}, and ${name} is only for ${TOOL_ROLES[name as keyof typeof TOOL_ROLES].map((r: string) => (r === 'approver' ? 'Approvers' : 'the Content Manager')).join(' and ')}.`, true);
  }
  const sb = anon();
  const refused = (m: string) => text(`Refused by Greenlight: ${friendly(m)}`, true);
  if (name === 'list_items') {
    const { data, error } = await sb.rpc('mcp_list_items', { p_key: key, p_status: args.status ? String(args.status) : null });
    if (error) return refused(error.message);
    if (!data?.length) return text('No items match.');
    return text((data as { id: number; title: string; status: string; post_on: string | null; latest: number | null; caption: string | null; failed_checks: string | null }[])
      .map((i) => `#${i.id} ${i.title} · ${i.status}${i.post_on ? ` · posts ${i.post_on}` : ''}` +
        (i.latest ? ` · latest v${i.latest}: "${i.caption}"${i.failed_checks ? ` · failed checks: ${i.failed_checks}` : ''}` : ' · no versions yet'))
      .join('\n'));
  }
  if (name === 'submit_version') {
    const { data, error } = await sb.rpc('mcp_submit_version', {
      p_key: key, p_item: Number(args.item_id), p_caption: String(args.caption ?? ''), p_media: args.media_url ? String(args.media_url) : null,
      c_real: args.check_real_photos === true, c_closed: args.check_no_closed === true, c_brand: args.check_brand === true,
      c_legal: args.check_legal === true, c_safe: args.check_safe_area === true,
    });
    if (error) return refused(error.message);
    return text(`Submitted v${data} of item ${args.item_id} as ${me.name}. It is now in review and needs an Approver's sign-off.${brandNote(args.caption)}`);
  }
  if (name === 'mark_ready') {
    const { error } = await sb.rpc('mcp_mark_ready', { p_key: key, p_item: Number(args.item_id) });
    if (error) return refused(error.message);
    return text(`Item ${args.item_id} is marked ready to post.`);
  }
  const d = (v: unknown) => (v ? String(v) : null);
  if (name === 'get_item') {
    const { data, error } = await sb.rpc('mcp_get_item', { p_key: key, p_item: Number(args.item_id) });
    if (error) return refused(error.message);
    return text(JSON.stringify(data, null, 2));
  }
  if (name === 'create_item') {
    const { data, error } = await sb.rpc('mcp_create_item', {
      p_key: key, p_title: String(args.title ?? ''), p_kind: d(args.kind), p_due: d(args.due_on), p_post: d(args.post_on),
      p_platforms: d(args.platforms), p_details: d(args.details),
    });
    if (error) return refused(error.message);
    return text(`Created item #${data} "${args.title}" as ${me.name}. It starts in ${me.role === 'approver' ? 'Request' : 'Editing'}.`);
  }
  if (name === 'update_item') {
    const { data, error } = await sb.rpc('mcp_update_item', {
      p_key: key, p_item: Number(args.item_id), p_title: d(args.title), p_kind: d(args.kind), p_due: d(args.due_on),
      p_post: d(args.post_on), p_platforms: args.platforms === undefined ? null : String(args.platforms),
      p_details: args.details === undefined ? null : String(args.details),
    });
    if (error) return refused(error.message);
    return text(`Updated item #${args.item_id}. It is ${String(data).replace('_', ' ')}.`);
  }
  if (name === 'add_comment') {
    const { error } = await sb.rpc('mcp_add_comment', {
      p_key: key, p_item: Number(args.item_id), p_body: String(args.note ?? ''),
      p_at: typeof args.at_seconds === 'number' ? args.at_seconds : null, p_version: typeof args.version === 'number' ? args.version : null,
    });
    if (error) return refused(error.message);
    return text(`Comment added to item #${args.item_id}${typeof args.at_seconds === 'number' ? ` at ${args.at_seconds}s` : ''} as ${me.name}.`);
  }
  if (name === 'review_version') {
    const { data, error } = await sb.rpc('mcp_review', { p_key: key, p_item: Number(args.item_id), p_decision: String(args.decision), p_note: String(args.note ?? '') });
    if (error) return refused(error.message);
    return text(`${args.decision === 'approved' ? 'Approved' : 'Sent back'} item ${args.item_id} as ${me.name}. It is now ${String(data).replace('_', ' ')}.`);
  }
  return text(`Unknown tool: ${name}`, true);
}

async function handle(msg: Rpc, unlocked: boolean, hint = '', personal: string | null = null) {
  switch (msg.method) {
    case 'initialize':
      return result(msg.id, {
        protocolVersion: (msg.params?.protocolVersion as string) ?? PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'greenlight', title: 'Greenlight · Jellystone Park Zion', version: '1.0.0' },
        instructions: 'Greenlight approval desk. Nothing can be marked ready to post until an Approver signs off on the latest version. ' + BRAND_RULES(),
      });
    case 'ping':
      return result(msg.id, {});
    case 'tools/list': {
      if (personal) {
        const me = await personalRole(personal);
        if (me) return result(msg.id, { tools: TOOLS.filter((t) => toolAllowed(t.name, me.role)) });
      }
      return result(msg.id, { tools: TOOLS });
    }
    case 'tools/call': {
      if (personal) {
        return result(msg.id, await personalCall(personal, String(msg.params?.name ?? ''), (msg.params?.arguments ?? {}) as Record<string, unknown>));
      }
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
  const personal = isPersonalKey(given?.trim()) ? given!.trim() : null;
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
    out.push(await handle(m, unlocked, hint, personal));
  }
  if (!out.length) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0]);
}

export async function GET() {
  return new Response('Greenlight MCP server: POST JSON-RPC here.', { status: 405, headers: { allow: 'POST' } });
}
