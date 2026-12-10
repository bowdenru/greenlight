import { redirect } from 'next/navigation';
import { userClient } from '../lib/supabase';
import { changePassword } from '../actions';
import { SubmitButton } from '../components/SubmitButton';
import { Flash } from '../components/Flash';

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const { data } = await (await userClient()).auth.getUser();
  if (!data.user) redirect('/login');
  return (
    <div style={{ maxWidth: 460 }}>
      <h1>Your account</h1>
      <p className="sub">Signed in as {data.user.email}</p>
      {error && <Flash kind="error">{error}</Flash>}
      {ok && <Flash kind="ok">{ok}</Flash>}
      <form action={changePassword} className="card">
        <h2 style={{ marginTop: 0 }}>Change password</h2>
        <label>New password</label>
        <input name="password" type="password" required minLength={10} autoComplete="new-password" />
        <label>New password again</label>
        <input name="again" type="password" required minLength={10} autoComplete="new-password" />
        <p className="sub">At least 10 characters. A short phrase is easiest, like "red rock hot tub 7".</p>
        <div className="actions"><SubmitButton pendingText="Saving…">Save new password</SubmitButton></div>
      </form>
    </div>
  );
}
