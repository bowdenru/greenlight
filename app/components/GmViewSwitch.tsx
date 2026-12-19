'use client';
import { usePathname } from 'next/navigation';

// Turns the Content Manager's "See it as the GM" view on or off and comes back to the same page.
export function GmViewSwitch({ action, on, label }: { action: (f: FormData) => Promise<void>; on: boolean; label: string }) {
  const path = usePathname();
  return (
    <form action={action} className="keep">
      <input type="hidden" name="on" value={on ? '1' : '0'} />
      <input type="hidden" name="back" value={path} />
      <button type="submit" className="secondary small">{label}</button>
    </form>
  );
}
