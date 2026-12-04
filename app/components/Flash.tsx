'use client';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/** A success or error message. Success notes fade after a few seconds; errors stay until closed.
 *  Either way the message is cleared from the address bar, so a refresh doesn't show it again. */
export function Flash({ kind, children }: { kind: 'ok' | 'error'; children: React.ReactNode }) {
  const [state, setState] = useState<'shown' | 'leaving' | 'gone'>('shown');
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    router.replace(path, { scroll: false });
    if (kind !== 'ok') return;
    const t1 = setTimeout(() => setState('leaving'), 4000);
    const t2 = setTimeout(() => setState('gone'), 4500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [kind, path, router]);
  if (state === 'gone') return null;
  return (
    <div className={`${kind} flash${state === 'leaving' ? ' leaving' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
      <button type="button" className="x" aria-label="Dismiss" onClick={() => setState('gone')}>×</button>
    </div>
  );
}
