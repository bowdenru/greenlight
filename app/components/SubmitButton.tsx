'use client';
import { useFormStatus } from 'react-dom';

/** A submit button that disables itself while the form is sending, so a double click can't send twice. */
export function SubmitButton({ children, pendingText = 'Saving…', className, name, value }: {
  children: React.ReactNode; pendingText?: string; className?: string; name?: string; value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={className} name={name} value={value}>
      {pending ? pendingText : children}
    </button>
  );
}
