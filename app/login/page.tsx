import { redirect } from 'next/navigation';
import { signIn } from '../actions';
import { userClient } from '../lib/supabase';
import { SubmitButton } from '../components/SubmitButton';

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { data } = await (await userClient()).auth.getUser();
  if (data.user) redirect('/');
  return (
    <div style={{ maxWidth: 420, margin: '40px auto' }}>
      <h1>Sign in</h1>
      <p className="sub">Nothing posts until it has the green light.</p>
      {error && <div className="error">{error}</div>}
      <form action={signIn} className="card">
        <label>Email</label>
        <input name="email" type="email" required autoComplete="username" />
        <label>Password</label>
        <input name="password" type="password" required autoComplete="current-password" />
        <div className="actions"><SubmitButton pendingText="Signing in…">Sign in</SubmitButton></div>
      </form>
    </div>
  );
}
