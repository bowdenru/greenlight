import { NextResponse } from 'next/server';
import { tokenClient, CHECKS } from '../../lib/supabase';

export const dynamic = 'force-dynamic';

// Greenlight MCP server (Streamable HTTP, stateless, JSON responses).
// The AI client signs in as a real Greenlight user: it sends that user's Supabase access
// token as "Authorization: Bearer <token>". Every tool call runs as that user, so the
// database's rule and Row Level Security apply exactly as they do in the web app.
// This server never uses the service key.

const PROTOCOL = '2025-06-18';

const checkProps = Object.fromEntries(
  CHECKS.map(([k, label]) => [k, { type: 'boolean', description: `Brand check: ${label}` }]),
);

const TOOLS = [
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

async function callTool(token: string, name: string, args: Record<string, unknown>) {
  const sb = tokenClient(token);
  const { data: who } = await sb.auth.getUser(token);
  if (!who.user) return text('Not signed in: the access token is missing or expired.', true);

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

async function handle(msg: Rpc, token: string | null) {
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
      if (!token) return result(msg.id, text('Not signed in: send a Greenlight access token as a Bearer token.', true));
      const name = String(msg.params?.name ?? '');
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      return result(msg.id, await callTool(token, name, args));
    }
    default:
      return fail(msg.id ?? null, -32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: Request) {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : null;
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
    out.push(await handle(m, token));
  }
  if (!out.length) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0]);
}

export async function GET() {
  return new Response('Greenlight MCP server: POST JSON-RPC here.', { status: 405, headers: { allow: 'POST' } });
}
