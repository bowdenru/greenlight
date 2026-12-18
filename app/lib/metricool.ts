// Talks to Metricool's scheduler. Server-only: the token lives in Vercel (METRICOOL_TOKEN), never in the browser.
// Docs: help.metricool.com "Basic guide for API integration".
const BASE = 'https://app.metricool.com/api';
export const NETWORKS: [string, string][] = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['youtube', 'YouTube Shorts']];

function creds() {
  const token = process.env.METRICOOL_TOKEN, userId = process.env.METRICOOL_USER_ID, blogId = process.env.METRICOOL_BLOG_ID;
  return token && userId && blogId ? { token, userId, blogId } : null;
}
export const metricoolReady = () => !!creds();

async function call(method: string, path: string, body?: unknown) {
  const c = creds();
  if (!c) throw new Error('Metricool isn’t connected yet. Add the Metricool token in Vercel first.');
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch(`${BASE}${path}${sep}blogId=${c.blogId}&userId=${c.userId}`, {
    method, headers: { 'X-Mc-Auth': c.token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Metricool said no (${r.status}): ${text.slice(0, 200)}`);
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

/** Schedules one video to the chosen networks. Returns Metricool's post id. */
export async function schedulePost(o: { title: string; caption: string; videoUrl: string; dateTime: string; networks: string[] }) {
  const body: Record<string, unknown> = {
    publicationDate: { dateTime: o.dateTime, timezone: 'America/Denver' },
    text: o.caption,
    providers: o.networks.map((network) => ({ network })),
    media: [o.videoUrl],
    saveExternalMediaFiles: true,
    autoPublish: true,
  };
  if (o.networks.includes('instagram')) body.instagramData = { type: 'REEL' };
  if (o.networks.includes('facebook')) body.facebookData = { type: 'REEL' };
  if (o.networks.includes('youtube')) body.youtubeData = { type: 'short', title: o.title.slice(0, 100) };
  if (o.networks.includes('tiktok')) body.tiktokData = { privacyOption: 'PUBLIC_TO_EVERYONE' };
  const res = await call('POST', '/v2/scheduler/posts', body);
  const id = res?.data?.id ?? res?.id ?? res?.data?.uuid;
  if (!id) throw new Error('Metricool accepted the post but did not return its id. Check the Metricool planner.');
  return String(id);
}

export const unschedulePost = (id: string) => call('DELETE', `/v2/scheduler/posts/${encodeURIComponent(id)}`);

/** 'published' once every network shows PUBLISHED; 'error' if any failed; otherwise 'pending'. */
export async function postState(id: string): Promise<'published' | 'error' | 'pending'> {
  const res = await call('GET', `/v2/scheduler/posts/${encodeURIComponent(id)}`);
  const post = res?.data ?? res;
  const statuses: string[] = (post?.providers ?? []).map((p: { status?: string; publicationStatus?: string }) => String(p.status ?? p.publicationStatus ?? ''));
  if (!statuses.length) return 'pending';
  if (statuses.some((s) => s === 'ERROR')) return 'error';
  return statuses.every((s) => s === 'PUBLISHED') ? 'published' : 'pending';
}
