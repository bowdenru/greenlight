import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Called every 30 minutes by a GitHub Actions schedule. Sends each person ONE email listing
// everything that changed since the last run. Nothing waiting = no email.
// Uses the public key only; never the service key. No password (Russell's choice): calling it early just sends the summary early.
const SITE = process.env.SITE_URL ?? 'https://greenlight-beta-ten.vercel.app';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export async function POST(req: Request) {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  // First: any Metricool posts whose time has come and that went live → mark them Posted.
  let published = 0;
  const { metricoolReady, postState } = await import('../../lib/metricool');
  if (metricoolReady()) {
    const { data: due } = await sb.rpc('due_scheduled');
    for (const d of (due ?? []) as { id: number; metricool_id: string }[]) {
      try {
        if ((await postState(d.metricool_id)) === 'published' && !(await sb.rpc('mark_published', { p_item: d.id })).error) published++;
      } catch { /* try again next run */ }
    }
  }
  const { data, error } = await sb.rpc('take_digest');
  if (error) return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 });
  const batches = (data ?? []) as { recipient: string; lines: string[]; first_at: string }[];
  const key = process.env.RESEND_API_KEY;
  let sent = 0;
  for (const b of batches) {
    if (!key) break;
    const n = b.lines.length;
    const since = new Date(b.first_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Denver' });
    const subject = `Greenlight: ${n} ${n === 1 ? 'update' : 'updates'} since ${since}`;
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.ALERT_FROM ?? 'Greenlight <greenlight@alerts.apexvisualsutah.com>',
        to: [b.recipient],
        subject,
        text: `${n} ${n === 1 ? 'thing changed' : 'things changed'} on the Greenlight board:\n\n${b.lines.map((l) => `• ${l}`).join('\n')}\n\nCheck it when you can: ${SITE}\n`,
        html: `<div style="font:15px/1.55 sans-serif;color:#1f2a22"><p><strong>${n} ${n === 1 ? 'thing changed' : 'things changed'}</strong> on the Greenlight board:</p><ul>${b.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul><p><a href="${SITE}" style="background:#2f6b45;color:#fff;padding:9px 16px;border-radius:8px;text-decoration:none;font-weight:600">Open the board</a></p><p style="font-size:12px;color:#5a6258">One summary every 30 minutes, only when something changed.</p></div>`,
      }),
    });
    if (r.ok) sent++;
  }
  return NextResponse.json({ ok: true, people: batches.length, sent, published });
}
