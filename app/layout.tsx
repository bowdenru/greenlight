import './globals.css';
import Link from 'next/link';
import { me } from './lib/supabase';
import { NavLinks } from './components/NavLinks';
import { GmViewSwitch } from './components/GmViewSwitch';
import { setGmView } from './actions';

export const metadata = { title: 'Greenlight · Jellystone Park Zion', description: 'Nothing posts until it has the green light.' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { sb, user, profile } = await me().catch(() => ({ sb: null, user: null, profile: null }));
  const noAccess = !!user && !profile;
  // "Needs you" count: Approvers see what's submitted; Content Managers see new requests and revisions.
  let waiting = 0;
  if (sb && profile) {
    const mine = profile.role === 'approver' ? ['in_review'] : ['requested', 'changes_needed'];
    const { count } = await sb.from('items').select('id', { count: 'exact', head: true }).in('status', mine);
    waiting = count ?? 0;
  }
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&display=swap" />
        <meta name="theme-color" content="#4a3426" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-title" content="Greenlight" />
      </head>
      <body className={profile?.preview ? 'gm-preview' : undefined}>
        <header className="top">
          <div className="top-inner">
            <Link href="/" className="brand" aria-label="Greenlight, back to the board">
              <span className="lamp" aria-hidden="true" />
              <span>
                <span className="wordmark">Greenlight</span>
                <span className="place">Jellystone Park Zion</span>
              </span>
            </Link>
            {profile && (
              <nav aria-label="Main">
                <NavLinks approver={profile.role === 'approver'} waiting={waiting} who={`${profile.name.split(' (')[0]} · ${profile.role === 'approver' ? 'Approver' : 'Content Manager'}`} />
              </nav>
            )}
          </div>
        </header>
        {profile?.preview && (
          <div className="preview-bar" role="status">
            <span><b>You're seeing Greenlight the way the GM sees it.</b> Buttons are switched off, so nothing can be approved from here.</span>
            <GmViewSwitch action={setGmView} on={false} label="Back to my view" />
          </div>
        )}
        {profile && !profile.preview && profile.realRole === 'content_manager' && (
          <div className="preview-offer"><GmViewSwitch action={setGmView} on label="See it as the GM" /></div>
        )}
        <main>
          {noAccess ? (
            <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
              <h1>Waiting for access</h1>
              <p className="sub">You're signed in as {user!.email}, but you don't have a Greenlight role yet. Ask the GM, AGM or Ops Manager to give you access on the Team page.</p>
              <form action="/auth/signout" method="post"><button className="secondary">Sign out</button></form>
            </div>
          ) : children}
        </main>
        <footer>Nothing posts until it has the green light.</footer>
      </body>
    </html>
  );
}
