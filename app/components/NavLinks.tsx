'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Two everyday links up front; everything else lives under "More" so the bar fits one line on a phone.
export function NavLinks({ approver, waiting = 0, who }: { approver: boolean; waiting?: number; who: string }) {
  const path = usePathname();
  const onBoard = path === '/' || path === '/board' || path.startsWith('/items');
  const more = [['/calendar', 'Calendar'], ['/promotions', 'Promotions'], ...(approver ? [['/team', 'Team']] : []), ['/connect', 'Connect Claude'], ['/account', 'Change password']];
  const inMore = more.some(([h]) => path.startsWith(h));
  return (
    <>
      <Link href="/" aria-current={onBoard ? 'page' : undefined}>Board</Link>
      <Link href="/queue" aria-current={path.startsWith('/queue') ? 'page' : undefined}>
        My work
        {waiting > 0 && <span className="badge" aria-label={`${waiting} waiting for you`}>{waiting}</span>}
      </Link>
      <details className="more">
        <summary aria-current={inMore ? 'page' : undefined}>More</summary>
        <div className="more-menu">
          <span className="more-who">{who}</span>
          {more.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}
          <form action="/auth/signout" method="post"><button className="link">Sign out</button></form>
        </div>
      </details>
    </>
  );
}
