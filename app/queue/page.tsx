import { Flash } from '../components/Flash';
import Link from 'next/link';
import { SubmitButton } from '../components/SubmitButton';
import { StatusSign } from '../components/StatusSign';
import { me, STATUS_LABEL } from '../lib/supabase';
import { createItem } from '../actions';

export const dynamic = 'force-dynamic';

type Item = { id: number; title: string; platforms: string; post_on: string | null; status: string; promotions: { name: string; promo_code: string } | null };

const TZ = 'America/Denver';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
const dayParts = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  return {
    wd: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    md: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
    dd: d.getUTCDate(),
  };
};

export default async function Queue({ searchParams }: { searchParams: Promise<{ error?: string; show?: string; date?: string }> }) {
  const { error, show, date } = await searchParams;
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : undefined;
  const { sb, profile } = await me();
  const { data } = await sb
    .from('items')
    .select('id, title, platforms, post_on, status, promotions(name, promo_code)')
    .order('post_on', { ascending: true, nullsFirst: false });
  const items = (data ?? []) as unknown as Item[];
  const { data: promos } = await sb.from('promotions').select('id, name').order('starts_on');
  const isApprover = profile?.role === 'approver';

  // What needs this person: Approvers review; the Content Manager fixes and finishes.
  const needsMe = (i: Item) => (isApprover ? i.status === 'in_review' : ['changes_needed', 'draft', 'approved'].includes(i.status));
  const mine = items.filter(needsMe);
  const filter = show ?? 'needs';
  const shown = filter === 'all' ? items : filter === 'needs' ? mine : items.filter((i) => i.status === filter);
  const count = (s: string) => items.filter((i) => i.status === s).length;

  const t = today();
  const in14 = new Date(Date.now() + 14 * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const upcoming = items.filter((i) => !!i.post_on && i.post_on >= t && i.post_on <= in14);
  const tone = (s: string) => (s === 'ready' || s === 'approved' ? 'go' : s === 'changes_needed' || s === 'draft' ? 'stop' : 'wait');

  const headline = isApprover
    ? mine.length === 0 ? 'Nothing needs your sign-off' : `${mine.length} ${mine.length === 1 ? 'post needs' : 'posts need'} your sign-off`
    : mine.length === 0 ? 'Everything is moving' : `${mine.length} ${mine.length === 1 ? 'post needs' : 'posts need'} your work`;
  const chips: [string, string, number][] = [
    ['needs', isApprover ? 'Needs my sign-off' : 'Needs my work', mine.length],
    ...Object.entries(STATUS_LABEL).map(([s, l]) => [s, l, count(s)] as [string, string, number]),
    ['all', 'Everything', items.length],
  ];

  return (
    <>
      <h1>{headline}</h1>
      <p className="sub">
        {isApprover
          ? 'Open a post, check the photo and the brand list, then approve it or send it back with a note.'
          : 'Fix what was sent back, finish your drafts, and mark approved posts ready to post.'}
      </p>
      {error && <Flash kind="error">{error}</Flash>}

      {upcoming.length > 0 && (
        <>
          <h2 style={{ marginTop: 8 }}>Posting in the next 14 days</h2>
          <div className="upcoming">
            {upcoming.map((i) => {
              const p = dayParts(i.post_on!);
              return (
                <Link key={i.id} href={`/items/${i.id}`} className={`day ${tone(i.status)}`}>
                  <div className="d">{p.wd} {p.md} {p.dd}</div>
                  <div className="t">{i.title}</div>
                  <div className="muted" style={{ marginTop: 4 }}>{STATUS_LABEL[i.status]}</div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <nav className="chips" aria-label="Filter">
        {chips.map(([key, label, n]) => (
          <Link key={key} href={key === 'needs' ? '/' : `/?show=${key}`} className="chip" aria-current={filter === key ? 'true' : undefined}>
            {label}<span>{n}</span>
          </Link>
        ))}
      </nav>
      <div className="layout">
        <section aria-label="Posts and promos">
          <div className="list">
            {shown.map((i) => {
              const p = i.post_on ? dayParts(i.post_on) : null;
              return (
                <Link key={i.id} href={`/items/${i.id}`} className={`item-row${needsMe(i) ? ' needs-you' : ''}`}>
                  <div className="when">{p ? <>{p.md}<b>{p.dd}</b></> : <>No<b>—</b>date</>}</div>
                  <div>
                    <div className="title">{i.title}</div>
                    <div className="meta">
                      {[i.platforms, i.promotions ? `${i.promotions.name} (${i.promotions.promo_code})` : ''].filter(Boolean).join('  ·  ')}
                    </div>
                  </div>
                  <StatusSign status={i.status} />
                </Link>
              );
            })}
            {shown.length === 0 && (
              <div className="empty">
                {filter === 'needs'
                  ? isApprover ? 'You’re all caught up. New submissions show up here.' : 'Nothing needs you. Start a new post on the right.'
                  : 'No posts with this status.'}
              </div>
            )}
          </div>
        </section>

        <aside>
          {profile?.role === 'content_manager' ? (
            <form action={createItem} className="panel" id="new">
              <h3>Start a new post</h3>
              <label htmlFor="title">Title</label>
              <input id="title" name="title" required placeholder="Spring break reel" />
              <label htmlFor="platforms">Platforms</label>
              <input id="platforms" name="platforms" placeholder="Instagram, Facebook, TikTok, YouTube" />
              <label htmlFor="post_on">Post date</label>
              <input id="post_on" name="post_on" type="date" defaultValue={startDate} autoFocus={!!startDate} />
              <label htmlFor="promotion_id">Promotion</label>
              <select id="promotion_id" name="promotion_id" defaultValue="">
                <option value="">None</option>
                {(promos ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <div className="actions"><SubmitButton className="wide" pendingText="Creating…">Create post</SubmitButton></div>
            </form>
          ) : (
            <div className="panel">
              <h3>How a post gets the green light</h3>
              <p className="muted" style={{ marginBottom: 0 }}>
                The Content Manager submits a version with the brand checklist. Any Approver signs off or sends it back.
                Only an approved, fully on-brand version can be marked ready to post. The database enforces this, so it can’t be skipped.
              </p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
