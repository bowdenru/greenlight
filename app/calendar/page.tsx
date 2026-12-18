import Link from 'next/link';
import { me, STATUS_LABEL } from '../lib/supabase';
import { monthWeeks, parseMonth, shiftMonth, weekCheck } from '../lib/calendar.mjs';

export const dynamic = 'force-dynamic';

type Item = { id: number; title: string; status: string; post_on: string | null };
type Promo = { id: number; name: string; promo_code: string; starts_on: string; ends_on: string };

const TZ = 'America/Denver';
const PROMO_TINTS = ['#e9dcc6', '#d9e6dc', '#dde3ef', '#efdcd6', '#e4e0ee'];

export default async function Calendar({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const { year, month } = parseMonth(m, { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
  const weeks = monthWeeks(year, month) as string[][];
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];

  const { sb, profile } = await me();
  const canPlan = profile?.role === 'content_manager';
  const { data: idata } = await sb.from('items').select('id, title, status, post_on').gte('post_on', from).lte('post_on', to).order('post_on');
  const { data: pdata } = await sb.from('promotions').select('id, name, promo_code, starts_on, ends_on').lte('starts_on', to).gte('ends_on', from).order('starts_on');
  const items = (idata ?? []) as Item[];
  const promos = (pdata ?? []) as Promo[];
  const tint = (p: Promo) => PROMO_TINTS[p.id % PROMO_TINTS.length];

  const title = new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const inMonth = (d: string) => Number(d.slice(5, 7)) === month;
  const short = weeks.filter((w) => w.some(inMonth) && w[6] >= today).map((w) => weekCheck(w, items)).filter((c) => !c.ok).length;

  return (
    <>
      <div className="cal-head">
        <div>
          <h1>{title}</h1>
          <p className="sub" style={{ marginBottom: 0 }}>
            {items.filter((i) => inMonth(i.post_on!)).length} posts and {promos.length} promotions this month.
            {short > 0 ? ` ${short} upcoming ${short === 1 ? 'week is' : 'weeks are'} under the posting minimum.` : ' Every upcoming week meets the posting minimum.'}
          </p>
        </div>
        <nav className="cal-nav" aria-label="Change month">
          <Link className="chip" href={`/calendar?m=${shiftMonth(year, month, -1)}`} aria-label="Previous month">‹ Previous</Link>
          <Link className="chip" href="/calendar">Today</Link>
          <Link className="chip" href={`/calendar?m=${shiftMonth(year, month, 1)}`} aria-label="Next month">Next ›</Link>
        </nav>
      </div>

      <div className="cal-wrap"><div className="cal" role="grid" aria-label={title}>
        <div className="cal-row cal-labels" role="row">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} role="columnheader">{d}</div>)}
          <div role="columnheader">Posting days</div>
        </div>
        {weeks.map((week) => {
          const check = weekCheck(week, items);
          // Each promotion keeps one lane for the whole week, so its band stays on one line.
          const lanes = promos.filter((p) => p.starts_on <= week[6] && p.ends_on >= week[0]);
          const past = week[6] < today;
          return (
            <div className="cal-row" role="row" key={week[0]}>
              {week.map((d, col) => {
                const dayItems = items.filter((i) => i.post_on === d);

                return (
                  <div key={d} role="gridcell" className={`cal-day${inMonth(d) ? '' : ' other'}${d === today ? ' today' : ''}`}>
                    <div className="cal-date">{Number(d.slice(8))}</div>
                    {canPlan && d >= today && (
                      <Link className="cal-add" href={`/queue?date=${d}#new`} aria-label={`Start a post for ${d}`}>+ Post</Link>
                    )}
                    {lanes.map((p) => {
                      if (p.starts_on > d || p.ends_on < d) return <div key={p.id} className="band empty" aria-hidden="true">{'\u00a0'}</div>;
                      const label = p.starts_on === d || col === 0;
                      return (
                        <div key={p.id} className={`band${p.starts_on === d ? ' start' : ''}${p.ends_on === d ? ' end' : ''}`} style={{ background: tint(p) }} title={`${p.name} (${p.promo_code}), ${p.starts_on} to ${p.ends_on}`}>
                          {label ? p.name : '\u00a0'}
                        </div>
                      );
                    })}
                    {dayItems.map((i) => (
                      <Link key={i.id} href={`/items/${i.id}`} className={`cal-item s-${i.status}`} title={`${i.title}: ${STATUS_LABEL[i.status]}`}>
                        {i.title}
                      </Link>
                    ))}
                  </div>
                );
              })}
              <div role="gridcell" className={`cal-week ${past ? 'past' : check.ok ? 'met' : 'short'}`}>
                <b>{check.have} of {check.need}</b>
                <span>{past ? 'past week' : check.ok ? 'minimum met' : `${check.need - check.have} more needed`}</span>
              </div>
            </div>
          );
        })}
      </div></div>
      <p className="muted" style={{ marginTop: 12 }}>
        Posting minimum: 4 posting days a week April to October, 2 a week November to March. Colored bands are promotions; click a post to open it.
      </p>
    </>
  );
}
