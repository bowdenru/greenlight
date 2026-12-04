import { me } from '../lib/supabase';
import { SubmitButton } from '../components/SubmitButton';
import { createPromotion, enterResults } from '../actions';

export const dynamic = 'force-dynamic';

const money = (n: number | null) => (n == null ? '—' : `$${Number(n).toLocaleString('en-US')}`);
const vClass: Record<string, string> = { keep: 'v-keep', drop: 'v-drop', 'too early': 'v-too', 'no results': 'v-no' };

export default async function Promotions({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const { sb } = await me();
  const { data: rows } = await sb.from('promotion_roi').select('*').order('starts_on', { ascending: false });
  const done = (rows ?? []).filter((r) => r.verdict === 'keep' || r.verdict === 'drop');
  const spent = done.reduce((s, r) => s + Number(r.ad_spend), 0);
  const earned = done.reduce((s, r) => s + Number(r.revenue ?? 0), 0);

  return (
    <>
      <h1>Promotions</h1>
      <p className="sub">
        {done.length} finished · {money(spent)} spent · {money(earned)} earned ·{' '}
        {done.filter((r) => r.verdict === 'drop').length} to drop next year
      </p>
      {error && <div className="error">{error}</div>}
      {ok && <div className="ok">{ok}</div>}
      <div className="scroll"><table className="promos">
        <thead><tr><th>Promotion</th><th>Runs</th><th>Ad spend</th><th>Revenue (Connect &amp; Go)</th><th>ROI</th><th>Verdict</th></tr></thead>
        <tbody>
          {(rows ?? []).map((r) => (
            <tr key={r.id}>
              <td><strong>{r.name}</strong><div className="muted">{r.promo_code}</div></td>
              <td className="muted">{r.starts_on} → {r.ends_on}</td>
              <td colSpan={2}>
                <form action={enterResults} className="inline">
                  <input type="hidden" name="id" value={r.id} />
                  <input name="ad_spend" type="number" step="0.01" defaultValue={r.ad_spend} aria-label="Ad spend" />
                  <input name="revenue" type="number" step="0.01" defaultValue={r.revenue ?? ''} placeholder="revenue" aria-label="Revenue" />
                  <SubmitButton className="secondary">Save</SubmitButton>
                </form>
              </td>
              <td>{r.roi_percent == null ? '—' : `${r.roi_percent}%`}</td>
              <td><span className={`pill ${vClass[r.verdict]}`}>{r.verdict}</span></td>
            </tr>
          ))}
          {!rows?.length && <tr><td colSpan={6} className="muted">No promotions yet.</td></tr>}
        </tbody>
      </table></div>

      <h2>Add a promotion</h2>
      <form action={createPromotion} className="card">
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
