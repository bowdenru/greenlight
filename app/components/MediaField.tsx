'use client';
import { useState } from 'react';
import { browserClient } from '../lib/browser';

const MAX_MB = 50; // Supabase free plan; raise with the bucket limit on Pro.

// Upload a video or photo into Greenlight, or paste a link. Fills the hidden media_url field.
export function MediaField({ itemId, defaultValue }: { itemId: number; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  const [state, setState] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [mode, setMode] = useState<'upload' | 'link'>(defaultValue && !defaultValue.startsWith('storage:') ? 'link' : 'upload');

  async function upload(f: File) {
    if (f.size > MAX_MB * 1024 * 1024) {
      setState('error');
      setMsg(`That file is ${(f.size / 1048576).toFixed(0)} MB. The limit is ${MAX_MB} MB right now. Export a smaller review copy, or paste a link instead.`);
      return;
    }
    setState('uploading'); setMsg(`Uploading ${f.name}…`);
    const safe = f.name.replace(/[^\w.\-]+/g, '-').slice(-80);
    const path = `items/${itemId}/${Date.now()}-${safe}`;
    const { error } = await browserClient().storage.from('media').upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (error) { setState('error'); setMsg(`Upload failed: ${error.message}`); return; }
    setValue(`storage:${path}`); setState('done'); setMsg(`Uploaded ${f.name}. Submit to send it for review.`);
  }

  return (
    <div className="media-field">
      <input type="hidden" name="media_url" value={value} />
      <div className="seg" role="tablist" aria-label="Add the file">
        <button type="button" role="tab" aria-selected={mode === 'upload'} className={mode === 'upload' ? 'on' : ''} onClick={() => setMode('upload')}>Upload a file</button>
        <button type="button" role="tab" aria-selected={mode === 'link'} className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}>Paste a link</button>
      </div>
      {mode === 'upload' ? (
        <label className={`drop ${state}`}>
          <input type="file" accept="video/*,image/*" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <span>{msg || `Choose a video or photo (up to ${MAX_MB} MB)`}</span>
        </label>
      ) : (
        <input aria-label="Link to the photo or video" value={value.startsWith('storage:') ? '' : value}
          onChange={(e) => setValue(e.target.value)} placeholder="https://…/video.mp4" />
      )}
      {state === 'uploading' && <div className="bar"><div /></div>}
    </div>
  );
}
