'use client';
import { useState } from 'react';

export function CopyButton({ text, label = 'Copy caption' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="secondary wide" onClick={() => { navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2500); }}>
      {done ? 'Copied ✓' : label}
    </button>
  );
}
