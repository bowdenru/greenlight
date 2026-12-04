'use client';
import { useActionState, useState } from 'react';
import { createKey, type NewKey } from './actions';
import { SubmitButton } from '../components/SubmitButton';

export function NewKeyForm({ origin }: { origin: string }) {
  const [state, action] = useActionState<NewKey, FormData>(createKey, {});
  const [copied, setCopied] = useState(false);
  const url = state.key ? `${origin}/api/mcp/${state.key}` : '';
  return (
    <>
      <form action={action} className="panel">
        <h3>Connect your Claude</h3>
        <p className="muted">Makes a private address for your own Claude. It acts as you, with your role’s powers only.</p>
        <label htmlFor="label">Name this connection</label>
        <input id="label" name="label" placeholder="Office computer" />
        <div className="actions"><SubmitButton pendingText="Making it…">Make my Claude connection</SubmitButton></div>
        {state.error && <p className="error" style={{ marginTop: 12 }}>{state.error}</p>}
      </form>
      {state.key && (
        <div className="panel keybox" role="status">
          <h3>Your connection address</h3>
          <p className="muted">Copy it now. For your safety it won’t be shown again; if you lose it, make a new one and revoke this one.</p>
          <div className="keyline">
            <code>{url}</code>
            <button type="button" className="secondary" onClick={() => { navigator.clipboard.writeText(url); setCopied(true); }}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <ol className="steps">
            <li>In Claude, open <b>Settings</b>, then <b>Connectors</b>, then <b>Add custom connector</b>.</li>
            <li>Name it <b>Greenlight</b>, paste the address above, and leave sign-in off.</li>
            <li>Start a new chat, turn Greenlight on, and try: <i>“What’s waiting for my approval in Greenlight?”</i></li>
          </ol>
        </div>
      )}
    </>
  );
}
