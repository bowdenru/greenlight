import { Flash } from '../components/Flash';
import { redirect } from 'next/navigation';
import { me } from '../lib/supabase';
import { giveAccess, removeAccess } from '../actions';
import { SubmitButton } from '../components/SubmitButton';

export const dynamic = 'force-dynamic';

// Approvers give new staff a role, change it, or remove it. New staff first create a
// login (Supabase → Authentication → Add user), then appear here as "waiting for access".
export default async function Team({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const { sb, profile } = await me();
  if (profile?.role !== 'approver') redirect('/');
  const { data: staff } = await sb.from('profiles').select('id, name, role').order('role').order('name');
  const { data: pending } = await sb.rpc('pending_users');

  return (
    <>
      <h1>Team</h1>
      <p className="sub">Approvers (GM, AGM, Ops) approve. The Content Manager builds and submits.</p>
      {error && <Flash kind="error">{error}</Flash>}
      {ok && <Flash kind="ok">{ok}</Flash>}

      <h2>Waiting for access</h2>
      {(pending ?? []).length === 0 && <div className="card muted">No one is waiting. New staff appear here after a login is created for them.</div>}
      {(pending ?? []).map((u: { id: string; email: string }) => (
        <form key={u.id} action={giveAccess} className="card">
          <input type="hidden" name="user_id" value={u.id} />
          <strong>{u.email}</strong>
          <div className="row">
            <div><label>Name shown in Greenlight</label><input name="name" required placeholder="Janae (AGM)" /></div>
            <div><label>Role</label>
              <select name="role" defaultValue="content_manager">
                <option value="content_manager">Content Manager</option>
                <option value="approver">Approver</option>
              </select>
            </div>
          </div>
          <div className="actions"><SubmitButton>Give access</SubmitButton></div>
        </form>
      ))}

      <h2>Staff</h2>
      <table>
        <thead><tr><th>Name</th><th>Role</th><th></th></tr></thead>
        <tbody>
          {(staff ?? []).map((p) => (
            <tr key={p.id}>
              <td>{p.name}{p.id === profile.id && <span className="muted"> (you)</span>}</td>
              <td>{p.role === 'approver' ? 'Approver' : 'Content Manager'}</td>
              <td>
                {p.id !== profile.id && (
                  <form action={removeAccess}>
                    <input type="hidden" name="user_id" value={p.id} />
                    <SubmitButton className="secondary" pendingText="Removing…">Remove access</SubmitButton>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
