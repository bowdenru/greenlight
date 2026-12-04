import Link from 'next/link';
import { SubmitButton } from './components/SubmitButton';
import { me, STATUS_LABEL } from './lib/supabase';
import { createItem } from './actions';

export const dynamic = 'force-dynamic';

export default async function Queue({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { sb, profile } = await me();
  const { data: items } = await sb
    .from('items')
    .select('id, title, platforms, post_on, status, promotions(name, promo_code)')
    .order('updated_at', { ascending: false });
  const { data: promos } = await sb.from('promotions').select('id, name').order('starts_on');
  const isApprover = profile?.role === 'approver';
  const waiting = (items ?? []).filter((i) => i.status === 'in_review');
  // Approvers see what needs them first; the Content Manager sees what needs work first.
  const order = isApprover
    ? ['in_review', 'approved', 'changes_needed', 'draft', 'ready']
    : ['changes_needed', 'draft', 'approved', 'in_review', 'ready'];
  const sorted = [...(items ?? [])].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const counts = Object.fromEntries(Object.keys(STATUS_LABEL).map((s) => [s, (items ?? []).filter((i) => i.status === s).length]));

  return (
    <>
      <h1>{isApprover ? `${waiting.length} waiting for your review` : 'Content queue'}</h1>
      <p className="sub">
        {Object.entries(STATUS_LABEL).map(([s, l]) => `${counts[s]} ${l.toLowerCase()}`).join(' · ')}
      </p>
      {error && <div className="error">{error}</div>}
      <div className="grid">
        <div className="scroll"><table>
          <thead><tr><th>Post or promo</th><th>Post date</th><th>Promotion</th><th>Status</th></tr></thead>
          <tbody>
            {sorted.map((i) => {
              const p = i.promotions as unknown as { name: string; promo_code: string } | null;
              return (
                <tr key={i.id}>
                  <td><Link href={`/items/${i.id}`}><strong>{i.title}</strong></Link><div className="muted">{i.platforms}</div></td>
                  <td>{i.post_on ?? '—'}</td>
                  <td>{p ? `${p.name} (${p.promo_code})` : '—'}</td>
                  <td><span className={`pill s-${i.status}`}>{STATUS_LABEL[i.status]}</span></td>
                </tr>
              );
            })}
            {!items?.length && <tr><td colSpan={4} className="muted">Nothing yet.</td></tr>}
          </tbody>
        </table></div>
        {profile?.role === 'content_manager' ? (
          <form action={createItem} className="card">
            <strong>New post or promo</strong>
            <label>Title</label>
            <input name="title" required placeholder="Snowbird $699 reel" />
            <label>Platforms</label>
            <input name="platforms" placeholder="Instagram, Facebook, TikTok, YouTube" />
            <label>Post date</label>
            <input name="post_on" type="date" />
            <label>Promotion</label>
            <select name="promotion_id" defaultValue="">
              <option value="">None</option>
              {(promos ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="actions"><SubmitButton pendingText="Creating…">Create</SubmitButton></div>
          </form>
        ) : (
          <div className="card muted">
            <strong style={{ color: 'var(--ink)' }}>How it works</strong>
            <p>The Content Manager submits a version. Any Approver can approve it or send it back. It can only be marked ready to post once its latest version is approved with every brand check passed. The database enforces this, so no one can skip it.</p>
          </div>
        )}
      </div>
    </>
  );
}
