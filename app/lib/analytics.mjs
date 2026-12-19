// Turns Metricool's per-network analytics into one simple shape, and works out what's working.
// Pure functions only (no network), so they're easy to test. Field names differ by network and
// Metricool version, so each number is looked up under several names.

export const TZ = 'America/Denver';

export const RANGES = [
  ['24h', '24 hours', 1], ['7d', 'Week', 7], ['30d', 'Month', 30], ['90d', '90 days', 90],
  ['180d', '180 days', 180], ['1y', 'Year', 365], ['3y', '3 years', 1095],
];
export const NETWORK_LABEL = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_PARTS = [['Morning', 5, 11], ['Midday', 11, 14], ['Afternoon', 14, 17], ['Evening', 17, 21], ['Night', 21, 29]];

const ymd = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** The dates (park time) a range covers, and the same-length period before it for comparison. */
export function rangeDates(key, now = new Date()) {
  const r = RANGES.find(([k]) => k === key) ?? RANGES[2];
  const days = r[2];
  const to = ymd(now);
  // 24 hours spans two calendar days; the exact cut-off is `since`.
  const from = days === 1 ? addDays(to, -1) : addDays(to, -(days - 1));
  const span = days === 1 ? 2 : days;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(span - 1));
  return { key: r[0], label: r[1], days, from, to, prevFrom, prevTo,
    since: new Date(now.getTime() - days * 86400000).toISOString(),
    prevSince: new Date(now.getTime() - 2 * days * 86400000).toISOString() };
}

/** Splits a long date range into windows of at most `size` days (Metricool answers faster in pieces). */
export function windows(from, to, size = 90) {
  const out = [];
  let a = from;
  while (a <= to) {
    const b = addDays(a, size - 1) < to ? addDays(a, size - 1) : to;
    out.push([a, b]);
    a = addDays(b, 1);
  }
  return out;
}

/** "+07:00"-style offset of a time zone (park time by default) on a given day, daylight saving included. */
export function parkOffset(day, tz = TZ) {
  const d = new Date(day + 'T12:00:00Z');
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const mins = (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - d.getTime()) / 60000;
  const sign = mins < 0 ? '-' : '+';
  const a = Math.abs(mins);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
function num(o, keys) {
  for (const k of keys) {
    let v = o?.[k];
    if (v && typeof v === 'object' && 'value' in v) v = v.value;
    if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) v = Number(v);
    if (isNum(v)) return v;
  }
  return null;
}
function str(o, keys) {
  for (const k of keys) {
    const v = o?.[k];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return '';
}

/** A date from Metricool: "2026-12-19T10:11:00" with its time zone (often Europe/Madrid), an ISO string, or epoch seconds/ms. */
export function toDate(v, tz) {
  if (v == null) return null;
  if (typeof v === 'object') return toDate(v.dateTime ?? v.date ?? v.value, v.timezone ?? tz);
  if (isNum(v)) return new Date(v < 1e12 ? v * 1000 : v);
  if (typeof v !== 'string') return null;
  if (/^\d{8}$/.test(v)) v = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}T12:00:00`;
  if (/^\d{10,13}$/.test(v)) return toDate(Number(v));
  const ok = (d) => (Number.isNaN(+d) ? null : d);
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(v)) return ok(new Date(v.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')));
  // No offset: the time is in the zone Metricool names, or park time if it names none.
  const local = v.length <= 10 ? `${v}T12:00:00` : v;
  const zone = tz ?? TZ;
  if (zone === 'UTC') return ok(new Date(local + 'Z'));
  try { return ok(new Date(local + parkOffset(local.slice(0, 10), zone))); } catch { return null; }
}

const KIND = { reels: 'Reel', posts: 'Post', videos: 'Video' };

/** One post in one simple shape, whatever network it came from. */
export function normalizePost(raw, network, source = 'posts') {
  const likes = num(raw, ['likes', 'likeCount', 'like_count', 'reactions', 'postVideoReactions', 'post_video_likes_by_reaction_type', 'favorites']);
  const comments = num(raw, ['comments', 'commentCount', 'comment_count', 'replies']);
  const shares = num(raw, ['shares', 'shareCount', 'share_count', 'reposts']);
  const saves = num(raw, ['saved', 'saves', 'saveCount']);
  const reach = num(raw, ['reach', 'impressionsUnique', 'postImpressionsUnique', 'post_impressions_unique', 'impressionsunique', 'uniqueViews']);
  const impressions = num(raw, ['impressions', 'impressionsTotal', 'impressionCount']);
  // Photos report 0 video views; for them "views" means how many times they were seen.
  const played = num(raw, ['views', 'viewCount', 'view_count', 'blueReelsPlayCount', 'blue_reels_play_count', 'plays', 'playCount', 'videoViews', 'videoviews', 'videoViewsTotal']);
  const views = played ? played : (impressions ?? reach ?? played);
  const sum = (likes ?? 0) + (comments ?? 0) + (shares ?? 0) + (saves ?? 0);
  const interactions = num(raw, ['interactions', 'totalInteractions']) ?? sum;
  let kind = KIND[source] ?? 'Post';
  if (network === 'youtube') kind = /short/i.test(String(raw?.type ?? raw?.videoType ?? '')) || raw?.isShort ? 'Short' : 'Video';
  if (network === 'tiktok') kind = 'Video';
  const t = String(raw?.type ?? raw?.mediaType ?? raw?.media_type ?? '').toUpperCase();
  if ((network === 'instagram' || network === 'facebook') && /REEL/.test(t)) kind = 'Reel';
  if ((network === 'instagram' || network === 'facebook') && /CAROUSEL/.test(t)) kind = 'Carousel';
  const date = toDate(raw?.publishedAt ?? raw?.published ?? raw?.created ?? raw?.publicationDate ?? raw?.date ?? raw?.createTime ?? raw?.created_time ?? raw?.timestamp ?? raw?.datePublished);
  return {
    network, kind,
    id: String(raw?.postId ?? raw?.reelId ?? raw?.id ?? raw?.videoId ?? raw?.mediaId ?? raw?.url ?? ''),
    url: str(raw, ['url', 'permalink', 'reelUrl', 'watchUrl', 'link', 'shareUrl', 'share_url', 'postUrl', 'publicUrl']),
    text: str(raw, ['content', 'text', 'caption', 'message', 'title', 'description', 'videoDescription']),
    thumb: str(raw, ['imageUrl', 'thumbnailUrl', 'thumbnail', 'picture', 'image', 'coverImageUrl', 'cover_image_url', 'full_picture']),
    date: date ? date.toISOString() : null,
    views, reach, impressions, likes, comments, shares, saves, interactions,
  };
}

/** Same post scraped twice (overlapping windows, posts + reels lists): keep one. */
export function dedupe(posts) {
  const seen = new Map();
  for (const p of posts) {
    const k = `${p.network}:${p.id || p.url || p.date + p.text.slice(0, 30)}`;
    if (!seen.has(k)) seen.set(k, p);
  }
  return [...seen.values()];
}

/** Posts published between two moments (ISO strings). */
export function between(posts, since, until) {
  return posts.filter((p) => p.date && p.date >= since && p.date < until);
}

export function totals(posts) {
  const t = { posts: posts.length, views: 0, interactions: 0, likes: 0, comments: 0, shares: 0, saves: 0, reach: 0, engagement: /** @type {number | null} */ (null), avgViews: 0 };
  for (const p of posts) for (const k of ['views', 'interactions', 'likes', 'comments', 'shares', 'saves', 'reach']) t[k] += p[k] ?? 0;
  t.engagement = t.views > 0 ? t.interactions / t.views : null;
  t.avgViews = t.posts ? t.views / t.posts : 0;
  return t;
}

/** Change from the previous period as a fraction (0.25 = up 25%), or null if there's nothing to compare. */
export const change = (now, before) => (before > 0 ? (now - before) / before : null);

function groupBy(posts, keyOf, keys) {
  const m = new Map((keys ?? []).map((k) => [k, []]));
  for (const p of posts) { const k = keyOf(p); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  return [...m.entries()].map(([key, list]) => ({ key, ...totals(list) }));
}

const parkHour = (iso) => Number(new Date(iso).toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }));
const parkDay = (iso) => DAYS.indexOf(new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' }));
export const dayPartOf = (h) => (DAY_PARTS.find(([, a, b]) => (h >= a && h < b) || (h + 24 >= a && h + 24 < b)) ?? DAY_PARTS[4])[0];

export const byNetwork = (posts) => groupBy(posts, (p) => p.network, Object.keys(NETWORK_LABEL)).filter((g) => g.posts > 0);
export const byKind = (posts) => groupBy(posts, (p) => p.kind).sort((a, b) => b.avgViews - a.avgViews);
export const byWeekday = (posts) => groupBy(posts.filter((p) => p.date), (p) => DAYS[parkDay(p.date)], DAYS);
export const byDayPart = (posts) => groupBy(posts.filter((p) => p.date), (p) => dayPartOf(parkHour(p.date)), DAY_PARTS.map(([n]) => n));

export function ranked(posts, n = 5) {
  const scored = posts.filter((p) => p.views != null || p.interactions > 0);
  const by = [...scored].sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || b.interactions - a.interactions);
  return { top: by.slice(0, n), bottom: by.length > n ? by.slice(-n).reverse() : [] };
}

const pct = (x) => `${Math.round(x * 100)}%`;
const times = (x) => (x >= 10 ? `${Math.round(x)}×` : `${x.toFixed(1)}×`);
const fmtN = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
export { fmtN };

/** Plain-language findings, strongest first. Only says something when there's enough to go on. */
export function insights(posts) {
  const out = [];
  if (posts.length < 2) return out;
  const all = totals(posts);
  const nets = byNetwork(posts).filter((g) => g.posts >= 2);
  if (nets.length >= 2) {
    const best = [...nets].sort((a, b) => b.avgViews - a.avgViews)[0];
    const rest = totals(posts.filter((p) => p.network !== best.key));
    if (rest.avgViews > 0 && best.avgViews > rest.avgViews * 1.2)
      out.push(`${NETWORK_LABEL[best.key]} gets the most views per post, ${times(best.avgViews / rest.avgViews)} the rest.`);
  }
  const kinds = byKind(posts).filter((g) => g.posts >= 2);
  if (kinds.length >= 2 && kinds[1].avgViews > 0 && kinds[0].avgViews > kinds[1].avgViews * 1.2)
    out.push(`${kinds[0].key}s average ${times(kinds[0].avgViews / kinds[1].avgViews)} the views of ${kinds[1].key.toLowerCase()}s.`);
  const days = byWeekday(posts).filter((g) => g.posts >= 2);
  if (days.length >= 3) {
    const s = [...days].sort((a, b) => b.avgViews - a.avgViews);
    if (s[0].avgViews > all.avgViews * 1.15) out.push(`${s[0].key} is the best day to post. ${s[s.length - 1].key} is the weakest.`);
  }
  const parts = byDayPart(posts).filter((g) => g.posts >= 2);
  if (parts.length >= 2) {
    const s = [...parts].sort((a, b) => b.avgViews - a.avgViews);
    if (s[0].avgViews > all.avgViews * 1.15) out.push(`${s[0].key} posts get the most views.`);
  }
  const { top } = ranked(posts, 1);
  if (top[0] && top[0].views && all.avgViews > 0 && top[0].views > all.avgViews * 2)
    out.push(`Your top post got ${times(top[0].views / all.avgViews)} the usual views. Make more like it.`);
  const shareRate = all.views > 0 ? all.shares / all.views : 0;
  const saveRate = all.views > 0 ? all.saves / all.views : 0;
  if (all.views > 500 && shareRate >= 0.01) out.push(`Shares are strong: ${(shareRate * 100).toFixed(1)}% of views.`);
  else if (all.views > 2000 && shareRate < 0.003) out.push('Few people share. Ask viewers to tag who they’d bring.');
  if (all.views > 500 && saveRate >= 0.01) out.push(`Saves are strong: ${(saveRate * 100).toFixed(1)}% of views.`);
  return out.slice(0, 3);
}

/** Links each post to the Greenlight card it came from by matching the caption's opening words. */
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function matchCards(posts, cards) {
  const keyed = cards.filter((c) => c.caption && norm(c.caption).length >= 12).map((c) => ({ ...c, k: norm(c.caption).slice(0, 40) }));
  return posts.map((p) => {
    const t = norm(p.text);
    const hit = t.length >= 12 ? keyed.find((c) => t.startsWith(c.k) || c.k.startsWith(t.slice(0, 40))) : null;
    return hit ? { ...p, card: { id: hit.id, title: hit.title } } : p;
  });
}

/** First and last value of a follower series, and the change between them. */
export function seriesSummary(points) {
  const pts = points.filter((p) => isNum(p.value)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!pts.length) return null;
  return { start: pts[0].value, end: pts[pts.length - 1].value, gained: pts[pts.length - 1].value - pts[0].value, points: pts };
}

/** Metricool timelines come as {data:[{values:[{dateTime,value}]}]} or as [[time, value], ...]. */
export function parseSeries(res) {
  const rows = [];
  const push = (d, v) => { const date = toDate(d); const value = typeof v === 'string' ? Number(v) : v; if (date && !Number.isNaN(+date) && isNum(value)) rows.push({ date: date.toISOString(), value }); };
  const data = res?.data ?? res;
  if (Array.isArray(data)) {
    for (const row of data) {
      if (Array.isArray(row)) push(row[0], row[1]);
      else if (row && Array.isArray(row.values)) for (const v of row.values) push(v.dateTime ?? v.date, v.value);
      else if (row && ('value' in row)) push(row.dateTime ?? row.date, row.value);
    }
  }
  return rows;
}

// ── Time series for the charts (YouTube Studio style: this period vs. the one before) ──
export const NETWORK_ORDER = ['instagram', 'facebook', 'tiktok', 'youtube'];
/** Fixed platform colours, checked for colour-blind separation on the paper background. */
export const NET_COLOR = { instagram: '#257de0', facebook: '#f47230', tiktok: '#00b894', youtube: '#f2a600' };

/** Bucket size for a range: hours for 24h, days up to 180 days, weeks for a year, months for 3 years. */
export const bucketUnit = (days) => (days <= 1 ? 'hour' : days <= 180 ? 'day' : days <= 365 ? 'week' : 'month');
const UNIT_MS = { hour: 3600000, day: 86400000, week: 7 * 86400000 };

/** Start times (ms) of each bucket from `since` to `until`. Months follow the calendar in park time. */
export function bucketStarts(since, until, unit) {
  const a = Date.parse(since), b = Date.parse(until);
  const out = [];
  if (unit === 'month') {
    let d = new Date(a);
    while (d.getTime() < b) {
      out.push(d.getTime());
      const n = new Date(d); n.setUTCMonth(n.getUTCMonth() + 1); d = n;
    }
    return out;
  }
  for (let t = a; t < b; t += UNIT_MS[unit]) out.push(t);
  return out;
}

const indexOf = (starts, t) => {
  if (t < starts[0]) return -1;
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= t) lo = mid; else hi = mid - 1; }
  return lo;
};

/** Net new followers per platform per bucket, from each platform's running total. */
function followerDeltas(series, starts, untilMs) {
  const out = starts.map(() => ({}));
  for (const [net, pts] of Object.entries(series ?? {})) {
    const s = [...pts].sort((x, y) => (x.date < y.date ? -1 : 1));
    for (let i = 1; i < s.length; i++) {
      const t = Date.parse(s[i].date);
      if (t >= untilMs) continue;
      const k = indexOf(starts, t);
      if (k < 0) continue;
      out[k][net] = (out[k][net] ?? 0) + (s[i].value - s[i - 1].value);
    }
  }
  return out;
}

/**
 * One row per bucket: this period's numbers, the same slot in the period before, and a per-platform split.
 * Views are counted on the day a post went out (Metricool gives each post's total, not views per day).
 */
export function buildSeries({ posts, prevPosts, followers, since, until, prevSince, days }) {
  const unit = bucketUnit(days);
  const starts = bucketStarts(since, until, unit);
  const shift = Date.parse(since) - Date.parse(prevSince);
  const blank = () => ({ views: 0, interactions: 0, posts: 0, followers: 0 });
  const rows = starts.map((t) => ({ t, cur: blank(), prev: blank(), net: Object.fromEntries(NETWORK_ORDER.map((n) => [n, blank()])) }));
  const untilMs = Date.parse(until);
  for (const p of posts) {
    if (!p.date) continue;
    const k = indexOf(starts, Date.parse(p.date)); if (k < 0 || Date.parse(p.date) >= untilMs) continue;
    for (const target of [rows[k].cur, rows[k].net[p.network] ?? blank()]) {
      target.views += p.views ?? 0; target.interactions += p.interactions ?? 0; target.posts += 1;
    }
  }
  for (const p of prevPosts ?? []) {
    if (!p.date) continue;
    const t = Date.parse(p.date) + shift;
    const k = indexOf(starts, t); if (k < 0 || t >= untilMs) continue;
    rows[k].prev.views += p.views ?? 0; rows[k].prev.interactions += p.interactions ?? 0; rows[k].prev.posts += 1;
  }
  const fd = followerDeltas(followers, starts, untilMs);
  const prevStarts = starts.map((t) => t - shift);
  const fdPrev = followerDeltas(followers, prevStarts, Date.parse(since));
  rows.forEach((r, k) => {
    for (const [net, d] of Object.entries(fd[k])) { r.cur.followers += d; if (r.net[net]) r.net[net].followers += d; }
    for (const d of Object.values(fdPrev[k])) r.prev.followers += d;
  });
  return { unit, rows };
}
