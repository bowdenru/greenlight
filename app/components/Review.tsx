'use client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { addComment, resolveComment } from '../actions';

export type Note = { id: number; at_seconds: number | null; body: string; author: string; created_at: string; resolved: boolean };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// The Frame.io part: watch the cut, pause anywhere, leave a note pinned to that moment.
export function Review({ versionId, url: freshUrl, fileKey, notes, canComment }: { versionId: number; url: string | null; fileKey?: string | null; notes: Note[]; canComment: boolean }) {
  // Private files get a new short-lived link on every page refresh. Keep the first one while the file
  // is the same, so posting a comment doesn't reload the video and send it back to 0:00.
  const [url, setUrl] = useState(freshUrl);
  const [key, setKey] = useState(fileKey ?? freshUrl);
  if ((fileKey ?? freshUrl) !== key) { setKey(fileKey ?? freshUrl); setUrl(freshUrl); }
  const router = useRouter();
  const vid = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [pinned, setPinned] = useState(true);
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [pending, start] = useTransition();
  const [broken, setBroken] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // Ticks show at once; the server catches up behind them.
  const [flip, setFlip] = useState<Record<number, boolean>>({});
  // A file can fail before the page is interactive; catch that too.
  useEffect(() => {
    if (img.current?.complete && img.current.naturalWidth === 0) setBroken(true);
    if (vid.current?.error) setBroken(true);
  }, [url]);
  useEffect(() => setFlip({}), [notes]);

  const clean = (url ?? '').split('?')[0].toLowerCase();
  const isImage = /\.(png|jpe?g|webp|gif|avif|heic)$/.test(clean);
  const isVideo = !isImage && (/\.(mp4|mov|webm|m4v)$/.test(clean) || clean.includes('/storage/v1/object/sign/'));
  const sorted = useMemo(() => notes.map((n) => (n.id in flip ? { ...n, resolved: flip[n.id] } : n)).sort((a, b) => (a.at_seconds ?? 1e9) - (b.at_seconds ?? 1e9) || a.id - b.id), [notes, flip]);
  const open = sorted.filter((n) => !n.resolved);
  const shown = showDone ? sorted : open;

  const seek = (s: number) => { if (vid.current) { vid.current.currentTime = s; vid.current.pause(); setT(s); } };

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    const at = isVideo && pinned ? Math.round(t * 100) / 100 : null;
    setErr('');
    start(async () => {
      const r = await addComment(versionId, at, body.trim());
      if (r.ok) { setBody(''); router.refresh(); } else setErr((r as { error: string }).error);
    });
  }
  function toggle(n: Note) {
    setFlip((f) => ({ ...f, [n.id]: !n.resolved }));
    start(async () => { await resolveComment(n.id, !n.resolved); router.refresh(); });
  }

  return (
    <div className="review">
      {!url ? <p className="muted">No photo or video on this version.</p>
        : broken || (!isVideo && !isImage) ? (
          <div className="media-fallback"><span>{broken ? 'This file couldn’t be shown here.' : 'Preview not available for this link.'}</span><a href={url} target="_blank" rel="noreferrer">Open the file</a></div>
        ) : isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={img} className="media" src={url} alt="The photo submitted with this version" onError={() => setBroken(true)} />
        ) : (
          <>
            <video ref={vid} className="media" src={url} controls playsInline preload="metadata"
              onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onError={() => setBroken(true)} />
            {dur > 0 && (
              <div className="markers" aria-label="Comments on the timeline">
                <div className="playhead" style={{ left: `${(t / dur) * 100}%` }} />
                {sorted.filter((n) => n.at_seconds != null).map((n) => (
                  <button key={n.id} type="button" className={`mk ${n.resolved ? 'done' : ''}`} style={{ left: `${(n.at_seconds! / dur) * 100}%` }}
                    title={`${clock(n.at_seconds!)}  ${n.body}`} aria-label={`Comment at ${clock(n.at_seconds!)}`} onClick={() => seek(n.at_seconds!)} />
                ))}
              </div>
            )}
          </>
        )}

      {canComment && (
        <form className="comment-box" onSubmit={send}>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} onFocus={() => vid.current?.pause()} placeholder={isVideo ? 'Pause where you want a change, then type your note…' : 'Type a note about this version…'} rows={2} />
          <div className="row">
            {isVideo && (
              <label className="check" style={{ margin: 0 }}>
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin to <strong>{clock(t)}</strong>
              </label>
            )}
            <button type="submit" disabled={pending || !body.trim()}>{pending ? 'Saving…' : 'Add comment'}</button>
          </div>
          {err && <div className="error" style={{ marginTop: 8 }}>{err}</div>}
        </form>
      )}

      <div className="notes-head">
        <strong>{open.length ? `${open.length} open ${open.length === 1 ? 'comment' : 'comments'}` : 'No open comments'}</strong>
        {sorted.length > open.length && (
          <button type="button" className="link" onClick={() => setShowDone((x) => !x)}>
            {showDone ? 'Hide resolved' : `Show ${sorted.length - open.length} resolved`}
          </button>
        )}
      </div>
      <ul className="notes">
        {shown.map((n) => (
          <li key={n.id} className={n.resolved ? 'done' : ''}>
            <input type="checkbox" checked={n.resolved} onChange={() => toggle(n)} aria-label={n.resolved ? 'Reopen' : 'Mark done'} />
            <div>
              {n.at_seconds != null && <button type="button" className="ts" onClick={() => seek(n.at_seconds!)}>{clock(n.at_seconds)}</button>}
              <span className="body">{n.body}</span>
              <div className="who">{n.author}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
