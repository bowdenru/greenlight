'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';

type Row = {
  network: string; kind: string; url: string; text: string; thumb: string; date: string | null;
  views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; interactions: number;
  card?: { id: number; title: string };
};
const LABEL: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
const COLS: [keyof Row, string][] = [['date', 'Posted'], ['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['interactions', 'Total']];
const n = (v: number | null) => (v == null ? '–' : v.toLocaleString('en-US'));

// Every post in the range. Tap a column to sort by it.
export function PostTable({ rows }: { rows: Row[] }) {
  const [sort, setSort] = useState<keyof Row>('views');
  const [asc, setAsc] = useState(false);
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const x = a[sort] ?? -1, y = b[sort] ?? -1;
    return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
  }), [rows, sort, asc]);
  const shown = all ? sorted : sorted.slice(0, 25);
  const pick = (k: keyof Row) => { if (k === sort) setAsc(!asc); else { setSort(k); setAsc(false); } };
  if (!rows.length) return <p className="muted">No posts in this range.</p>;
  return (
    <>
      <div className="scroll">
        <table className="posts-table">
          <thead>
            <tr>
              <th scope="col">Post</th>
              {COLS.map(([k, label]) => (
                <th key={k} scope="col" aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="sort" onClick={() => pick(k)}>{label}{sort === k ? (asc ? ' ↑' : ' ↓') : ''}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((p, i) => (
              <tr key={`${p.network}${p.url}${i}`}>
                <td className="post-cell">
                  {p.thumb ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="thumb-blank" aria-hidden="true" />}
                  <span>
                    <span className="net">{LABEL[p.network] ?? p.network} · {p.kind}</span>
                    {p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.text.slice(0, 80) || 'Open post'}</a> : <span>{p.text.slice(0, 80)}</span>}
                    {p.card && <> <Link className="card-link" href={`/items/${p.card.id}`}>Greenlight card</Link></>}
                  </span>
                </td>
                <td>{p.date ? new Date(p.date).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', year: '2-digit' }) : '–'}</td>
                <td><b>{n(p.views)}</b></td><td>{n(p.likes)}</td><td>{n(p.comments)}</td><td>{n(p.shares)}</td><td>{n(p.saves)}</td><td>{n(p.interactions)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 25 && <p><button type="button" className="secondary" onClick={() => setAll(!all)}>{all ? 'Show the top 25' : `Show all ${rows.length} posts`}</button></p>}
    </>
  );
}
