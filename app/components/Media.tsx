'use client';
import { useEffect, useRef, useState } from 'react';

// Shows the photo or video an Approver is signing off on, when the link points straight at one.
// If the file can't be loaded (a private Drive link, a typo), it says so and offers the link.
export function Media({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  // A file can fail before the page is interactive; catch that case too.
  useEffect(() => {
    if (img.current?.complete && img.current.naturalWidth === 0) setBroken(true);
    if (vid.current?.error) setBroken(true);
  }, []);
  if (!url) return <p className="muted">No photo or video linked on this version.</p>;
  const clean = url.split('?')[0].toLowerCase();
  const isImage = /\.(png|jpe?g|webp|gif|avif)$/.test(clean);
  const isVideo = /\.(mp4|mov|webm|m4v)$/.test(clean);
  if (broken || (!isImage && !isVideo)) {
    return (
      <div className="media-fallback">
        <span>{broken ? 'This file couldn’t be shown here. It may be private or moved.' : 'Preview not available for this link.'}</span>
        <a href={url} target="_blank" rel="noreferrer">Open the file</a>
      </div>
    );
  }
  if (isImage) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={img} className="media" src={url} alt="The photo submitted with this version" onError={() => setBroken(true)} />;
  }
  return <video ref={vid} className="media" src={url} controls playsInline preload="metadata" onError={() => setBroken(true)} />;
}
