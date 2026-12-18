import { userClient } from './supabase';

// Email alerts through Resend. Off until RESEND_API_KEY is set in Vercel; never blocks the action.
const SITE = process.env.SITE_URL ?? 'https://greenlight-beta-ten.vercel.app';

export async function alert(role: 'approver' | 'content_manager', subject: string, line: string, itemId: number) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  try {
    const sb = await userClient();
    const { data } = await sb.rpc('alert_emails', { p_role: role });
    const to = ((data ?? []) as { email: string }[]).map((r) => r.email);
    if (!to.length) return;
    const link = `${SITE}/items/${itemId}`;
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.ALERT_FROM ?? 'Greenlight <greenlight@alerts.apexvisualsutah.com>',
        to,
        subject: `Greenlight: ${subject}`,
        text: `${line}\n\nOpen it: ${link}\n\nNothing posts until it has the green light.`,
        html: `<p style="font:15px/1.5 sans-serif">${line.replace(/</g, '&lt;')}</p><p><a href="${link}" style="background:#2f6b45;color:#fff;padding:9px 16px;border-radius:8px;text-decoration:none;font:600 15px sans-serif">Open in Greenlight</a></p><p style="font:12px sans-serif;color:#5a6258">Nothing posts until it has the green light.</p>`,
      }),
    });
  } catch {
    // An email failing must never stop the approval work itself.
  }
}
