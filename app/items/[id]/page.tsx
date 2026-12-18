import { Flash } from '../../components/Flash';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { me, CHECKS, KIND_LABEL } from '../../lib/supabase';
import { submitVersion, reviewVersion, markReady, markPosted, updateItem } from '../../actions';
import { SubmitButton } from '../../components/SubmitButton';
import { StatusSign } from '../../components/StatusSign';
import { Review } from '../../components/Review';
import { MediaField } from '../../components/MediaField';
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
  const isCM = profile?.role === 'content_manager';
  const isApprover = profile?.role === 'approver';
  const promo = item.promotions as unknown as { name: string; promo_code: string } | null;
  const failed = latest ? CHECKS.filter(([k]) => !latest[k]) : [];

  return (
    <>
      <p style={{ margin: '0 0 10px' }}><Link href="/" className="muted">← Back to the board</Link></p>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1>{item.title}</h1>
        <StatusSign status={item.status} />
      </div>
      <p className="sub">
        {[item.assignee && `On it: ${name(item.assignee)}`, KIND_LABEL[item.kind], item.due_on && `Due ${new Date(item.due_on + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`, item.platforms, item.post_on && `Posts ${new Date(item.post_on + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}`, promo && `${promo.name} (${promo.promo_code})`]
          .filter(Boolean).join('  ·  ')}
      </p>
      {item.details && <div className="panel" style={{ whiteSpace: 'pre-wrap', marginBottom: 16 }}><h3>Request</h3>{item.details}</div>}
      {profile && !['posted', 'archived'].includes(item.status) && (
        <details className="panel edit-req" style={{ marginBottom: 16 }}>
          <summary>Edit request details</summary>
          <form action={updateItem}>
            <input type="hidden" name="item_id" value={item.id} />
            <label htmlFor="e-title">Name</label>
            <input id="e-title" name="title" defaultValue={item.title} required />
            <label htmlFor="e-kind">What is it?</label>
            <select id="e-kind" name="kind" defaultValue={item.kind}>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><label htmlFor="e-due">Due date</label><input id="e-due" name="due_on" type="date" defaultValue={item.due_on ?? ''} /></div>
              <div><label htmlFor="e-post">Post date</label><input id="e-post" name="post_on" type="date" defaultValue={item.post_on ?? ''} /></div>
            </div>
            <label htmlFor="e-plat">Where it posts</label>
            <input id="e-plat" name="platforms" defaultValue={item.platforms} />
            <label htmlFor="e-det">Details</label>
            <textarea id="e-det" name="details" rows={5} defaultValue={item.details} />
            <div className="actions"><SubmitButton pendingText="Saving…">Save changes</SubmitButton></div>
          </form>
        </details>
      )}
      {error && <Flash kind="error"><strong>Refused.</strong> {error}</Flash>}
      {ok && <Flash kind="ok">{ok}</Flash>}

      <div className="item-layout">
        <div>
          {versions.length === 0 && (
            <div className="panel"><h3>No versions yet</h3><p className="muted">{isCM ? 'Submit the first version on the right when it’s ready for review.' : 'The Content Manager hasn’t submitted this one yet.'}</p></div>
          )}
          {versions.map((v, idx) => {
            const vr = reviews.filter((r) => r.version_id === v.id);
            const isLatest = v.id === latest?.id;
            const prev = versions[idx + 1];
            const changes = isLatest && prev ? versionChanges(prev, v, CHECKS) : null;
            return (
              <article className={`panel${isLatest ? '' : ' older'}`} key={v.id} aria-label={`Version ${v.number}`}>
                <div className="version-head">
                  <h3>Version {v.number}{isLatest && <span className="muted" style={{ fontFamily: 'var(--body)', fontWeight: 400 }}>  (latest)</span>}</h3>
                  <span className="muted">{name(v.submitted_by)}, {when(v.submitted_at)}</span>
                </div>
                {changes && (
                  <div className="changes" aria-label={`Changes since version ${prev!.number}`}>
                    <strong>Changes since version {prev!.number}</strong>
                    {!changes.any && <div className="muted">Nothing changed. Same caption, media and checklist.</div>}
                    {changes.captionChanged && (
                      <p className="diff">
                        {wordDiff(prev!.caption, v.caption).map((r: { type: string; text: string }, k: number) =>
                          r.type === 'same' ? <span key={k}>{r.text}</span> : r.type === 'add' ? <ins key={k}>{r.text}</ins> : <del key={k}>{r.text}</del>)}
                      </p>
                    )}
                    {changes.mediaChanged && <div className="muted">New photo or video linked.</div>}
                    {changes.checks.map((c: { label: string; now: boolean }) => (
                      <div key={c.label} className={c.now ? 'flip-pass' : 'flip-fail'}>{c.now ? 'Now passes' : 'Now fails'}: {c.label}</div>
                    ))}
                  </div>
                )}
                {isLatest && (
                  <Review key={v.id} versionId={v.id} url={playUrl.get(v.id) ?? null} fileKey={v.media_url} canComment={!!profile && item.status !== 'archived'}
                    notes={(cdata ?? []).filter((c) => c.version_id === v.id).map((c) => ({
                      id: c.id, at_seconds: c.at_seconds == null ? null : Number(c.at_seconds), body: c.body,
                      author: `${name(c.author)}, ${when(c.created_at)}`, created_at: c.created_at, resolved: !!c.resolved_at }))} />
                )}
                {!isLatest && playUrl.get(v.id) && (
                  <a className="media-link" href={playUrl.get(v.id)!} target="_blank" rel="noreferrer">
                    Open version {v.number}{(() => { const n = (cdata ?? []).filter((c) => c.version_id === v.id).length; return n ? ` (${n} ${n === 1 ? 'comment' : 'comments'})` : ''; })()}
                  </a>
                )}
                <p style={{ fontSize: 17, margin: '8px 0' }}>{v.caption || <span className="muted">No caption</span>}</p>
                <ul className="checks" aria-label="Brand checklist">
                  {CHECKS.map(([k, label]) => <li key={k} className={v[k] ? 'pass' : 'fail'}>{label}</li>)}
                </ul>
                {vr.map((r) => (
                  <div key={r.id} className={`verdict ${r.decision === 'approved' ? 'yes' : 'no'}`}>
                    <strong>{r.decision === 'approved' ? 'Approved' : 'Sent back'}</strong> by {name(r.reviewer)}, {when(r.created_at)}
                    {r.note && <div>“{r.note}”</div>}
                  </div>
                ))}
              </article>
            );
          })}
          {!!activity?.length && (
            <section className="panel" aria-label="History">
              <h3>History</h3>
              <ul className="history">
                {activity.map((a) => (
                  <li key={a.id}>
                    {when(a.at)}: {name(a.actor)}, {a.action}
                    {(a.detail as { note?: string })?.note ? `, “${(a.detail as { note?: string }).note}”` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="decide">
          {isApprover && latest && item.status === 'in_review' && (
            <form action={reviewVersion} className="panel">
              <input type="hidden" name="item_id" value={item.id} />
              <input type="hidden" name="version_id" value={latest.id} />
              <h3>Your decision on version {latest.number}</h3>
              {failed.length > 0 && (
                <p className="error" style={{ margin: '10px 0 0' }}>
                  {failed.length === 1 ? 'One brand check failed' : `${failed.length} brand checks failed`}, so this can only be sent back.
                </p>
              )}
              <label htmlFor="note">Note for the Content Manager</label>
              <textarea id="note" name="note" placeholder="What to change, or why it’s good to go" />
              <div className="actions">
                {failed.length === 0 && <SubmitButton name="decision" value="approved" pendingText="Saving…">Approve</SubmitButton>}
                <SubmitButton name="decision" value="changes_needed" className="warn" pendingText="Saving…">Send back</SubmitButton>
              </div>
            </form>
          )}
          {isApprover && item.status !== 'in_review' && (
            <div className="panel">
              <h3>{item.status === 'ready' ? 'Ready to post' : item.status === 'approved' ? 'Approved' : 'Nothing to decide yet'}</h3>
              <p className="muted" style={{ marginBottom: 0 }}>
                {item.status === 'approved' ? 'The Content Manager can now mark it ready to post.'
                  : item.status === 'ready' ? 'It’s scheduled to go out on its post date.'
                  : 'You’ll be able to approve it once the Content Manager submits a version for review.'}
              </p>
            </div>
          )}

          {item.status === 'ready' && (
            <form action={markPosted} className="panel">
              <input type="hidden" name="item_id" value={item.id} />
              <h3>Went live?</h3>
              <p className="muted">Mark it posted once it’s out. Posted items are locked.</p>
              <SubmitButton className="wide secondary" pendingText="Saving…">Mark as posted</SubmitButton>
            </form>
          )}
          {item.status === 'posted' && (
            <div className="panel"><h3>Posted</h3><p className="muted" style={{ marginBottom: 0 }}>This one is live and locked. Start a new post for changes.</p></div>
          )}

          {isCM && item.status !== 'posted' && (
            <>
              <form action={markReady} className="panel">
                <input type="hidden" name="item_id" value={item.id} />
                <h3>Ready to post?</h3>
                <p className="muted">Works only when the latest version is approved with every brand check passed.</p>
                <SubmitButton className="wide" pendingText="Checking…">Mark ready to post</SubmitButton>
              </form>
              <form action={submitVersion} className="panel">
                <input type="hidden" name="item_id" value={item.id} />
                <h3>Submit version {(latest?.number ?? 0) + 1}</h3>
                <label htmlFor="caption">Caption</label>
                <textarea id="caption" name="caption" defaultValue={latest?.caption ?? ''} />
                <label>The video or photo</label>
                <MediaField itemId={item.id} defaultValue={latest?.media_url ?? ''} />
                <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
                  <legend style={{ fontSize: 14, fontWeight: 600 }}>Brand checklist</legend>
                  {CHECKS.map(([k, label]) => (
                    <label className="check" key={k}><input type="checkbox" name={k} /> {label}</label>
                  ))}
                </fieldset>
                <div className="actions"><SubmitButton className="wide" pendingText="Submitting…">Submit for review</SubmitButton></div>
              </form>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
