import './globals.css';
import Link from 'next/link';
import { me } from './lib/supabase';

export const metadata = { title: 'Greenlight · Jellystone Park Zion', description: 'Nothing posts until it has the green light.' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await me().catch(() => ({ profile: null }));
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand"><span className="dot" /> Greenlight</Link>
          {profile && (
            <nav>
              <Link href="/">Queue</Link>
              <Link href="/promotions">Promotions</Link>
              <span className="who">{profile.name} · {profile.role === 'approver' ? 'Approver' : 'Content Manager'}</span>
              <form action="/auth/signout" method="post"><button className="link">Sign out</button></form>
            </nav>
          )}
        </header>
        <main>{children}</main>
        <footer>Jellystone Park Zion · demo data only</footer>
      </body>
    </html>
  );
}
