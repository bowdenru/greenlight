'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Every page in one row, most-used on the left. On a phone the row scrolls sideways.
export function NavLinks({ approver, waiting = 0, who }: { approver: boolean; waiting?: number; who: string }) {
  const path = usePathname();
  const links: [string, string][] = [
    ['/', 'Board'], ['/queue', 'My work'], ['/calendar', 'Calendar'], ['/analytics', 'Analytics'], ['/guide', 'How it works'],
    ['/promotions', 'Promotions'], ...(approver ? [['/team', 'Team'] as [string, string]] : []), ['/connect', 'Connect your AI'],
  ];
  const here = (href: string) => href === '/' ? path === '/' || path === '/board' || path.startsWith('/items') : path.startsWith(href);
  return (
    <>
      {links.map(([href, label]) => (
        <Link key={href} href={href} aria-current={here(href) ? 'page' : undefined}>
          {label}
          {href === '/queue' && waiting > 0 && <span className="badge" aria-label={`${waiting} waiting for you`}>{waiting}</span>}
        </Link>
      ))}
      <Link href="/account" className="who" aria-current={path.startsWith('/account') ? 'page' : undefined} title="Your account and password">{who}</Link>
      <form action="/auth/signout" method="post"><button className="link">Sign out</button></form>
    </>
  );
}
