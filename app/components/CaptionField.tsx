'use client';
import { useState } from 'react';
import { brandIssues, legalLine } from '../lib/brand.mjs';

// Caption box with the brand check underneath, updating as you type.
export function CaptionField({ defaultValue }: { defaultValue: string }) {
  const [text, setText] = useState(defaultValue);
  const issues = brandIssues(text) as { level: string; text: string }[];
  return (
    <>
      <textarea id="caption" name="caption" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      <BrandNotes issues={issues} />
      <details className="fold legal-fold"><summary>Legal line</summary>
        <p className="muted" style={{ margin: '6px 0' }}>Needed on anything showing Yogi Bear™ and friends, the logo or the park name, unless the GM has said otherwise for social posts:</p>
        <code className="legal">{legalLine()}</code>
      </details>
    </>
  );
}

export function BrandNotes({ issues }: { issues: { level: string; text: string }[] }) {
  if (!issues.length) return <p className="brand-ok">✓ Brand words look right</p>;
  return (
    <ul className="brand-notes" aria-label="Brand check">
      {issues.map((i) => <li key={i.text} className={i.level}>{i.level === 'fix' ? '✗ ' : '! '}{i.text}</li>)}
    </ul>
  );
}
