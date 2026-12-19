// Talks to Metricool's scheduler. Server-only: the token lives in Vercel (METRICOOL_TOKEN), never in the browser.
// Docs: help.metricool.com "Basic guide for API integration".
import { normalizePost, dedupe, windows, parkOffset, parseSeries } from './analytics.mjs';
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

// ── Analytics (read only). Answers are cached for 15 minutes so the page stays quick. ──

async function read(path: string): Promise<unknown> {
  const c = creds();
  if (!c) throw new Error('Metricool isn’t connected yet.');
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch(`${BASE}${path}${sep}blogId=${c.blogId}&userId=${c.userId}`, {
    headers: { 'X-Mc-Auth': c.token }, next: { revalidate: 900 },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Metricool said no (${r.status}): ${text.slice(0, 160)}`);
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

const POST_SOURCES: [string, string, string][] = [
  ['instagram', 'reels', '/v2/analytics/reels/instagram'], ['instagram', 'posts', '/v2/analytics/posts/instagram'],
  ['facebook', 'reels', '/v2/analytics/reels/facebook'], ['facebook', 'posts', '/v2/analytics/posts/facebook'],
  ['tiktok', 'videos', '/v2/analytics/posts/tiktok'], ['youtube', 'videos', '/v2/analytics/posts/youtube'],
];
export type Post = ReturnType<typeof normalizePost> & { card?: { id: number; title: string } };
export type Sample = { source: string; keys: string[]; first: unknown };

/** Every post published between two days (park time), from all four networks. */
export async function fetchPosts(from: string, to: string) {
  const posts: Post[] = [];
  const problems: string[] = [];
  const samples: Sample[] = [];
  await Promise.all(POST_SOURCES.map(async ([network, source, path]) => {
    try {
      for (const [a, b] of windows(from, to, 90)) {
        const res = (await read(`${path}?from=${a}T00%3A00%3A00&to=${b}T23%3A59%3A59`)) as { data?: unknown[] } | unknown[];
        const rows = (Array.isArray(res) ? res : (res?.data ?? [])) as Record<string, unknown>[];
        if (rows.length && !samples.find((s) => s.source === `${network} ${source}`))
          samples.push({ source: `${network} ${source}`, keys: Object.keys(rows[0]), first: rows[0] });
        for (const raw of rows) posts.push(normalizePost(raw, network, source));
      }
    } catch (e) {
      problems.push(`${network} ${source}: ${(e as Error).message}`);
    }
  }));
  return { posts: dedupe(posts) as Post[], problems, samples };
}

const FOLLOWERS: [string, string][] = [
  ['instagram', 'metric=followers&subject=account&network=instagram'],
  ['facebook', 'metric=pageFollows&subject=account&network=facebook'],
  ['tiktok', 'metric=followers_count&subject=account&network=tiktok'],
];

/** Follower counts over a range, per network. */
export async function fetchFollowers(from: string, to: string) {
  const out: Record<string, { date: string; value: number }[]> = {};
  const problems: string[] = [];
  const tz = encodeURIComponent('America/Denver');
  await Promise.all([
    ...FOLLOWERS.map(async ([network, q]) => {
      try {
        const f = encodeURIComponent(`${from}T00:00:00${parkOffset(from)}`), t = encodeURIComponent(`${to}T23:59:59${parkOffset(to)}`);
        out[network] = parseSeries(await read(`/v2/analytics/timelines?${q}&from=${f}&to=${t}&timezone=${tz}`));
      } catch (e) { problems.push(`${network} followers: ${(e as Error).message}`); }
    }),
    (async () => {
      try {
        const res = await read(`/stats/timeline/yttotalSubscribers?start=${from.replace(/-/g, '')}&end=${to.replace(/-/g, '')}&timezone=${tz}`);
        out.youtube = parseSeries(res);
        if (!out.youtube.length) problems.push(`youtube subscribers: no numbers (${JSON.stringify(res).slice(0, 160)})`);
      } catch (e) { problems.push(`youtube subscribers: ${(e as Error).message}`); }
    })(),
  ]);
  return { series: out, problems };
}
