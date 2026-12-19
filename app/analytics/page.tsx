import Link from 'next/link';
import { me } from '../lib/supabase';
import { metricoolReady, fetchPosts, fetchFollowers, type Post } from '../lib/metricool';
import {
  RANGES, NETWORK_LABEL, rangeDates, between, totals, change, byNetwork, byKind, byWeekday, byDayPart, ranked, insights,
  matchCards, fmtN, buildSeries, NETWORK_ORDER,
} from '../lib/analytics.mjs';
import { PostTable } from './PostTable';
import { Overview, Followers, HoverBars, Delta, NET_COLOR, type SeriesRow } from './Studio';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Group = { key: string; posts: number; views: number; interactions: number; avgViews: number; engagement: number | null };

export default async function Analytics({ searchParams }: { searchParams: Promise<{ r?: string; net?: string; raw?: string }> }) {
  const { r, net, raw } = await searchParams;
  const { sb } = await me();
  const range = rangeDates(r);
  const nets = ['all', ...Object.keys(NETWORK_LABEL)];
  const netKey = nets.includes(net ?? '') ? net! : 'all';
  const q = (o: { r?: string; net?: string }) => `/analytics?r=${o.r ?? range.key}${(o.net ?? netKey) !== 'all' ? `&net=${o.net ?? netKey}` : ''}`;

  const head = (
    <>
      <h1>Analytics</h1>
      <p className="sub">How Jellystone’s posts are doing on Instagram, Facebook, TikTok and YouTube, from Metricool.</p>
      <nav className="chips" aria-label="Time range">
        {(RANGES as [string, string, number][]).map(([k, label]) => <Link key={k} className="chip" href={q({ r: k })} aria-current={range.key === k ? 'true' : undefined}>{label}</Link>)}
      </nav>
      <nav className="chips" aria-label="Platform">
        {nets.map((k) => <Link key={k} className="chip" href={q({ net: k })} aria-current={netKey === k ? 'true' : undefined}>{k === 'all' ? 'All platforms' : NETWORK_LABEL[k]}</Link>)}
      </nav>
    </>
  );
  if (!metricoolReady()) return <>{head}<p className="error">Metricool isn’t connected yet, so there’s nothing to show.</p></>;

  // One fetch covers this period and the one before it (for the ▲▼ comparisons). 3 years skips the comparison.
  const compare = range.key !== '3y';
  const [{ posts: fetched, problems, samples }, followers, cardsRes] = await Promise.all([
    fetchPosts(compare ? range.prevFrom : range.from, range.to),
    fetchFollowers(compare ? range.prevFrom : range.from, range.to),
    sb.from('items').select('id, title, versions(caption, number)').in('status', ['scheduled', 'posted', 'archived', 'approved', 'ready']),
  ]);
  const cards = (cardsRes.data ?? []).map((c) => {
    const vs = ((c.versions ?? []) as { caption: string; number: number }[]).sort((a, b) => b.number - a.number);
    return { id: c.id as number, title: c.title as string, caption: vs[0]?.caption ?? '' };
  });
  const nowIso = new Date().toISOString();
  const pick = (list: Post[]) => (netKey === 'all' ? list : list.filter((p) => p.network === netKey));
  const posts = matchCards(pick(between(fetched, range.since, nowIso)), cards) as Post[];
  const before = compare ? pick(between(fetched, range.prevSince, range.since)) : [];
  const t = totals(posts), tb = totals(before);
  const found = insights(posts) as string[];
  const { top, bottom } = ranked(posts, 5) as { top: Post[]; bottom: Post[] };

  // Followers: the points inside this range for the charts, and what was gained in the period before for ▲▼.
  const fol = NETWORK_ORDER.filter((k: string) => (netKey === 'all' || k === netKey) && followers.series[k]?.length)
    .map((k: string) => {
      const pts = [...followers.series[k]].sort((a, b) => (a.date < b.date ? -1 : 1));
      const cur = pts.filter((p) => p.date >= range.since);
      const prev = pts.filter((p) => p.date >= range.prevSince && p.date < range.since);
      const base = prev.length ? prev[prev.length - 1] : null;
      return { key: k, points: base && cur.length ? [base, ...cur] : cur, before: compare && prev.length >= 2 ? prev[prev.length - 1].value - prev[0].value : null };
    })
    .filter((f) => f.points.length >= 1);
  const series = buildSeries({
    posts, prevPosts: before,
    followers: Object.fromEntries(fol.map((f) => [f.key, followers.series[f.key]])),
    since: range.since, until: nowIso, prevSince: range.prevSince, days: Number(range.days),
  }) as { unit: string; rows: SeriesRow[] };
  const sum = (k: 'followers', w: 'cur' | 'prev') => series.rows.reduce((a, r) => a + r[w][k], 0);
  const presentNets = (byNetwork(posts) as Group[]).map((g) => g.key);
  const netsBefore = Object.fromEntries((byNetwork(before) as Group[]).map((g) => [g.key, g]));
  const avg = t.avgViews || 1;
  const allProblems = [...problems, ...followers.problems];

  const mini = (p: Post, i: number) => (
    <li key={`${p.network}${p.url}${p.date}`} className="mini-post">
      <span className="rank">{i + 1}</span>
      {p.thumb ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="thumb-blank" aria-hidden="true" />}
      <span>
        <span className="net">{NETWORK_LABEL[p.network]} · {p.kind} · {p.date ? new Date(p.date).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric' }) : ''}</span>
        {p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.text.slice(0, 70) || 'Open post'}</a> : <span>{p.text.slice(0, 70)}</span>}
        <span className="mini-stats"><b>{fmtN(p.views ?? 0)}</b> views <Delta value={((p.views ?? 0) - avg) / avg} suffix="vs. your average" /></span>
        {p.card && <Link className="card-link" href={`/items/${p.card.id}`}>Greenlight card</Link>}
      </span>
    </li>
  );
  const eng = (g?: Group) => (g?.engagement == null ? null : g.engagement);

  return (
    <>
      {head}

      <Overview rows={series.rows} unit={series.unit} compare={compare} rangeLabel={`Last ${String(range.label).toLowerCase()}`} nets={presentNets}
        totals={{
          views: { now: t.views, before: compare ? tb.views : null, ok: true },
          interactions: { now: t.interactions, before: compare ? tb.interactions : null, ok: true },
          posts: { now: t.posts, before: compare ? tb.posts : null, ok: true },
          followers: { now: sum('followers', 'cur'), before: compare ? sum('followers', 'prev') : null, ok: fol.length > 0 },
        }} />

      {found.length > 0 && (
        <section className="panel working">
          <h2>What’s working</h2>
          <ul className="insights">{found.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      )}

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Followers</h2>
        <p className="muted" style={{ marginTop: 0 }}>Drag across a chart to see the count on any day.</p>
        <Followers nets={fol} />
      </section>

      <div className="two-panels">
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Top content</h2>
          {top.length ? <ol className="mini-list">{top.map(mini)}</ol> : <p className="muted">No posts in this range.</p>}
        </section>
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Least views</h2>
          {bottom.length ? <ol className="mini-list">{bottom.map(mini)}</ol> : <p className="muted">Needs more than 5 posts to compare.</p>}
        </section>
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>By platform</h2>
        <HoverBars groups={(byNetwork(posts) as Group[]).map((g) => ({ ...g, key: NETWORK_LABEL[g.key] }))} label="Average views per post by platform"
          color={(k) => NET_COLOR[Object.keys(NETWORK_LABEL).find((n) => NETWORK_LABEL[n] === k) ?? '']} />
        <div className="scroll" style={{ marginTop: 14 }}><table>
          <thead><tr><th>Platform</th><th>Posts</th><th>Views</th><th>Views per post</th><th>Likes, comments, shares, saves</th><th>Engagement</th></tr></thead>
          <tbody>{(byNetwork(posts) as Group[]).map((g) => {
            const b = netsBefore[g.key] as Group | undefined;
            const d = (a: number, c?: number) => (compare ? <Delta value={c ? (a - c) / c : null} /> : null);
            return (
              <tr key={g.key}><td><b>{NETWORK_LABEL[g.key]}</b></td>
                <td>{g.posts} {d(g.posts, b?.posts)}</td>
                <td>{fmtN(g.views)} {d(g.views, b?.views)}</td>
                <td>{fmtN(g.avgViews)} {d(g.avgViews, b?.avgViews)}</td>
                <td>{fmtN(g.interactions)} {d(g.interactions, b?.interactions)}</td>
                <td>{eng(g) == null ? '–' : `${(eng(g)! * 100).toFixed(1)}%`} {d(eng(g) ?? 0, eng(b) ?? undefined)}</td></tr>
            );
          })}</tbody>
        </table></div>
        {compare && <p className="muted" style={{ marginBottom: 0 }}>▲▼ compare with the {String(range.label).toLowerCase()} before.</p>}
      </section>

      <div className="two-panels">
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Best day to post</h2>
          <p className="muted" style={{ marginTop: 0 }}>Average views per post, by the day it went out. Tap a bar for details.</p>
          <HoverBars groups={byWeekday(posts) as Group[]} label="Average views by day" />
        </section>
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Best time to post</h2>
          <p className="muted" style={{ marginTop: 0 }}>Park time. Morning 5–11, midday 11–2, afternoon 2–5, evening 5–9, night 9–5.</p>
          <HoverBars groups={byDayPart(posts) as Group[]} label="Average views by time of day" />
        </section>
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>By type</h2>
        <HoverBars groups={byKind(posts) as Group[]} label="Average views by type of post" />
      </section>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Every post</h2>
        <PostTable rows={posts} />
      </section>

      {allProblems.length > 0 && (
        <details className="fold"><summary>Some numbers couldn’t be loaded ({allProblems.length})</summary>
          <ul className="muted">{allProblems.map((p) => <li key={p}>{p}</li>)}</ul></details>
      )}
      {raw === '1' && (
        <details className="fold" open><summary>Raw sample from Metricool (for setup checks)</summary>
          <pre className="raw">{JSON.stringify({ samples, followers: Object.fromEntries(Object.entries(followers.series).map(([k, v]) => [k, v.slice(0, 3)])) }, null, 2).slice(0, 20000)}</pre></details>
      )}
      <p className="muted">Numbers come from Metricool and refresh every 15 minutes. Views on photo posts count how many times they were seen. Views in the big chart are counted on the day a post went out.</p>
    </>
  );
}
