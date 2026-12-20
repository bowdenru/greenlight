// Where a posted video is filed in the park's Drive folder ("Videos from Russell"):
//   2026 / 12 December / 2026-12-20 Christmas Sounds Different.mp4
// Pure so it can be tested; the upload itself is in gdrive.ts.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The post day in park time (America/Denver), as YYYY-MM-DD. */
export function parkDay(when = new Date()) {
  return new Date(when).toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
}

/** Year and month folders for a YYYY-MM-DD day. */
export function driveFolders(day) {
  const [y, m] = day.split('-');
  return [y, `${m} ${MONTHS[Number(m) - 1]}`];
}

/** A tidy file name: the day, the card's title (minus anything in brackets), and the original extension. */
export function driveFileName(day, title, source = '') {
  const ext = (/\.([a-z0-9]{2,4})(?:$|\?)/i.exec(source.split('/').pop() ?? '')?.[1] ?? 'mp4').toLowerCase();
  const clean = String(title ?? '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[\\/:*?"<>|#]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${day} ${clean || 'Post'}.${ext}`;
}
