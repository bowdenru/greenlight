import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeDates, windows, normalizePost, toDate, totals, insights, matchCards, parseSeries, seriesSummary, byWeekday, dedupe, between, change } from '../app/lib/analytics.mjs';

test('ranges cover the right days, with the same-length period before for comparison', () => {
  const now = new Date('2026-12-19T17:00:00Z'); // 10 AM park time
  const m = rangeDates('30d', now);
  assert.equal(m.to, '2026-12-19'); assert.equal(m.from, '2026-11-20');
  assert.equal(m.prevTo, '2026-11-19'); assert.equal(m.prevFrom, '2026-10-21');
  const d = rangeDates('24h', now);
  assert.equal(d.from, '2026-12-18'); assert.equal(d.since, '2026-12-18T17:00:00.000Z');
  assert.equal(rangeDates('3y', now).from, '2023-12-21');
  assert.equal(rangeDates('nonsense', now).key, '30d');
});

test('long ranges are fetched in windows that cover every day once', () => {
  const w = windows('2026-01-01', '2026-12-31', 90);
  assert.equal(w[0][0], '2026-01-01'); assert.equal(w.at(-1)[1], '2026-12-31');
  for (let i = 1; i < w.length; i++) assert.ok(w[i][0] > w[i - 1][1]);
  assert.equal(w.length, 5);
});

test('Metricool dates without an offset are park time, daylight saving included', () => {
  assert.equal(toDate({ dateTime: '2026-12-19T10:11:00', timezone: 'America/Denver' }).toISOString(), '2026-12-19T17:11:00.000Z');
  assert.equal(toDate('2026-07-04T10:00:00').toISOString(), '2026-07-04T16:00:00.000Z');
  assert.equal(toDate('2026-12-19T17:11:00Z').toISOString(), '2026-12-19T17:11:00.000Z');
  assert.equal(toDate(1797700000).toISOString(), new Date(1797700000000).toISOString());
});

test('posts from different networks come out in one shape', () => {
  const ig = normalizePost({ reelId: 'x', url: 'https://instagram.com/reel/1', content: 'Santa and Yogi agree', publishedAt: { dateTime: '2026-12-19T10:11:00', timezone: 'America/Denver' },
    videoviews: 1200, likes: 80, comments: 5, shares: 12, saved: 3, reach: 900 }, 'instagram', 'reels');
  assert.equal(ig.kind, 'Reel'); assert.equal(ig.views, 1200); assert.equal(ig.interactions, 100); assert.equal(ig.saves, 3);
  const yt = normalizePost({ videoId: 'abc', title: 'Yogi', views: '340', likes: 10, type: 'SHORT' }, 'youtube', 'posts');
  assert.equal(yt.kind, 'Short'); assert.equal(yt.views, 340); assert.equal(yt.id, 'abc');
  const photo = normalizePost({ id: 1, text: 'Pool', impressions: 500, reach: 400, likes: { value: 7 } }, 'facebook', 'posts');
  assert.equal(photo.views, 500); assert.equal(photo.likes, 7);
  assert.equal(dedupe([ig, { ...ig }]).length, 1);
});

const P = (network, kind, views, day, hour = 10, extra = {}) => ({ network, kind, views, interactions: views / 10, likes: views / 10, comments: 0, shares: 0, saves: 0, reach: 0,
  text: extra.text ?? `post ${network} ${views}`, id: `${network}${views}${day}`, url: '', thumb: '',
  date: new Date(`2026-12-${String(day).padStart(2, '0')}T${String(hour + 7).padStart(2, '0')}:00:00Z`).toISOString(), ...extra });

test('totals, comparisons and plain-language findings', () => {
  const posts = [P('tiktok', 'Video', 3000, 5), P('tiktok', 'Video', 2600, 12), P('instagram', 'Reel', 900, 6), P('instagram', 'Reel', 800, 13),
    P('instagram', 'Post', 120, 7), P('instagram', 'Post', 100, 14), P('facebook', 'Reel', 300, 8), P('facebook', 'Reel', 200, 15)];
  const t = totals(posts);
  assert.equal(t.posts, 8); assert.equal(t.views, 8020);
  assert.equal(change(150, 100), 0.5); assert.equal(change(5, 0), null);
  const found = insights(posts);
  assert.ok(found.some((s) => /TikTok gets the most views per post/.test(s)), found.join('\n'));
  assert.ok(found.some((s) => /Videos average/.test(s)), found.join('\n'));
  assert.ok(found.length <= 3, 'at most three short findings');
  assert.ok(found.every((s) => s.length <= 70), found.join('\n'));
  assert.equal(insights([posts[0]]).length, 0);                     // not enough to go on
  assert.equal(byWeekday(posts).length, 7);
  assert.equal(between(posts, '2026-12-10T00:00:00Z', '2026-12-31T00:00:00Z').length, 4);
});

test('posts link back to the Greenlight card with the same caption', () => {
  const posts = [P('instagram', 'Reel', 10, 19, 10, { text: 'Santa, the gingerbread crew and Yogi Bear™ all agree: it’s YOU. 👉🎄 Come make…' }), P('tiktok', 'Video', 5, 19, 10, { text: 'something else entirely here' })];
  const linked = matchCards(posts, [{ id: 9, title: 'Christmas Yogi reel', caption: "Santa, the gingerbread crew and Yogi Bear™ all agree: it's YOU. 👉🎄 Come make a winter memory" }]);
  assert.deepEqual(linked[0].card, { id: 9, title: 'Christmas Yogi reel' });
  assert.equal(linked[1].card, undefined);
});

test('follower timelines in either Metricool format', () => {
  const a = parseSeries({ data: [{ metric: 'followers', values: [{ dateTime: '2026-12-01T00:00:00', value: 1000 }, { dateTime: '2026-12-18T00:00:00', value: 1040 }] }] });
  assert.equal(seriesSummary(a).gained, 40);
  const b = parseSeries([['20261201', '500'], ['20261218', 512]]);
  assert.equal(seriesSummary(b).end, 512);
  assert.equal(seriesSummary([]), null);
});

test('real Metricool shapes (Dec 2026): Madrid times, Facebook photos and reels, TikTok and YouTube', () => {
  // Instagram reports in Madrid time: 22:02 in Madrid is 2:02 PM in the park.
  const ig = normalizePost({ postId: 'a', type: 'FEED_IMAGE', publishedAt: { dateTime: '2026-12-18T22:02:21', timezone: 'Europe/Madrid' }, url: 'https://www.instagram.com/p/x/',
    content: 'Winter sun', likes: 2, comments: 0, shares: 0, interactions: 2, reach: 361, saved: 0, impressionsTotal: 507, views: 507 }, 'instagram', 'posts');
  assert.equal(ig.date, '2026-12-18T21:02:21.000Z'); assert.equal(ig.views, 507);
  const fb = normalizePost({ postId: 'b', created: { dateTime: '2026-12-18T22:01:56', timezone: 'Europe/Madrid' }, link: 'https://facebook.com/p', text: 'Winter sun', type: 'photo',
    shares: 0, comments: 0, reactions: 1, impressions: 113, impressionsUnique: 71, videoViews: 0 }, 'facebook', 'posts');
  assert.equal(fb.views, 113); assert.equal(fb.likes, 1); assert.equal(fb.reach, 71);
  const reel = normalizePost({ reelId: 'c', created: { dateTime: '2026-12-17T16:55:04', timezone: 'Europe/Madrid' }, reelUrl: 'https://www.facebook.com/reel/1/', description: 'Slides',
    blueReelsPlayCount: 221, postImpressionsUnique: 0, postVideoReactions: 0 }, 'facebook', 'reels');
  assert.equal(reel.views, 221); assert.equal(reel.url, 'https://www.facebook.com/reel/1/'); assert.equal(reel.kind, 'Reel');
  const tt = normalizePost({ videoId: 'd', createTime: '2026-12-09T18:14:56+0100', shareUrl: 'https://tiktok.com/v', videoDescription: 'Christmas', likeCount: 7, commentCount: 0, shareCount: 1, viewCount: 219 }, 'tiktok', 'videos');
  assert.equal(tt.date, '2026-12-09T17:14:56.000Z'); assert.equal(tt.views, 219); assert.equal(tt.interactions, 8);
  const yt = normalizePost({ videoId: 'e', watchUrl: 'https://www.youtube.com/watch?v=e', title: '12 Days', publishedAt: { dateTime: '2026-12-09T18:15:32', timezone: 'Europe/Madrid' }, views: 361, likes: 0, videoType: 'SHORT' }, 'youtube', 'videos');
  assert.equal(yt.kind, 'Short'); assert.equal(yt.url, 'https://www.youtube.com/watch?v=e');
  assert.equal(toDate('not a date'), null);
  assert.deepEqual(parseSeries([['garbage', 5]]), []);
});

import { buildSeries, bucketUnit, bucketStarts } from '../app/lib/analytics.mjs';
test('chart series: buckets, the period before lined up underneath, and follower gains', () => {
  assert.equal(bucketUnit(1), 'hour'); assert.equal(bucketUnit(30), 'day'); assert.equal(bucketUnit(365), 'week'); assert.equal(bucketUnit(1095), 'month');
  assert.equal(bucketStarts('2026-12-01T07:00:00Z', '2026-12-08T07:00:00Z', 'day').length, 7);
  const mk = (iso, views, network = 'instagram') => ({ date: iso, views, interactions: 1, network });
  const s = buildSeries({
    posts: [mk('2026-12-02T18:00:00Z', 100), mk('2026-12-02T19:00:00Z', 50, 'tiktok'), mk('2026-12-07T18:00:00Z', 30)],
    prevPosts: [mk('2026-11-25T18:00:00Z', 40)],
    followers: { instagram: [{ date: '2026-11-24T11:00:00Z', value: 990 }, { date: '2026-11-26T11:00:00Z', value: 1000 }, { date: '2026-12-01T11:00:00Z', value: 1000 }, { date: '2026-12-03T11:00:00Z', value: 1012 }] },
    since: '2026-12-01T07:00:00Z', until: '2026-12-08T07:00:00Z', prevSince: '2026-11-24T07:00:00Z', days: 7,
  });
  assert.equal(s.unit, 'day'); assert.equal(s.rows.length, 7);
  assert.equal(s.rows[1].cur.views, 150); assert.equal(s.rows[1].cur.posts, 2);
  assert.equal(s.rows[1].net.tiktok.views, 50);
  assert.equal(s.rows[1].prev.views, 40);                   // Nov 25 lines up with Dec 2
  assert.equal(s.rows[6].cur.views, 30);
  assert.equal(s.rows[2].cur.followers, 12);                // gained by Dec 3
  assert.equal(s.rows[2].prev.followers, 10);               // gained by Nov 26, which lines up with Dec 3
});
