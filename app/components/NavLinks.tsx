'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLinks({ approver }: { approver: boolean }) {
  const path = usePathname();
  const links = [['/', 'Queue'], ['/board', 'Board'], ['/calendar', 'Calendar'], ['/promotions', 'Promotions'], ...(approver ? [['/team', 'Team']] : []), ['/connect', 'Claude']];
  return (
    <>
      {links.map(([href, label]) => {
        const here = href === '/' ? path === '/' || path.startsWith('/items') : path.startsWith(href);
        return <Link key={href} href={href} aria-current={here ? 'page' : undefined}>{label}</Link>;
      })}
    </>
  );
}
