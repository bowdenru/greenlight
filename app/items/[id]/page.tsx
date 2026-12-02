import Link from 'next/link';
import { notFound } from 'next/navigation';
import { me, CHECKS, STATUS_LABEL } from '../../lib/supabase';
import { submitVersion, reviewVersion, markReady } from '../../actions';

export const dynamic = 'force-dynamic';

type Version = {
  id: number; number: number; caption: string; media_url: string | null; submitted_at: string;
  submitted_by: string; [k: string]: unknown;
};

export default async function Item({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  const { sb, profile } = await me();
  const { data: item } = await sb.from('items').select('*, promotions(name, promo_code)').eq('id', id).single();
  if (!item) notFound();
  const { data: versions } = await sb.from('versions').select('*').eq('item_id', id).order('number', { ascending: false });
  const vIds = (versions ?? []).map((v) => v.id);
  const { data: reviews } = vIds.length
    ? await sb.from('reviews').select('*').in('version_id', vIds).order('id', { ascending: false })
    : { data: [] as { id: number; version_id: number; reviewer: string; decision: string; note: string; created_at: string }[] };
  const { data: people } = await sb.from('profiles').select('id, name');
  const name = (uid: string) => people?.find((p) => p.id === uid)?.name ?? 'someone';
  const latest = (versions?.[0] ?? null) as Version | null;
  const isCM = profile?.role === 'content_manager';
  const isApprover = profile?.role === 'approver';
  const promo = item.promotions as unknown as { name: string; promo_code: string } | null;

  return (
    <>
      <p className="muted"><Link href="/">← Queue</Link></p>
      <h1>{item.title}</h1>
      <p className="sub">
        <span className={`pill s-${item.status}`}>{STATUS_LABEL[item.status]}</span>{' '}
        {item.platforms && `· ${item.platforms} `}{item.post_on && `· posts ${item.post_on} `}
        {promo && `· ${promo.name} (${promo.promo_code})`}
      </p>
      {error && <div className="error"><strong>Refused.</strong> {error}</div>}
      {ok && <div className="ok">{ok}</div>}

      <div className="grid">
        <div>
          {(versions ?? []).map((v) => (
            <div className="card" key={v.id}>
              <strong>v{v.number}</strong>{v.id === latest?.id && <span className="muted"> · latest</span>}
              <span className="muted"> · {name(v.submitted_by)} · {new Date(v.submitted_at).toLocaleString('en-US', { timeZone: 'America/Denver' })}</span>
              <p>{v.caption || <span className="muted">No caption</span>}</p>
              {v.media_url && <p className="muted">Media: <a href={v.media_url} target="_blank">{v.media_url}</a></p>}
              <div className="muted">
                {CHECKS.map(([k, label]) => <div key={k}>{v[k] ? '✓' : '✗'} {label}</div>)}
              </div>
              {(reviews ?? []).filter((r) => r.version_id === v.id).map((r) => (
                <p key={r.id} className={r.decision === 'approved' ? 'ok' : 'error'} style={{ marginTop: 10 }}>
                  {r.decision === 'approved' ? 'Approved' : 'Changes needed'} by {name(r.reviewer)}{r.note && `: "${r.note}"`}
                </p>
              ))}
              {isApprover && v.id === latest?.id && (
                <form action={reviewVersion} style={{ marginTop: 10 }}>
                  <input type="hidden" name="item_id" value={item.id} />
                  <input type="hidden" name="version_id" value={v.id} />
                  <label>Note</label>
                  <textarea name="note" placeholder="What to change, or why it's approved" />
                  <div className="actions">
                    <button name="decision" value="approved">Approve v{v.number}</button>
                    <button name="decision" value="changes_needed" className="warn">Changes needed</button>
                  </div>
                </form>
              )}
            </div>
          ))}
          {!versions?.length && <div className="card muted">No versions yet.</div>}
        </div>

        <div>
          {isCM && (
            <>
              <form action={markReady} className="card">
                <input type="hidden" name="item_id" value={item.id} />
                <strong>Ready to post?</strong>
                <p className="muted">Only works when the latest version is approved with every brand check passed.</p>
                <button>Mark ready to post</button>
              </form>
              <form action={submitVersion} className="card">
                <input type="hidden" name="item_id" value={item.id} />
                <strong>Submit v{(latest?.number ?? 0) + 1}</strong>
                <label>Caption</label>
                <textarea name="caption" defaultValue={latest?.caption ?? ''} />
                <label>Media link</label>
                <input name="media_url" defaultValue={latest?.media_url ?? ''} placeholder="Drive link to the file" />
                <label>Brand checklist</label>
                {CHECKS.map(([k, label]) => (
                  <label className="check" key={k}><input type="checkbox" name={k} /> {label}</label>
                ))}
                <div className="actions"><button>Submit for review</button></div>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
