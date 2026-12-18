import { headers } from 'next/headers';
import { me } from '../lib/supabase';
import { NewKeyForm } from './NewKeyForm';
import { revokeKey } from './actions';
import { SubmitButton } from '../components/SubmitButton';

export const dynamic = 'force-dynamic';

const when = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never';

export default async function Connect() {
  const { sb, profile } = await me();
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
  const { data: keys } = await sb.from('mcp_keys').select('id, user_id, label, key_hint, created_at, last_used_at, revoked_at').order('created_at', { ascending: false });
  const { data: people } = await sb.from('profiles').select('id, name');
  const name = (id: string) => people?.find((p) => p.id === id)?.name ?? 'Someone';
  const isApprover = profile?.role === 'approver';
  const can = isApprover
    ? 'see the board, read any post in full, create requests, leave notes, and approve or send back posts'
    : 'see the board, read any post in full, create and edit requests, leave notes, and send new versions for review';

  return (
    <>
      <h1>Connect your AI</h1>
      <p className="sub">Use Greenlight by chatting with your own AI assistant, like Claude or ChatGPT. As {isApprover ? 'an Approver' : 'the Content Manager'}, your AI can {can}. Every Greenlight rule still applies, and it can never do more than you can.</p>
      <div className="layout">
        <section>
          <h2 style={{ marginTop: 0 }}>{isApprover ? 'AI connections' : 'Your AI connections'}</h2>
          <div className="scroll"><table>
            <thead><tr>{isApprover && <th>Person</th>}<th>Name</th><th>Ends in</th><th>Made</th><th>Last used</th><th></th></tr></thead>
            <tbody>
              {(keys ?? []).map((k) => (
                <tr key={k.id} className={k.revoked_at ? 'older' : ''}>
                  {isApprover && <td>{name(k.user_id)}</td>}
                  <td>{k.label}</td>
                  <td><code>…{k.key_hint}</code></td>
                  <td className="muted nowrap">{when(k.created_at)}</td>
                  <td className="muted nowrap">{when(k.last_used_at)}</td>
                  <td>
                    {k.revoked_at ? <span className="muted">Revoked</span> : (
                      <form action={revokeKey}><input type="hidden" name="id" value={k.id} />
                        <SubmitButton className="secondary" pendingText="Revoking…">Revoke</SubmitButton></form>
                    )}
                  </td>
                </tr>
              ))}
              {!keys?.length && <tr><td colSpan={6} className="muted">No connections yet.</td></tr>}
            </tbody>
          </table></div>
        </section>
        <aside><NewKeyForm origin={origin} /></aside>
      </div>
    </>
  );
}
