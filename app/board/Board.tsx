'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { moveCard, promoteIdea, dismissIdea, type Lane } from '../actions';
import { nextStep } from '../lib/nextstep.mjs';

export type Idea = { id: number; body: string; source: string; title: string; blurb: string; who: string | null };
export type Card = { scheduled_for?: string | null; id: number; title: string; platforms: string; post_on: string | null; due_on: string | null; kind: string; status: string; version: number; note: string | null; who: string | null };

// Emily's columns. Names live here so they're easy to rename.
const LANES: { key: Lane; title: string; hint: string; holds: string[] }[] = [
  { key: 'request', title: 'Request', hint: 'New asks', holds: ['requested'] },
  { key: 'editing', title: 'Editing', hint: 'Being made', holds: ['draft'] },
  { key: 'submitted', title: 'Submitted', hint: 'Waiting for review', holds: ['in_review'] },
  { key: 'revision', title: 'Revision', hint: 'Needs changes', holds: ['changes_needed'] },
  { key: 'approved', title: 'Approved', hint: 'Schedule or post it', holds: ['approved', 'ready'] },
  { key: 'scheduled', title: 'Scheduled', hint: 'Going out on its own', holds: ['scheduled'] },
  { key: 'posted', title: 'Posted', hint: 'Live', holds: ['posted'] },
  { key: 'archived', title: 'Archived', hint: 'Done', holds: ['archived'] },
];
const laneOf = (s: string) => LANES.find((l) => l.holds.includes(s))!.key;
const KIND: Record<string, string> = { short_form: 'Short form', long_form: 'Long form', photo: 'Photo', sign: 'Sign', other: 'Other' };

// What a drop means; null = allowed, '' = no move, string = why not.
function blocked(c: Card, to: Lane, approver: boolean): string | null {
  const from = laneOf(c.status);
  if (from === to) return '';
  if (from === 'archived') return 'Archived items are locked.';
  switch (to) {
    case 'request': return 'Use New request to add a request.';
    case 'editing': return ['request', 'revision'].includes(from) ? null : 'Only requests and revisions move into Editing.';
    case 'submitted': return 'Open the item and upload a new version to submit it.';
    case 'revision': return !approver ? 'Only an Approver can send something to Revision.' : ['submitted', 'approved'].includes(from) ? null : 'Only submitted or approved items can go to Revision.';
    case 'approved': return !approver ? 'Only an Approver can approve.' : from === 'submitted' ? null : 'Only submitted items can be approved.';
    case 'scheduled': return from === 'approved' ? 'Open the card and press Schedule to pick a day and time.' : 'Only approved items can be scheduled.';
    case 'posted': return ['approved', 'scheduled'].includes(from) ? null : 'Only approved or scheduled items can be marked posted.';
    case 'archived': return from === 'posted' ? null : 'Only posted items can be archived.';
  }
}

const fmt = (d: string | null) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');

export function Board({ cards: initial, approver, ideas = [] }: { cards: Card[]; approver: boolean; ideas?: Idea[] }) {
  const role = approver ? 'approver' : 'content_manager';
  // Whose turn, in plain words, for the small line on each card.
  const turnOf = (c: Card) => {
    const s = nextStep(c.status, role);
    if (['approved', 'ready'].includes(c.status)) return { text: approver ? 'Content Manager schedules' : 'Ready to schedule', mine: !approver };
    if (s.turn === 'editor') return { text: c.who ? `${c.who}’s turn` : 'Editor’s turn', mine: !approver };
    if (s.turn === 'approver') return { text: 'Needs review', mine: approver };
    if (s.turn === 'anyone') return { text: 'Ready to schedule', mine: true };
    if (c.status === 'scheduled' && c.scheduled_for) return { text: `Goes out ${new Date(c.scheduled_for).toLocaleString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`, mine: false };
    return null;
  };
  // On a phone, one column at a time with tabs; on a computer, all columns.
  const [tab, setTab] = useState<string>(approver ? 'submitted' : 'request');
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [drag, setDrag] = useState<Card | null>(null);
  const [over, setOver] = useState<Lane | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [ask, setAsk] = useState<{ card: Card; to: Lane } | null>(null);
  const [note, setNote] = useState('');
  const [, start] = useTransition();

  useEffect(() => setCards(initial), [initial]);
  // Pick up other people's moves every minute while the board is open.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible' && !drag && !ask) router.refresh(); }, 60000);
    return () => clearInterval(t);
  }, [router, drag, ask]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); } }, [toast]);

  function go(card: Card, to: Lane, n?: string) {
    setBusy(card.id);
    start(async () => {
      const r = await moveCard(card.id, to, n);
      setBusy(null);
      if (r.ok) { setToast({ msg: `${card.title}: ${r.msg}` }); router.refresh(); }
      else setToast({ msg: (r as { error: string }).error, err: true });
    });
  }

  function drop(to: Lane) {
    const c = drag; setDrag(null); setOver(null);
    if (!c) return;
    const why = blocked(c, to, approver);
    if (why === '') return;
    if (why) { setToast({ msg: why, err: true }); return; }
    if (to === 'revision') { setNote(''); setAsk({ card: c, to }); return; }
    if (to === 'posted' && !confirm(`Mark "${c.title}" as posted? It will be locked.`)) return;
    go(c, to);
  }

  return (
    <>
      <div className="lane-tabs" role="tablist" aria-label="Columns">
        {[{ key: 'ideas', title: 'Ideas', n: ideas.length }, ...LANES.map((l) => ({ key: l.key as string, title: l.title, n: cards.filter((c) => l.holds.includes(c.status)).length }))].map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
            {t.title}{t.n > 0 && <span className="n">{t.n}</span>}
          </button>
        ))}
      </div>
      <div className="board">
        <section aria-label="Ideas" className={`lane ideas ${tab === 'ideas' ? 'tab-on' : ''}`}>
          <div className="lane-head"><h2>Ideas</h2><span className="n">{ideas.length}</span></div>
          <p className="lane-hint">Pick the good ones</p>
          {ideas.length === 0 && <p className="lane-hint">Use <a href="/?ideas=1">+ Add ideas</a> to paste a list from any AI.</p>}
          {ideas.map((i) => (
            <article key={i.id} className="card-b idea">
              <div className="t">{i.title}</div>
              {i.blurb && <div className="m idea-body">{i.blurb}</div>}
              <div className="m">{[i.source, i.who].filter(Boolean).join(' · ')}</div>
              <div className="idea-actions">
                <form action={promoteIdea}><input type="hidden" name="idea_id" value={i.id} /><input type="hidden" name="body" value={i.body} /><button type="submit">Make request</button></form>
                <form action={dismissIdea}><input type="hidden" name="idea_id" value={i.id} /><button type="submit" className="secondary">Dismiss</button></form>
              </div>
            </article>
          ))}
        </section>
        {LANES.map((l) => {
          const list = cards.filter((c) => l.holds.includes(c.status));
          const why = drag ? blocked(drag, l.key, approver) : '';
          return (
            <section key={l.key} aria-label={l.title}
              className={`lane ${over === l.key ? (why ? 'blocked' : 'over') : ''} ${tab === l.key ? 'tab-on' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(l.key); }}
              onDragLeave={() => setOver((o) => (o === l.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); drop(l.key); }}>
              <div className="lane-head"><h2>{l.title}</h2><span className="n">{list.length}</span></div>
              <p className="lane-hint">{l.hint}</p>
              {list.map((c) => (
                <article key={c.id} draggable={c.status !== 'archived'}
                  className={`card-b ${drag?.id === c.id ? 'dragging' : ''} ${busy === c.id ? 'busy' : ''}`}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); setDrag(c); }}
                  onDragEnd={() => { setDrag(null); setOver(null); }}
                  onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) router.push(`/items/${c.id}`); }}>
                  <Link className="t" href={`/items/${c.id}`}>{c.title}</Link>
                  <div className="m">{[KIND[c.kind], c.due_on ? `Due ${fmt(c.due_on)}` : c.post_on ? `Posts ${fmt(c.post_on)}` : '', c.version ? `v${c.version}` : ''].filter(Boolean).join(' · ')}</div>
                  {(() => { const t = turnOf(c); return t ? <span className={`turn-tag ${t.mine ? 'mine' : ''}`}>{t.text}</span> : null; })()}
                  {c.note && <div className="note">{c.note}</div>}
                </article>
              ))}
            </section>
          );
        })}
      </div>

      {ask && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-label="Send to Revision">
          <form className="dialog" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; const a = ask; setAsk(null); go(a.card, a.to, note.trim()); }}>
            <h2>Send "{ask.card.title}" to Revision</h2>
            <p className="sub">What should change? This note shows on the card.</p>
            <textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Swap the sky shot at 0:12 for a real photo" />
            <div className="actions">
              <button type="submit" className="warn" disabled={!note.trim()}>Send to Revision</button>
              <button type="button" className="secondary" onClick={() => setAsk(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
      {toast && <div className={`board-toast ${toast.err ? 'err' : ''}`} role="status">{toast.msg}</div>}
    </>
  );
}
