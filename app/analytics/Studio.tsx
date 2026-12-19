'use client';
// Interactive charts for the Analytics page, laid out like YouTube Studio:
// metric tabs with ▲▼ changes on top, one big chart underneath, and a crosshair you can drag
// along the timeline to read the exact numbers. Works with a mouse, a finger, or the arrow keys.
import { useEffect, useMemo, useRef, useState } from 'react';

const TZ = 'America/Denver';
import { NET_COLOR as COLORS } from '../lib/analytics.mjs';
// Fixed order, validated for colour-blind separation on the paper background (see DECISIONS.md).
const NET_COLOR: Record<string, string> = COLORS;
const LABEL: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
const NETS = ['instagram', 'facebook', 'tiktok', 'youtube'];
const CUR = '#2f6b45', PREV = '#8e978b';

const fmt = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  return s + (a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${a % 1e3 === 0 || a >= 1e5 ? Math.round(a / 1e3) : (a / 1e3).toFixed(1)}K` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : String(Math.round(a)));
};
const full = (n: number) => Math.round(n).toLocaleString('en-US');
const signed = (n: number) => `${n > 0 ? '+' : ''}${full(n)}`;

/** Green ▲ when up, red ▼ when down, grey when flat or there's nothing to compare with. */
export function Delta({ value, suffix }: { value: number | null | undefined; suffix?: string }) {
  if (value == null || !Number.isFinite(value)) return <span className="delta flat">–</span>;
  const pct = value * 100;
  const r = Math.abs(pct) < 9.95 ? Math.round(pct * 10) / 10 : Math.round(pct);
  if (r === 0) return <span className="delta flat">● 0%{suffix ? <span className="muted"> {suffix}</span> : null}</span>;
  return (
    <span className={`delta ${r > 0 ? 'up' : 'down'}`} aria-label={`${r > 0 ? 'up' : 'down'} ${Math.abs(r)}%${suffix ? ` ${suffix}` : ''}`}>
      {r > 0 ? '▲' : '▼'} {Math.abs(r)}%{suffix ? <span className="muted"> {suffix}</span> : null}
    </span>
  );
}
/** For counts that can go below zero (net followers): ▲ 24 more / ▼ 12 fewer than before, no percentages. */
export function DeltaCount({ now, before, suffix }: { now: number; before: number; suffix: string }) {
  const diff = Math.round(now - before);
  if (diff === 0) return <span className="delta flat">● same <span className="muted">{suffix}</span></span>;
  return <span className={`delta ${diff > 0 ? 'up' : 'down'}`}>{diff > 0 ? '▲' : '▼'} {full(Math.abs(diff))} {diff > 0 ? 'more' : 'fewer'}<span className="muted"> {suffix}</span></span>;
}
const pctChange = (now: number, before: number) => (before > 0 ? (now - before) / before : null);

function slotLabel(t: number, unit: string, long = false) {
  const d = new Date(t);
  if (unit === 'hour') return d.toLocaleString('en-US', { timeZone: TZ, weekday: long ? 'short' : undefined, month: 'short', day: 'numeric', hour: 'numeric' });
  if (unit === 'week') return `${long ? 'Week of ' : ''}${d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: long ? 'numeric' : undefined })}`;
  if (unit === 'month') return d.toLocaleDateString('en-US', { timeZone: TZ, month: long ? 'long' : 'short', year: 'numeric' });
  return d.toLocaleDateString('en-US', { timeZone: TZ, weekday: long ? 'short' : undefined, month: 'short', day: 'numeric', year: long ? 'numeric' : undefined });
}

function niceMax(v: number) {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v)), m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

function useWidth(fallback = 720) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

type Line = { key: string; name: string; color: string; dashed?: boolean; values: (number | null)[] };
type TipRow = { color?: string; dashed?: boolean; name: string; value: string; note?: React.ReactNode };

/**
 * A line chart with a crosshair. `tip(i)` returns the rows shown for the point under the cursor.
 * `domain` lets a chart start above zero (follower totals), otherwise the y-axis starts at 0.
 */
export function LineChart({ times, lines, unit, tip, height = 260, domain, label }: {
  times: number[]; lines: Line[]; unit: string; tip: (i: number) => TipRow[]; height?: number; domain?: 'fit'; label: string;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const padL = domain === 'fit' ? 52 : 44, padR = 12, padT = 12, padB = 26, H = height;
  const n = times.length;
  const all = lines.flatMap((l) => l.values.filter((v): v is number => v != null));
  let lo = 0, hi = niceMax(Math.max(0, ...all));
  if (domain === 'fit' && all.length) {
    const a = Math.min(...all), b = Math.max(...all), pad = Math.max(1, (b - a) * 0.15);
    lo = Math.floor(a - pad); hi = Math.ceil(b + pad);
  }
  const x = (i: number) => padL + (n <= 1 ? (W - padL - padR) / 2 : (i / (n - 1)) * (W - padL - padR));
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo || 1)) * (H - padT - padB);
  const ticks = [0, 1, 2, 3, 4].map((k) => lo + ((hi - lo) * k) / 4);
  const parts = W < 480 ? 2 : 4;
  const xTicks = n <= 1 ? [0] : Array.from(new Set(Array.from({ length: parts + 1 }, (_, k) => Math.round((k * (n - 1)) / parts))));
  const compact = ticks.map(fmt);
  const yLabels = new Set(compact).size < compact.length ? ticks.map(full) : compact;
  const path = (vals: (number | null)[]) => {
    let d = '', pen = false;
    vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const px = clientX - r.left;
    const i = n <= 1 ? 0 : Math.round(((px - padL) / (W - padL - padR)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { setHover((h) => Math.min(n - 1, (h ?? -1) + 1)); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { setHover((h) => Math.max(0, (h ?? n) - 1)); e.preventDefault(); }
    if (e.key === 'Escape') setHover(null);
  };
  if (!n) return <p className="muted">Nothing to chart in this range.</p>;
  const hx = hover == null ? 0 : x(hover);
  const rows = hover == null ? [] : tip(hover);
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={label} tabIndex={0} onKeyDown={key}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null); }} onBlur={() => setHover(null)}>
        {ticks.map((t, k) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="axis">{yLabels[k]}</text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="axis">{slotLabel(times[i], unit)}</text>
        ))}
        {lines.map((l) => (
          <path key={l.key} d={path(l.values)} fill="none" stroke={l.color} strokeWidth={2} strokeDasharray={l.dashed ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {n === 1 && lines.map((l) => l.values[0] != null && <circle key={l.key} cx={x(0)} cy={y(l.values[0]!)} r={4} fill={l.color} />)}
        {hover != null && (
          <g>
            <line x1={hx} x2={hx} y1={padT} y2={H - padB} className="crosshair" />
            {lines.map((l) => l.values[hover] != null && (
              <circle key={l.key} cx={hx} cy={y(l.values[hover]!)} r={5} fill={l.dashed ? '#fbfbf8' : l.color} stroke={l.dashed ? l.color : '#fbfbf8'} strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hover != null && (
        <div className="tip" role="status" style={{ left: Math.min(Math.max(hx, 90), W - 90), transform: hx > W * 0.6 ? 'translateX(-100%)' : hx < W * 0.4 ? 'none' : 'translateX(-50%)' }}>
          <b>{slotLabel(times[hover], unit, true)}</b>
          {rows.map((r) => (
            <span key={r.name} className="tip-row">
              {r.color && <span className={`sw${r.dashed ? ' dashed' : ''}`} style={{ borderColor: r.color, background: r.dashed ? 'transparent' : r.color }} />}
              <span className="tip-name">{r.name}</span>
              <b className="tip-val">{r.value}</b>
              {r.note && <span className="tip-note">{r.note}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Legend({ items }: { items: { name: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="legend">
      {items.map((it) => (
        <li key={it.name}><span className={`sw${it.dashed ? ' dashed' : ''}`} style={{ borderColor: it.color, background: it.dashed ? 'transparent' : it.color }} />{it.name}</li>
      ))}
    </ul>
  );
}

type Bucket = { views: number; interactions: number; posts: number; followers: number };
export type SeriesRow = { t: number; cur: Bucket; prev: Bucket; net: Record<string, Bucket> };
type Metric = 'views' | 'interactions' | 'posts' | 'followers';
const METRICS: { key: Metric; label: string; help: string }[] = [
  { key: 'views', label: 'Views', help: 'Views on posts that went out in each slot' },
  { key: 'interactions', label: 'Likes, comments, shares, saves', help: 'On posts that went out in each slot' },
  { key: 'posts', label: 'Posts', help: 'How many posts went out' },
  { key: 'followers', label: 'New followers', help: 'Followers gained minus followers lost' },
];

/** The top of the page: four metric tabs with ▲▼, one big chart for the chosen one. */
export function Overview({ rows, unit, compare, totals, nets, rangeLabel }: {
  rows: SeriesRow[]; unit: string; compare: boolean; rangeLabel: string;
  totals: Record<Metric, { now: number; before: number | null; ok: boolean }>; nets: string[];
}) {
  const [metric, setMetric] = useState<Metric>('views');
  const [split, setSplit] = useState(false);
  const times = rows.map((r) => r.t);
  const m = METRICS.find((x) => x.key === metric)!;
  const shownNets = NETS.filter((k) => nets.includes(k));
  const canSplit = shownNets.length > 1;
  const isSplit = split && canSplit;
  const lines: Line[] = isSplit
    ? shownNets.map((k) => ({ key: k, name: LABEL[k], color: NET_COLOR[k], values: rows.map((r) => r.net[k]?.[metric] ?? 0) }))
    : [
      ...(compare ? [{ key: 'prev', name: 'Period before', color: PREV, dashed: true, values: rows.map((r) => r.prev[metric]) }] : []),
      { key: 'cur', name: rangeLabel, color: CUR, values: rows.map((r) => r.cur[metric]) },
    ];
  const tip = (i: number): TipRow[] => {
    const r = rows[i];
    if (isSplit) return shownNets.map((k) => ({ color: NET_COLOR[k], name: LABEL[k], value: full(r.net[k]?.[metric] ?? 0) }));
    const out: TipRow[] = [{ color: CUR, name: metric === 'followers' ? 'Gained' : 'This period', value: metric === 'followers' ? signed(r.cur[metric]) : full(r.cur[metric]) }];
    if (compare) {
      out.push({ color: PREV, dashed: true, name: 'Period before', value: metric === 'followers' ? signed(r.prev[metric]) : full(r.prev[metric]) });
      if (metric !== 'followers') out.push({ name: 'Change', value: '', note: <Delta value={pctChange(r.cur[metric], r.prev[metric])} /> });
    }
    if (metric === 'views' && r.cur.posts) out.push({ name: 'Posts that went out', value: String(r.cur.posts) });
    return out;
  };
  return (
    <section className="panel studio">
      <div className="tabs" role="tablist" aria-label="Pick what to chart">
        {METRICS.map((x) => {
          const t = totals[x.key];
          const d = t.before != null ? pctChange(t.now, t.before) : null;
          return (
            <button key={x.key} type="button" role="tab" aria-selected={metric === x.key} className="tab" onClick={() => setMetric(x.key)}>
              <span className="tab-label">{x.label}</span>
              <span className="tab-value">{!t.ok ? '–' : x.key === 'followers' ? signed(t.now) : fmt(t.now)}</span>
              {compare && t.ok && (x.key === 'followers' && t.before != null
                ? <DeltaCount now={t.now} before={t.before} suffix="than before" />
                : <Delta value={d} suffix="vs. before" />)}
            </button>
          );
        })}
      </div>
      <div className="chart-head">
        <span className="muted">{m.help}{unit === 'hour' ? ', by hour' : unit === 'day' ? ', by day' : unit === 'week' ? ', by week' : ', by month'}. Drag across the chart to see the numbers.</span>
        {canSplit && (
          <span className="seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={!split} onClick={() => setSplit(false)}>Total</button>
            <button type="button" aria-pressed={split} onClick={() => setSplit(true)}>By platform</button>
          </span>
        )}
      </div>
      <LineChart times={times} lines={lines} unit={unit} tip={tip} label={`${m.label} over time`} />
      {(isSplit || compare) && <Legend items={lines.map((l) => ({ name: l.name, color: l.color, dashed: l.dashed })).sort((a, b) => (a.dashed ? 1 : 0) - (b.dashed ? 1 : 0))} />}
      <details className="fold">
        <summary>Show as a table</summary>
        <div className="scroll"><table>
          <thead><tr><th>When</th><th>This period</th>{compare && <th>Period before</th>}{shownNets.map((k) => <th key={k}>{LABEL[k]}</th>)}</tr></thead>
          <tbody>{rows.filter((r) => r.cur[metric] || r.prev[metric]).map((r) => (
            <tr key={r.t}><td>{slotLabel(r.t, unit, true)}</td><td>{full(r.cur[metric])}</td>{compare && <td>{full(r.prev[metric])}</td>}
              {shownNets.map((k) => <td key={k}>{full(r.net[k]?.[metric] ?? 0)}</td>)}</tr>
          ))}</tbody>
        </table></div>
      </details>
    </section>
  );
}

/** One card per platform: follower count now, change in the range with ▲▼, and a chart you can scrub. */
export function Followers({ nets }: { nets: { key: string; points: { date: string; value: number }[]; before: number | null }[] }) {
  // Full scale (from zero) by default so small changes look small; Zoom in to see day-to-day wiggles.
  const [zoom, setZoom] = useState(false);
  if (!nets.length) return <p className="muted">No follower numbers for this range.</p>;
  return (
    <>
    <div className="chart-head" style={{ padding: '0 0 10px' }}>
      <span className="muted">{zoom ? 'Zoomed in: small changes look big. The numbers are exact either way.' : 'Full scale from zero, so the lines show the true size of each change.'}</span>
      <span className="seg" role="group" aria-label="Chart scale">
        <button type="button" aria-pressed={!zoom} onClick={() => setZoom(false)}>Full scale</button>
        <button type="button" aria-pressed={zoom} onClick={() => setZoom(true)}>Zoom in</button>
      </span>
    </div>
    <div className="fol-grid">
      {nets.map(({ key, points, before }) => {
        const first = points[0].value, last = points[points.length - 1].value;
        const gained = last - first;
        const times = points.map((p) => Date.parse(p.date));
        const span = (times[times.length - 1] - times[0]) / 86400000;
        const unit = span > 400 ? 'month' : 'day';
        return (
          <div key={key} className="fol-card">
            <span className="tile-label"><span className="sw" style={{ background: NET_COLOR[key], borderColor: NET_COLOR[key] }} />{LABEL[key]}</span>
            <span className="tile-value">{full(last)}</span>
            <span className="fol-change">
              <b className={gained > 0 ? 'up' : gained < 0 ? 'down' : 'flat'}>{gained > 0 ? '▲ ' : gained < 0 ? '▼ ' : ''}{full(Math.abs(gained))}</b>
              {' '}<Delta value={first > 0 ? gained / first : null} />
              <span className="muted"> in this range</span>
            </span>
            {before != null && <span className="muted fol-prev">Period before: {signed(before)} · <DeltaCount now={gained} before={before} suffix="than before" /></span>}
            <LineChart height={170} domain={zoom ? 'fit' : undefined} times={times} unit={unit} label={`${LABEL[key]} followers over time`}
              lines={[{ key, name: LABEL[key], color: NET_COLOR[key], values: points.map((p) => p.value) }]}
              tip={(i) => {
                const prev = i > 0 ? points[i].value - points[i - 1].value : 0;
                return [
                  { color: NET_COLOR[key], name: 'Followers', value: full(points[i].value) },
                  ...(i > 0 ? [{ name: 'That day', value: signed(prev) }] : []),
                  { name: 'Since the start', value: signed(points[i].value - first) },
                ];
              }} />
          </div>
        );
      })}
    </div>
    </>
  );
}

type Group = { key: string; posts: number; views: number; interactions: number; avgViews: number; engagement: number | null };
/** Bars with a hover/tap card showing the full numbers behind each bar. */
export function HoverBars({ groups, label, colors }: { groups: Group[]; label: string; colors?: Record<string, string> }) {
  const [on, setOn] = useState<string | null>(null);
  const max = Math.max(1, ...groups.map((g) => g.avgViews));
  const best = useMemo(() => groups.reduce((a, g) => (g.posts && g.avgViews > (a?.avgViews ?? -1) ? g : a), null as Group | null), [groups]);
  return (
    <div className="bars" role="list" aria-label={label} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setOn(null); }}>
      {groups.map((g) => (
        <div key={g.key} role="listitem" tabIndex={0} className={`bar-row ${best?.key === g.key ? 'best' : ''} ${on === g.key ? 'on' : ''}`}
          onPointerEnter={() => setOn(g.key)} onPointerDown={() => setOn(g.key)} onFocus={() => setOn(g.key)} onBlur={() => setOn(null)}>
          <span className="bar-key">{g.key}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(g.avgViews / max) * 100}%`, background: colors?.[g.key] }} /></span>
          <span className="bar-val">{g.posts ? `${fmt(g.avgViews)} avg` : <span className="muted">no posts</span>}</span>
          {on === g.key && (
            <span className="bar-tip" role="status">
              {g.posts
                ? <>{g.posts} post{g.posts === 1 ? '' : 's'} · {full(g.views)} views in all · {full(g.avgViews)} per post · {full(g.interactions)} likes, comments, shares, saves{g.engagement != null ? ` · ${(g.engagement * 100).toFixed(1)}% engagement` : ''}</>
                : 'No posts went out here in this range.'}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
