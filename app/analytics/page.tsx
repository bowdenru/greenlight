import Link from 'next/link';
import { me } from '../lib/supabase';
import { metricoolReady, fetchPosts, fetchFollowers, type Post } from '../lib/metricool';
import {
  RANGES, NETWORK_LABEL, rangeDates, between, totals, change, byNetwork, byKind, byWeekday, byDayPart, ranked, insights,
  matchCards, seriesSummary, fmtN,
} from '../lib/analytics.mjs';
import { PostTable } from './PostTable';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Group = { key: string; posts: number; views: number; interactions: number; avgViews: number; engagement: number | null };

const pctTxt = (x: number | null) => (x == null ? '' : `${x >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(x * 100))}%`);

function Tile({ label, value, delta, hint }: { label: string; value: string; delta?: number | null; hint?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {delta != null && <span className={`tile-delta ${delta >= 0 ? 'up' : 'down'}`}>{pctTxt(delta)} <span className="muted">vs. before</span></span>}
      {hint && <span className="muted tile-hint">{hint}</span>}
    </div>
  );
}

function Bars({ groups, label }: { groups: Group[]; label: string }) {
  const max = Math.max(1, ...groups.map((g) => g.avgViews));
  const best = groups.reduce((a, g) => (g.posts && g.avgViews > (a?.avgViews ?? -1) ? g : a), null as Group | null);
  return (
    <div className="bars" role="list" aria-label={label}>
      {groups.map((g) => (
        <div key={g.key} className={`bar-row ${best?.key === g.key ? 'best' : ''}`} role="listitem">
          <span className="bar-key">{g.key}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(g.avgViews / max) * 100}%` }} /></span>
          <span className="bar-val">{g.posts ? `${fmtN(g.avgViews)} avg` : <span className="muted">no posts</span>}</span>
        </div>
      ))}
    </div>
  );
}

function Spark({ points }: { points: { value: number }[] }) {
  if (points.length < 2) return null;
  const vs = points.map((p) => p.value);
  const lo = Math.min(...vs), hi = Math.max(...vs), w = 160, h = 36;
  const d = vs.map((v, i) => `${i ? 'L' : 'M'}${((i / (vs.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join('');
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="spark"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
}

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
    fetchFollowers(range.from, range.to),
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

  const fol = Object.entries(followers.series)
    .filter(([k]) => netKey === 'all' || k === netKey)
    .map(([k, pts]) => ({ key: k, s: seriesSummary(pts) }))
    .filter((f) => f.s);
  const gained = fol.reduce((a, f) => a + (f.s!.gained ?? 0), 0);
  const allProblems = [...problems, ...followers.problems];

  const mini = (p: Post) => (
    <li key={`${p.network}${p.url}${p.date}`} className="mini-post">
      {p.thumb ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="thumb-blank" aria-hidden="true" />}
      <span>
        <span className="net">{NETWORK_LABEL[p.network]} · {p.kind} · {p.date ? new Date(p.date).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric' }) : ''}</span>
        {p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.text.slice(0, 70) || 'Open post'}</a> : <span>{p.text.slice(0, 70)}</span>}
        <span className="muted"> {fmtN(p.views ?? 0)} views · {fmtN(p.interactions)} likes, comments, shares and saves</span>
        {p.card && <> · <Link className="card-link" href={`/items/${p.card.id}`}>Greenlight card</Link></>}
      </span>
    </li>
  );

  return (
    <>
      {head}

      <section className="tiles" aria-label="Totals">
        <Tile label="Posts" value={String(t.posts)} delta={compare ? change(t.posts, tb.posts) : null} />
        <Tile label="Views" value={fmtN(t.views)} delta={compare ? change(t.views, tb.views) : null} />
        <Tile label="Likes, comments, shares, saves" value={fmtN(t.interactions)} delta={compare ? change(t.interactions, tb.interactions) : null} />
        <Tile label="Engagement" value={t.engagement == null ? '–' : `${(t.engagement * 100).toFixed(1)}%`} hint="of views led to a like, comment, share or save" />
        <Tile label="New followers" value={fol.length ? `${gained >= 0 ? '+' : ''}${fmtN(gained)}` : '–'} hint={fol.length ? 'all platforms shown' : undefined} />
      </section>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>What’s working</h2>
        {found.length ? <ul className="insights">{found.map((s) => <li key={s}>{s}</li>)}</ul>
          : <p className="muted">Not enough posts in this range to spot a pattern yet. Try a longer range.</p>}
      </section>

      <div className="two-panels">
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Best posts</h2>
          {top.length ? <ol className="mini-list">{top.map(mini)}</ol> : <p className="muted">No posts in this range.</p>}
        </section>
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Least views</h2>
          {bottom.length ? <ol className="mini-list">{bottom.map(mini)}</ol> : <p className="muted">Needs more than 5 posts to compare.</p>}
        </section>
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>By platform</h2>
        <div className="scroll"><table>
          <thead><tr><th>Platform</th><th>Posts</th><th>Views</th><th>Views per post</th><th>Likes, comments, shares, saves</th><th>Engagement</th></tr></thead>
          <tbody>{(byNetwork(posts) as Group[]).map((g) => (
            <tr key={g.key}><td><b>{NETWORK_LABEL[g.key]}</b></td><td>{g.posts}</td><td>{fmtN(g.views)}</td><td>{fmtN(g.avgViews)}</td><td>{fmtN(g.interactions)}</td>
              <td>{g.engagement == null ? '–' : `${(g.engagement * 100).toFixed(1)}%`}</td></tr>
          ))}</tbody>
        </table></div>
      </section>

      <div className="two-panels">
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Best day to post</h2>
          <p className="muted" style={{ marginTop: 0 }}>Average views per post, by the day it went out.</p>
          <Bars groups={byWeekday(posts) as Group[]} label="Average views by day" />
        </section>
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Best time to post</h2>
          <p className="muted" style={{ marginTop: 0 }}>Park time. Morning 5–11, midday 11–2, afternoon 2–5, evening 5–9, night 9–5.</p>
          <Bars groups={byDayPart(posts) as Group[]} label="Average views by time of day" />
        </section>
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>By type</h2>
        <Bars groups={byKind(posts) as Group[]} label="Average views by type of post" />
      </section>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Followers</h2>
        {fol.length ? (
          <div className="followers">
            {fol.map(({ key, s }) => (
              <div key={key} className="fol">
                <span className="tile-label">{NETWORK_LABEL[key]}</span>
                <span className="tile-value">{fmtN(s!.end)}</span>
                <span className={`tile-delta ${s!.gained >= 0 ? 'up' : 'down'}`}>{s!.gained >= 0 ? '+' : ''}{fmtN(s!.gained)} in this range</span>
                <Spark points={s!.points} />
              </div>
            ))}
          </div>
        ) : <p className="muted">No follower numbers for this range.</p>}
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
      <p className="muted">Numbers come from Metricool and refresh every 15 minutes. Views on photo posts count how many times they were seen.</p>
    </>
  );
}
