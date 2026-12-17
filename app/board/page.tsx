import { redirect } from 'next/navigation';
import { me } from '../lib/supabase';
import { Board, type Card } from './Board';

export const dynamic = 'force-dynamic';

export default async function BoardPage() {
  const { sb, profile } = await me();
  if (!profile) redirect('/login');
  const [{ data: items }, { data: versions }, { data: reviews }] = await Promise.all([
    sb.from('items').select('id, title, platforms, post_on, status').order('post_on', { ascending: true, nullsFirst: false }),
    sb.from('versions').select('id, item_id, number'),
    sb.from('reviews').select('version_id, decision, note, created_at').order('created_at', { ascending: false }),
  ]);
  const latestV = new Map<number, { id: number; number: number }>();
  for (const v of versions ?? []) {
    const cur = latestV.get(v.item_id);
    if (!cur || v.number > cur.number) latestV.set(v.item_id, { id: v.id, number: v.number });
  }
  const lastNote = new Map<number, string>();
  for (const r of reviews ?? []) if (!lastNote.has(r.version_id) && r.decision === 'changes_needed') lastNote.set(r.version_id, r.note);
  const cards: Card[] = (items ?? []).map((i) => {
    const v = latestV.get(i.id);
    return { id: i.id, title: i.title, platforms: i.platforms, post_on: i.post_on, status: i.status, version: v?.number ?? 0,
      note: i.status === 'changes_needed' && v ? lastNote.get(v.id) ?? null : null };
  });
  return (
    <>
      <h1>Board</h1>
      <p className="sub">Drag a card to move it. {profile.role === 'approver'
        ? 'Drop it in Approved to sign off, or back in Editing to send it back with a note.'
        : 'An Approver moves cards into Approved. Open a card to submit a new version.'}</p>
      <Board cards={cards} approver={profile.role === 'approver'} />
    </>
  );
}
