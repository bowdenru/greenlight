import { Flash } from '../../components/Flash';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { me, CHECKS, KIND_LABEL } from '../../lib/supabase';
import { submitVersion, reviewVersion, updateItem, stepAction, scheduleInMetricool, unscheduleFromMetricool, suggestPost, saveToDrive } from '../../actions';
import { CopyButton } from '../../components/CopyButton';
import { NETWORKS, metricoolReady, fetchPosts } from '../../lib/metricool';
import { driveReady } from '../../lib/gdrive';
import { matchCards, fmtN, NETWORK_LABEL } from '../../lib/analytics.mjs';
import { nextStep, STAGES, stageOf } from '../../lib/nextstep.mjs';
import { SubmitButton } from '../../components/SubmitButton';
import { Review } from '../../components/Review';
import { MediaField } from '../../components/MediaField';
import { CaptionField, BrandNotes } from '../../components/CaptionField';
import { brandIssues } from '../../lib/brand.mjs';
import { wordDiff, versionChanges } from '../../lib/compare.mjs';

export const dynamic = 'force-dynamic';

type Version = {
  id: number; number: number; caption: string; media_url: string | null; submitted_at: string;
  submitted_by: string; [k: string]: unknown;
};
type Review = { id: number; version_id: number; reviewer: string; decision: string; note: string; created_at: string };

const when = (ts: string) =>
  new Date(ts).toLocaleString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default async function Item({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { error, ok } = await searchParams;
  const { sb, profile } = await me();
  const { data: item } = await sb.from('items').select('*, promotions(name, promo_code)').eq('id', id).single();
  if (!item) notFound();
  const { data: vdata } = await sb.from('versions').select('*').eq('item_id', id).order('number', { ascending: false });
  const versions = (vdata ?? []) as Version[];
  const vIds = versions.map((v) => v.id);
  const { data: rdata } = vIds.length
    ? await sb.from('reviews').select('*').in('version_id', vIds).order('id', { ascending: false })
    : { data: [] };
  const reviews = (rdata ?? []) as Review[];
  const { data: people } = await sb.from('profiles').select('id, name');
  const { data: cdata } = vIds.length
    ? await sb.from('comments').select('id, version_id, at_seconds, body, author, created_at, resolved_at').in('version_id', vIds)
    : { data: [] };
  // Uploaded files are private; give each version a short-lived link to play it.
  const playUrl = new Map<number, string | null>();
  await Promise.all(versions.map(async (v) => {
    if (v.media_url?.startsWith('storage:')) {
      const { data } = await sb.storage.from('media').createSignedUrl(v.media_url.slice(8), 60 * 60 * 4);
      playUrl.set(v.id, data?.signedUrl ?? null);
    } else playUrl.set(v.id, v.media_url);
  }));
  const { data: activity } = await sb.from('audit_log').select('id, actor, action, detail, at').eq('item_id', id).order('id', { ascending: false }).limit(30);
  const name = (uid: string | null) => (uid ? people?.find((p) => p.id === uid)?.name ?? 'Someone' : 'Greenlight');
  const latest = versions[0] ?? null;
  const { data: filed } = await sb.from('drive_files').select('link, path').eq('item_id', id).maybeSingle();
  const promo = item.promotions as unknown as { name: string; promo_code: string } | null;
  const failed = latest ? CHECKS.filter(([k]) => !latest[k]) : [];

  const step = nextStep(item.status, profile?.role);
  let downloadUrl: string | null = latest?.media_url ?? null;
  if (latest?.media_url?.startsWith('storage:')) {
    const { data } = await sb.storage.from('media').createSignedUrl(latest.media_url.slice(8), 60 * 60 * 4, { download: true });
    downloadUrl = data?.signedUrl ?? null;
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
  const wantNets = (item.platforms ?? '').toLowerCase();
  const mcReady = metricoolReady();
  const stage = stageOf(item.status);
  const sentBack = item.status === 'changes_needed' && latest ? reviews.find((r) => r.version_id === latest.id && r.decision === 'changes_needed') : null;
  const approvedState = ['approved', 'ready'].includes(item.status);
  const turnText = approvedState && profile?.role !== 'content_manager' ? 'Waiting on the Content Manager'
    : step.turn === 'editor' ? (item.assignee ? `Waiting on ${name(item.assignee).split(' (')[0]}` : 'Waiting on an editor')
    : step.turn === 'approver' ? 'Waiting on Emily or Scott' : step.turn === 'anyone' ? 'Anyone can do this' : '';
  const fmtDay = (d: string, long = false) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', long ? { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' });

  const hhmm = (item.post_time as string | null)?.slice(0, 5) ?? '';
  const fmtTime = (t: string) => new Date(`2000-01-01T${t}:00Z`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const suggestion = item.post_on ? `${fmtDay(item.post_on, true)}${hhmm ? ` at ${fmtTime(hhmm)}` : ''}` : '';
  const suggestFields = (
    <div className="two-col">
      <div><label htmlFor="suggest_day">Suggested day (optional)</label><input id="suggest_day" name="suggest_day" type="date" min={today} defaultValue={item.post_on ?? ''} /></div>
      <div><label htmlFor="suggest_time">Time (optional)</label><input id="suggest_time" name="suggest_time" type="time" defaultValue={hhmm} /></div>
    </div>
  );
  const selfCard = (
    <div className="pub-card">
      <h3>Post it yourself</h3>
      <p className="muted">For trending sounds or Edits effects. Post from the Instagram or Edits app, then come back and tap the last button.</p>
      <ol className="self-steps">
        <li>{downloadUrl ? <a className="button secondary wide" href={downloadUrl} target="_blank" rel="noreferrer" download>Download the video</a> : <span className="muted">No video attached.</span>}</li>
        <li><CopyButton text={latest?.caption ?? ''} /></li>
        <li>Post it in Instagram or Edits with your sound.</li>
        <li><form action={stepAction}><input type="hidden" name="item_id" value={item.id} /><input type="hidden" name="to" value="posted" />
          <SubmitButton className="wide" pendingText="Saving…">It’s posted</SubmitButton></form></li>
      </ol>
    </div>
  );

  // Once it's out: how it's doing on each platform (matched to this card by its caption).
  type Result = { network: string; kind: string; url: string; views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; card?: { id: number } };
  let results: Result[] | null = null;
  if (['posted', 'archived'].includes(item.status) && mcReady && latest?.caption) {
    const out = (item.posted_at ?? item.scheduled_for ?? item.updated_at) as string;
    const from = new Date(new Date(out).getTime() - 2 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
    try {
      const { posts } = await fetchPosts(from, today);
      results = (matchCards(posts, [{ id: item.id, title: item.title, caption: latest.caption }]) as Result[]).filter((p) => p.card?.id === item.id);
    } catch { results = null; }
  }

  const uploadForm = (
    <form action={submitVersion} className="step-form">
      <input type="hidden" name="item_id" value={item.id} />
      <label>The video or photo</label>
      <MediaField itemId={item.id} defaultValue={latest?.media_url ?? ''} />
      <label htmlFor="caption">Caption</label>
      <CaptionField defaultValue={latest?.caption ?? ''} />
      <fieldset className="checklist">
        <legend>Check each one before you send it</legend>
        {CHECKS.map(([k, label]) => (
          <label className="check" key={k}><input type="checkbox" name={k} /> {label}</label>
        ))}
      </fieldset>
      <SubmitButton className="wide big" pendingText="Sending…">Send for review</SubmitButton>
    </form>
  );

  return (
    <>
      <p style={{ margin: '0 0 10px' }}><Link href="/" className="muted">← Board</Link></p>
      <h1 className="item-title">{item.title}</h1>
      <p className="sub">
        {[KIND_LABEL[item.kind], item.due_on && `Due ${fmtDay(item.due_on)}`, item.post_on && `Posts ${fmtDay(item.post_on, true)}`, item.platforms, promo && `${promo.name} (${promo.promo_code})`]
          .filter(Boolean).join(' · ')}
      </p>

      <ol className="progress" aria-label="Progress">
        {STAGES.map((st: string, i: number) => (
          <li key={st} className={i < stage ? 'done' : i === stage ? 'now' : ''} aria-current={i === stage ? 'step' : undefined}>{st}</li>
        ))}
      </ol>

      {error && <Flash kind="error"><strong>Didn’t work.</strong> {error.charAt(0).toUpperCase() + error.slice(1)}</Flash>}
      {ok && <Flash kind="ok">{ok}</Flash>}

      <section className={`next ${step.action ? 'yours' : ''}`} aria-label="Next step">
        <h2>{step.title}</h2>
        {turnText && <p className="turn">{step.action && step.turn !== 'anyone' ? 'Your turn' : turnText}</p>}
        {sentBack?.note && <p className="sent-back"><strong>What to change:</strong> “{sentBack.note}”</p>}
        {item.status === 'in_review' && failed.length > 0 && (
          <p className="error" style={{ margin: '0 0 10px' }}>{failed.length === 1 ? 'One brand check was not ticked' : `${failed.length} brand checks were not ticked`}, so this can only be sent back.</p>
        )}

        {step.action === 'start' && (
          <form action={stepAction}><input type="hidden" name="item_id" value={item.id} /><input type="hidden" name="to" value="editing" />
            <SubmitButton className="wide big" pendingText="Starting…">Start editing</SubmitButton></form>
        )}
        {step.action === 'upload' && uploadForm}
        {step.action === 'decide' && latest && (
          <form action={reviewVersion} className="step-form">
            <input type="hidden" name="item_id" value={item.id} />
            <input type="hidden" name="version_id" value={latest.id} />
            <label htmlFor="note">Note (needed if you send it back)</label>
            <textarea id="note" name="note" rows={2} placeholder="What to change, or a quick “looks great”" />
            {failed.length === 0 && suggestFields}
            {failed.length === 0 && <p className="muted" style={{ margin: '0 0 10px' }}>If you approve, the Content Manager schedules it. A suggested day is filled in for them.</p>}
            <div className="two-buttons">
              {failed.length === 0 && <SubmitButton name="decision" value="approved" className="big" pendingText="Saving…">Approve</SubmitButton>}
              <SubmitButton name="decision" value="changes_needed" className="warn big" pendingText="Saving…">Send back</SubmitButton>
            </div>
          </form>
        )}
        {step.action === 'publish' && (
          <div className="publish">
            <form action={scheduleInMetricool} className="pub-card">
              <h3>Schedule with Metricool</h3>
              <p className="muted">Goes out on its own at the time you pick. Best for most posts.</p>
              {suggestion && <p className="suggested">Suggested: <b>{suggestion}</b></p>}
              <input type="hidden" name="item_id" value={item.id} />
              <div className="two-col">
                <div><label htmlFor="date">Day</label><input id="date" name="date" type="date" min={today} defaultValue={item.post_on ?? ''} required /></div>
                <div><label htmlFor="time">Time</label><input id="time" name="time" type="time" defaultValue={hhmm || '17:00'} required /></div>
              </div>
              <fieldset className="nets"><legend>Post to</legend>
                {NETWORKS.map(([k, label]) => (
                  <label key={k} className="check"><input type="checkbox" name="network" value={k}
                    defaultChecked={!wantNets || wantNets.includes(k === 'youtube' ? 'youtube' : k)} /> {label}</label>
                ))}
              </fieldset>
              {!mcReady && <p className="error" style={{ margin: '8px 0' }}>Metricool isn’t connected yet, so this button won’t work until the token is added.</p>}
              <SubmitButton className="wide big" pendingText="Sending to Metricool…">Schedule</SubmitButton>
            </form>
            {selfCard}
          </div>
        )}
        {step.action === 'suggest' && (
          <div className="publish">
            <form action={suggestPost} className="pub-card">
              <h3>Suggest a day</h3>
              <p className="muted">{suggestion ? <>Suggested now: <b>{suggestion}</b>. Change it if you like.</> : 'Optional. The Content Manager picks the final day and time.'}</p>
              <input type="hidden" name="item_id" value={item.id} />
              {suggestFields}
              <SubmitButton className="wide" pendingText="Sending…">Send suggestion</SubmitButton>
            </form>
            {selfCard}
          </div>
        )}
        {step.action === 'scheduled' && (
          <div>
            <p style={{ marginTop: 0 }}><b>{item.scheduled_for ? new Date(item.scheduled_for).toLocaleString('en-US', { timeZone: 'America/Denver', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}</b>
              {item.networks && <> on {item.networks.split(',').map((n: string) => NETWORKS.find(([k]) => k === n)?.[1] ?? n).join(', ')}</>}.</p>
            <p className="muted">Greenlight marks it Posted by itself once it goes live. Need a change? Unschedule it first.</p>
            <div className="two-buttons">
              <form action={unscheduleFromMetricool}><input type="hidden" name="item_id" value={item.id} />
                <SubmitButton className="secondary wide" pendingText="Unscheduling…">Unschedule</SubmitButton></form>
              <form action={stepAction}><input type="hidden" name="item_id" value={item.id} /><input type="hidden" name="to" value="posted" />
                <SubmitButton className="secondary wide" pendingText="Saving…">It already went out</SubmitButton></form>
            </div>
          </div>
        )}
        {step.action === 'archive' && (
          <form action={stepAction}><input type="hidden" name="item_id" value={item.id} /><input type="hidden" name="to" value="archived" />
            <SubmitButton className="wide secondary" pendingText="Saving…">Archive</SubmitButton></form>
        )}
      </section>

      {['scheduled', 'posted', 'archived'].includes(item.status) && (filed || (driveReady() && latest?.media_url)) && (
        <section className="panel drive-panel" aria-label="Saved in Drive">
          {filed
            ? <p style={{ margin: 0 }}>✓ Saved in Drive: <a href={filed.link} target="_blank" rel="noreferrer">{filed.path}</a></p>
            : <form action={saveToDrive} className="keep"><input type="hidden" name="item_id" value={item.id} />
                <p className="muted" style={{ marginTop: 0 }}>This video isn’t in the Drive folder yet. It usually saves by itself within a minute.</p>
                <SubmitButton className="secondary" pendingText="Saving…">Save to Drive</SubmitButton></form>}
        </section>
      )}

      {results && (
        <section className="panel" aria-label="Results">
          <h3 style={{ marginBottom: 8 }}>How it’s doing</h3>
          {results.length ? (
            <div className="scroll"><table className="posts-table">
              <thead><tr><th>Platform</th><th>Views</th><th>Likes</th><th>Comments</th><th>Shares</th><th>Saves</th></tr></thead>
              <tbody>{results.map((p, i) => (
                <tr key={i}><td>{p.url ? <a href={p.url} target="_blank" rel="noreferrer">{NETWORK_LABEL[p.network] ?? p.network}</a> : NETWORK_LABEL[p.network]}</td>
                  <td><b>{p.views == null ? '–' : fmtN(p.views)}</b></td><td>{p.likes ?? '–'}</td><td>{p.comments ?? '–'}</td><td>{p.shares ?? '–'}</td><td>{p.saves ?? '–'}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="muted" style={{ margin: 0 }}>No numbers yet. Metricool usually has them within a few hours of posting.</p>}
          <p className="muted" style={{ margin: '8px 0 0' }}><Link href="/analytics">See all analytics →</Link></p>
        </section>
      )}

      {latest && (
        <section className="panel" aria-label={`Version ${latest.number}`}>
          <div className="version-head">
            <h3>{versions.length > 1 ? `Version ${latest.number}` : 'The video'}</h3>
            <span className="muted">{name(latest.submitted_by).split(' (')[0]}, {when(latest.submitted_at)}</span>
          </div>
          <Review key={latest.id} versionId={latest.id} url={playUrl.get(latest.id) ?? null} fileKey={latest.media_url} canComment={!!profile && item.status !== 'archived'}
            notes={(cdata ?? []).filter((c) => c.version_id === latest.id).map((c) => ({
              id: c.id, at_seconds: c.at_seconds == null ? null : Number(c.at_seconds), body: c.body,
              author: `${name(c.author).split(' (')[0]}, ${when(c.created_at)}`, created_at: c.created_at, resolved: !!c.resolved_at }))} />
          <p className="caption">{latest.caption || <span className="muted">No caption yet</span>}</p>
          {latest.caption && <BrandNotes issues={brandIssues(latest.caption) as { level: string; text: string }[]} />}
          {(() => { const prev = versions[1]; const changes = prev ? versionChanges(prev, latest, CHECKS) : null; return changes?.captionChanged ? (
            <details className="fold"><summary>What changed since version {prev!.number}</summary>
              <p className="diff">{wordDiff(prev!.caption, latest.caption).map((r: { type: string; text: string }, k: number) =>
                r.type === 'same' ? <span key={k}>{r.text}</span> : r.type === 'add' ? <ins key={k}>{r.text}</ins> : <del key={k}>{r.text}</del>)}</p>
            </details>) : null; })()}
        </section>
      )}

      <details className="panel fold">
        <summary>The request{!['posted', 'archived'].includes(item.status) ? ' (tap to edit)' : ''}</summary>
        {item.details ? <p style={{ whiteSpace: 'pre-wrap' }}>{item.details.replace(/\*\*/g, '')}</p> : <p className="muted">No details written.</p>}
        {profile && !['posted', 'archived'].includes(item.status) && (
          <form action={updateItem}>
            <input type="hidden" name="item_id" value={item.id} />
            <label htmlFor="e-title">Name</label>
            <input id="e-title" name="title" defaultValue={item.title} required />
            <label htmlFor="e-kind">What is it?</label>
            <select id="e-kind" name="kind" defaultValue={item.kind}>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <div className="two-col">
              <div><label htmlFor="e-due">Due date</label><input id="e-due" name="due_on" type="date" defaultValue={item.due_on ?? ''} /></div>
              <div><label htmlFor="e-post">Post date</label><input id="e-post" name="post_on" type="date" defaultValue={item.post_on ?? ''} /></div>
            </div>
            <label htmlFor="e-plat">Where it posts</label>
            <input id="e-plat" name="platforms" defaultValue={item.platforms} />
            <label htmlFor="e-det">Details</label>
            <textarea id="e-det" name="details" rows={5} defaultValue={item.details} />
            <div className="actions"><SubmitButton pendingText="Saving…">Save changes</SubmitButton></div>
          </form>
        )}
      </details>

      {(versions.length > 1 || reviews.length > 0) && (
        <details className="panel fold">
          <summary>Earlier versions and decisions</summary>
          {versions.map((v) => {
            const vr = reviews.filter((r) => r.version_id === v.id);
            return (
              <div key={v.id} className="older-v">
                <strong>Version {v.number}</strong> <span className="muted">{name(v.submitted_by).split(' (')[0]}, {when(v.submitted_at)}</span>
                {v.id !== latest?.id && playUrl.get(v.id) && <> · <a href={playUrl.get(v.id)!} target="_blank" rel="noreferrer">open</a></>}
                <ul className="checks" aria-label="Brand checklist">
                  {CHECKS.map(([k, label]) => <li key={k} className={v[k] ? 'pass' : 'fail'}>{label}</li>)}
                </ul>
                {vr.map((r) => (
                  <div key={r.id} className={`verdict ${r.decision === 'approved' ? 'yes' : 'no'}`}>
                    <strong>{r.decision === 'approved' ? 'Approved' : 'Sent back'}</strong> by {name(r.reviewer).split(' (')[0]}, {when(r.created_at)}
                    {r.note && <div>“{r.note}”</div>}
                  </div>
                ))}
              </div>
            );
          })}
        </details>
      )}

      {!!activity?.length && (
        <details className="panel fold">
          <summary>History</summary>
          <ul className="history">
            {activity.map((a) => (
              <li key={a.id}>
                {when(a.at)}: {name(a.actor).split(' (')[0]}, {a.action}
                {(a.detail as { note?: string })?.note ? `, “${(a.detail as { note?: string }).note}”` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
