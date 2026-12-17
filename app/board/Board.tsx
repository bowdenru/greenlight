'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { moveCard, type Lane } from '../actions';

export type Card = { id: number; title: string; platforms: string; post_on: string | null; status: string; version: number; note: string | null };

// Column names live here so they're easy to rename.
const LANES: { key: Lane; title: string; hint: string; holds: string[] }[] = [
  { key: 'editing', title: 'Editing', hint: 'Being made or fixed', holds: ['draft', 'changes_needed'] },
  { key: 'in_review', title: 'In review', hint: 'Waiting for an Approver', holds: ['in_review'] },
  { key: 'approved', title: 'Approved', hint: 'Signed off', holds: ['approved'] },
  { key: 'ready', title: 'Ready to post', hint: 'Scheduled or queued', holds: ['ready'] },
  { key: 'posted', title: 'Posted', hint: 'Live; locked', holds: ['posted'] },
];
const laneOf = (s: string) => LANES.find((l) => l.holds.includes(s))!.key;

// What a drop means; null = allowed, string = why not (shown before calling the server).
function blocked(c: Card, to: Lane, approver: boolean): string | null {
  const from = laneOf(c.status);
  if (from === to) return '';
  if (from === 'posted') return 'Posted cards are locked.';
  if (to === 'editing') return approver ? (c.version ? null : 'Nothing has been submitted yet.') : 'Only an Approver can send a card back.';
  if (to === 'in_review') return 'Open the card and submit a new version to send it for review.';
  if (to === 'approved') return !approver ? 'Only an Approver can approve.' : from !== 'in_review' ? 'Only cards in review can be approved.' : null;
  if (to === 'ready') return from === 'approved' ? null : 'Only approved cards can be marked ready.';
  if (to === 'posted') return from === 'ready' ? null : 'Only cards that are ready to post can be marked posted.';
  return null;
}

const fmt = (d: string | null) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'No date');

export function Board({ cards: initial, approver }: { cards: Card[]; approver: boolean }) {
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
    if (to === 'editing') { setNote(''); setAsk({ card: c, to }); return; }
    if (to === 'posted' && !confirm(`Mark "${c.title}" as posted? It will be locked.`)) return;
    go(c, to);
  }

  return (
    <>
      <div className="board">
        {LANES.map((l) => {
          const list = cards.filter((c) => l.holds.includes(c.status));
          const why = drag ? blocked(drag, l.key, approver) : '';
          return (
            <section key={l.key} aria-label={l.title}
              className={`lane ${over === l.key ? (why ? 'blocked' : 'over') : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(l.key); }}
              onDragLeave={() => setOver((o) => (o === l.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); drop(l.key); }}>
              <div className="lane-head"><h2>{l.title}</h2><span className="n">{list.length}</span></div>
              <p className="lane-hint">{l.hint}</p>
              {list.map((c) => (
                <article key={c.id} draggable={c.status !== 'posted'}
                  className={`card-b ${drag?.id === c.id ? 'dragging' : ''} ${busy === c.id ? 'busy' : ''}`}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); setDrag(c); }}
                  onDragEnd={() => { setDrag(null); setOver(null); }}>
                  <Link className="t" href={`/items/${c.id}`}>{c.title}</Link>
                  <div className="m">{fmt(c.post_on)}{c.version ? ` · v${c.version}` : ''}{c.platforms ? ` · ${c.platforms}` : ''}</div>
                  {c.status === 'changes_needed' && <span className="tag back">Sent back</span>}
                  {c.status === 'draft' && <span className="tag draft">Not submitted yet</span>}
                  {c.note && <div className="note">{c.note}</div>}
                </article>
              ))}
            </section>
          );
        })}
      </div>

      {ask && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-label="Send back to Editing">
          <form className="dialog" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; const a = ask; setAsk(null); go(a.card, a.to, note.trim()); }}>
            <h2>Send "{ask.card.title}" back</h2>
            <p className="sub">What should change? This note shows on the card.</p>
            <textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Swap the sky shot at 0:12 for a real photo" />
            <div className="actions">
              <button type="submit" className="warn" disabled={!note.trim()}>Send back to Editing</button>
              <button type="button" className="secondary" onClick={() => setAsk(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
      {toast && <div className={`board-toast ${toast.err ? 'err' : ''}`} role="status">{toast.msg}</div>}
    </>
  );
}
