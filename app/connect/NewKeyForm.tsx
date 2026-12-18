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
        <h3>Connect your AI</h3>
        <p className="muted">Makes a private address for your own AI. It acts as you, with your role’s powers only. Name it after the AI or device, like “ChatGPT on my phone”.</p>
        <label htmlFor="label">Name this connection</label>
        <input id="label" name="label" placeholder="Office computer" />
        <div className="actions"><SubmitButton pendingText="Making it…">Make my AI connection</SubmitButton></div>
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
            <li>In your AI’s settings, add a <b>custom connector</b> (some AIs call it an <b>app</b> or <b>MCP server</b>).
              <ul>
                <li><b>Claude:</b> Settings → Connectors → Add custom connector.</li>
                <li><b>ChatGPT:</b> Settings → Apps &amp; Connectors → Advanced, turn on Developer mode, then Create.</li>
              </ul></li>
            <li>Name it <b>Greenlight</b>, paste the address above, and leave sign-in off.</li>
            <li>Start a new chat, turn Greenlight on, and try: <i>“What’s waiting on me in Greenlight?”</i></li>
            <li className="muted">Not every AI can connect yet (Grok, for example). With those, just paste their ideas into <b>+ Ideas</b> on the board.</li>
          </ol>
        </div>
      )}
    </>
  );
}
