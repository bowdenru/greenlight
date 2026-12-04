import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
      <h1>Not found</h1>
      <p className="sub">That post, promotion or page doesn’t exist, or it was removed.</p>
      <Link href="/"><button className="secondary">Back to the queue</button></Link>
    </div>
  );
}
