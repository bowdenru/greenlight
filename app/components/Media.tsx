// Shows the photo or video an Approver is signing off on, when the link points straight at one.
// Other links (a Drive folder, a Canva page) show as a plain link.
export function Media({ url }: { url: string | null }) {
  if (!url) return <p className="muted">No media link on this version.</p>;
  const clean = url.split('?')[0].toLowerCase();
  if (/\.(png|jpe?g|webp|gif|avif)$/.test(clean)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <a href={url} target="_blank" rel="noreferrer"><img className="media" src={url} alt="The photo submitted with this version" /></a>;
  }
  if (/\.(mp4|mov|webm|m4v)$/.test(clean)) {
    return <video className="media" src={url} controls playsInline preload="metadata" />;
  }
  return <a className="media-link" href={url} target="_blank" rel="noreferrer">Open the media: {url}</a>;
}
