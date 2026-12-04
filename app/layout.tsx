import './globals.css';
import Link from 'next/link';
import { me } from './lib/supabase';

export const metadata = { title: 'Greenlight · Jellystone Park Zion', description: 'Nothing posts until it has the green light.' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await me().catch(() => ({ user: null, profile: null }));
  const noAccess = !!user && !profile;
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand"><span className="dot" /> Greenlight</Link>
          {profile && (
            <nav>
              <Link href="/">Queue</Link>
              <Link href="/promotions">Promotions</Link>
              {profile.role === 'approver' && <Link href="/team">Team</Link>}
              <span className="who">{profile.name} · {profile.role === 'approver' ? 'Approver' : 'Content Manager'}</span>
              <form action="/auth/signout" method="post"><button className="link">Sign out</button></form>
            </nav>
          )}
        </header>
        <main>
          {noAccess ? (
            <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
              <h1>Waiting for access</h1>
              <p className="sub">You're signed in as {user!.email}, but you don't have a Greenlight role yet. Ask the GM, AGM or Ops Manager to give you access on the Team page.</p>
              <form action="/auth/signout" method="post"><button className="secondary">Sign out</button></form>
            </div>
          ) : children}
        </main>
        <footer>Jellystone Park Zion · demo data only</footer>
      </body>
    </html>
  );
}
