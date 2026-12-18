import { redirect } from 'next/navigation';
import { me, KIND_LABEL } from '../lib/supabase';
import { Board, type Card } from './Board';
import { createRequest, addIdeas } from '../actions';
import { ideaTitle } from '../lib/ideas.mjs';
import { SubmitButton } from '../components/SubmitButton';
import { Flash } from '../components/Flash';

export const dynamic = 'force-dynamic';

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; new?: string; ideas?: string }> }) {
  const { error, ok, new: showNew, ideas: showIdeas } = await searchParams;
  const { sb, profile } = await me();
  if (!profile) redirect('/login');
  const [{ data: items }, { data: versions }, { data: reviews }] = await Promise.all([
    sb.from('items').select('id, title, platforms, post_on, due_on, kind, status, assignee').order('due_on', { ascending: true, nullsFirst: false }),
    sb.from('versions').select('id, item_id, number'),
    sb.from('reviews').select('version_id, decision, note, created_at').order('created_at', { ascending: false }),
  ]);
  const { data: people } = await sb.from('profiles').select('id, name');
  const { data: ideaRows } = await sb.from('ideas').select('id, body, source, created_by, created_at').is('item_id', null).is('dismissed_at', null).order('created_at', { ascending: false });
  const first = (uid: string | null) => (uid ? (people?.find((p) => p.id === uid)?.name ?? '').split(' (')[0] : null);
  const latestV = new Map<number, { id: number; number: number }>();
  for (const v of versions ?? []) {
    const cur = latestV.get(v.item_id);
    if (!cur || v.number > cur.number) latestV.set(v.item_id, { id: v.id, number: v.number });
  }
  const lastNote = new Map<number, string>();
  for (const r of reviews ?? []) if (!lastNote.has(r.version_id) && r.decision === 'changes_needed') lastNote.set(r.version_id, r.note);
  const cards: Card[] = (items ?? []).map((i) => {
    const v = latestV.get(i.id);
    const { assignee, ...rest } = i;
    return { ...rest, who: first(assignee), version: v?.number ?? 0, note: i.status === 'changes_needed' && v ? lastNote.get(v.id) ?? null : null };
  });
  const ideas = (ideaRows ?? []).map((i) => ({ id: i.id, body: i.body, source: i.source, title: ideaTitle(i.body), who: first(i.created_by) }));
  const approver = profile.role === 'approver';
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
        <h1>Board</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <a className="button secondary" href={showIdeas ? '/' : '/?ideas=1'}>{showIdeas ? 'Close' : '+ Add ideas'}</a>
          <a className="button" href={showNew ? '/' : '/?new=1'}>{showNew ? 'Close' : '+ New request'}</a>
        </div>
      </div>
      <p className="sub">Drag a card to move it. {approver
        ? 'Drop it in Approved to sign off, or in Revision to ask for changes.'
        : 'Pull requests into Editing. Open a card to upload a new version.'}</p>
      {error && <Flash kind="error">{error}</Flash>}
      {ok && <Flash kind="ok">{ok}</Flash>}
      {showIdeas && (
        <form action={addIdeas} className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
          <h2 style={{ marginTop: 0 }}>Add ideas</h2>
          <p className="sub" style={{ marginTop: 0 }}>Paste a list from ChatGPT, Grok, Claude or anywhere. Each numbered or bulleted line becomes its own idea card.</p>
          <label htmlFor="text">Ideas</label>
          <textarea id="text" name="text" required rows={8} autoFocus placeholder={'1. Canyon sunrise drone reel – golden light over the red rocks\n2. Hot cocoa bar story\n3. Staff vs guests pickleball'} />
          <label htmlFor="source">Where they came from (optional)</label>
          <select id="source" name="source" defaultValue="">
            <option value="">—</option><option>ChatGPT</option><option>Grok</option><option>Claude</option><option>Gemini</option><option>Team meeting</option><option>Guest comment</option><option>Other</option>
          </select>
          <div className="actions" style={{ marginTop: 14 }}><SubmitButton>Add ideas</SubmitButton></div>
        </form>
      )}
      {showNew && (
        <form action={createRequest} className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
          <h2 style={{ marginTop: 0 }}>New request</h2>
          <label htmlFor="title">Name</label>
          <input id="title" name="title" required placeholder="e.g. Spring break splash pad reel" autoFocus />
          <label htmlFor="kind">What is it?</label>
          <select id="kind" name="kind" defaultValue="short_form">
            {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label htmlFor="due_on">Due date (optional)</label><input id="due_on" name="due_on" type="date" /></div>
            <div><label htmlFor="post_on">Post date (optional)</label><input id="post_on" name="post_on" type="date" /></div>
          </div>
          <label htmlFor="platforms">Where it posts (optional)</label>
          <input id="platforms" name="platforms" placeholder="Instagram, Facebook, TikTok" />
          <label htmlFor="details">Details (optional)</label>
          <textarea id="details" name="details" rows={6} placeholder={'Title or hook:\nWhat to show:\nMusic or feel:\nMust include (offer, promo code, legal line):\nAnything to avoid:'} />
          <div className="actions"><SubmitButton pendingText="Adding…">Add request</SubmitButton></div>
        </form>
      )}
      <Board ideas={ideas} cards={cards} approver={approver} />
    </>
  );
}
