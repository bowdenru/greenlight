import { Flash } from '../components/Flash';
import Link from 'next/link';
import { me, STATUS_LABEL } from '../lib/supabase';
import { SubmitButton } from '../components/SubmitButton';
import { createPromotion, enterResults } from '../actions';

export const dynamic = 'force-dynamic';

const money = (n: number | null) => (n == null ? '—' : `$${Number(n).toLocaleString('en-US')}`);
const vClass: Record<string, string> = { keep: 'v-keep', drop: 'v-drop', 'too early': 'v-too', 'no results': 'v-no' };
const vLabel: Record<string, string> = { keep: 'Keep', drop: 'Drop', 'too early': 'Still running', 'no results': 'Needs results' };
const shortDate = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function Roi({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="muted">—</span>;
  const w = Math.min(Math.abs(pct), 300) / 300 * 50; // ±300% fills half the bar
  return (
    <div className="roi" aria-label={`Return ${pct}%`}>
      <div className="roi-bar" aria-hidden="true"><i className={pct >= 0 ? 'pos' : 'neg'} style={{ width: `${w}%` }} /></div>
      <b style={{ color: pct >= 0 ? 'var(--juniper)' : 'var(--oxide)' }}>{pct > 0 ? '+' : ''}{pct}%</b>
    </div>
  );
}

export default async function Promotions({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const { sb } = await me();
  const { data: rows } = await sb.from('promotion_roi').select('*').order('starts_on', { ascending: false });
  const { data: linked } = await sb.from('items').select('id, title, status, promotion_id').not('promotion_id', 'is', null);
  const postsFor = (id: number) => (linked ?? []).filter((i) => i.promotion_id === id);
  const todayISO = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
  const unpromoted = (rows ?? []).filter((r) => r.ends_on >= todayISO && postsFor(r.id).length === 0);
  const done = (rows ?? []).filter((r) => r.verdict === 'keep' || r.verdict === 'drop');
  const spent = done.reduce((s, r) => s + Number(r.ad_spend), 0);
  const earned = done.reduce((s, r) => s + Number(r.revenue ?? 0), 0);

  return (
    <>
      <h1>Promotions</h1>
      <p className="sub">Enter each promotion’s revenue from Connect &amp; Go when its two-week run ends. Greenlight shows whether it paid for itself.</p>
      {unpromoted.length > 0 && (
        <div className="error" role="status">
          <strong>{unpromoted.length === 1 ? '1 promotion has' : `${unpromoted.length} promotions have`} no posts promoting it:</strong>{' '}
          {unpromoted.map((r) => r.name).join(', ')}. Start a post from the Queue and pick the promotion.
        </div>
      )}
      <div className="totals">
        <div>Finished<b>{done.length}</b></div>
        <div>Spent<b>{money(spent)}</b></div>
        <div>Brought in<b>{money(earned)}</b></div>
        <div className={earned < spent ? 'loss' : ''}>Net<b>{earned - spent < 0 ? '−' : ''}{money(Math.abs(earned - spent))}</b></div>
        <div className={done.some((r) => r.verdict === 'drop') ? 'loss' : ''}>To drop next year<b>{done.filter((r) => r.verdict === 'drop').length}</b></div>
      </div>
      {error && <Flash kind="error">{error}</Flash>}
      {ok && <Flash kind="ok">{ok}</Flash>}
      <div className="scroll"><table className="promos">
        <thead><tr><th>Promotion</th><th>Posts</th><th>Runs</th><th>Ad spend and revenue</th><th>Return</th><th>Verdict</th></tr></thead>
        <tbody>
          {(rows ?? []).map((r) => (
            <tr key={r.id}>
              <td><strong>{r.name}</strong><div className="muted">{r.promo_code}</div></td>
              <td className="promo-posts">
                {postsFor(r.id).length === 0
                  ? <span className={r.ends_on >= todayISO ? 'flip-fail' : 'muted'}>None</span>
                  : postsFor(r.id).map((i) => (
                      <Link key={i.id} href={`/items/${i.id}`} title={STATUS_LABEL[i.status]}><span className={`dot-s s-${i.status}`} aria-hidden="true" />{i.title}</Link>
                    ))}
              </td>
              <td className="muted nowrap">{shortDate(r.starts_on)} to {shortDate(r.ends_on)}</td>
              <td>
                <form action={enterResults} className="inline">
                  <input type="hidden" name="id" value={r.id} />
                  <input name="ad_spend" type="number" step="0.01" defaultValue={r.ad_spend} aria-label="Ad spend" />
                  <input name="revenue" type="number" step="0.01" defaultValue={r.revenue ?? ''} placeholder="Revenue" aria-label="Revenue from Connect & Go" />
                  <SubmitButton className="secondary">Save</SubmitButton>
                </form>
              </td>
              <td><Roi pct={r.roi_percent == null ? null : Number(r.roi_percent)} /></td>
              <td><span className={`sign ${vClass[r.verdict]}`}>{vLabel[r.verdict]}</span></td>
            </tr>
          ))}
          {!rows?.length && <tr><td colSpan={6} className="muted">No promotions yet. Add the first one below.</td></tr>}
        </tbody>
      </table></div>

      <h2>Add a promotion</h2>
      <form action={createPromotion} className="panel">
        <div className="row">
          <div><label>Name</label><input name="name" required placeholder="12 Days of Christmas" /></div>
          <div><label>Promo code</label><input name="promo_code" required placeholder="12DAYS" /></div>
          <div><label>Starts</label><input name="starts_on" type="date" required /></div>
          <div><label>Ends (blank = two weeks)</label><input name="ends_on" type="date" /></div>
          <div><label>Ad spend</label><input name="ad_spend" type="number" step="0.01" defaultValue="0" /></div>
        </div>
        <div className="actions"><SubmitButton pendingText="Adding…">Add promotion</SubmitButton></div>
      </form>
    </>
  );
}
