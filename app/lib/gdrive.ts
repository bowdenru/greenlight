import { createSign } from 'node:crypto';

// Google Drive, through Greenlight's own Google service account.
// Setup (Russell): GOOGLE_SERVICE_ACCOUNT_JSON in Vercel = the whole key file, and the
// "Videos from Russell" folder shared with the account's email as Content manager.
// DRIVE_FOLDER_ID can point it at a different folder.
const FOLDER = process.env.DRIVE_FOLDER_ID ?? '1NLTlRSxlrRmTtOJdfKUaOceSis-u5JAS';
const API = 'https://www.googleapis.com/drive/v3';
const ALL = 'supportsAllDrives=true&includeItemsFromAllDrives=true';

function key(): { client_email: string; private_key: string } | null {
  try {
    const k = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '');
    return k?.client_email && k?.private_key ? k : null;
  } catch { return null; }
}
export const driveReady = () => !!key();

let cached: { token: string; until: number } | null = null;
async function token() {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const k = key();
  if (!k) throw new Error('Drive isn’t connected yet.');
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/drive', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = createSign('RSA-SHA256').update(body).sign(k.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${sig}` }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Google didn’t accept Greenlight’s Drive key.');
  cached = { token: j.access_token, until: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function call(path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith('http') ? path : `${API}${path}`, { ...init, headers: { Authorization: `Bearer ${await token()}`, ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(r.status === 404 ? 'Greenlight can’t see the Drive folder. Share it with the service account.' : `Drive said no (${r.status}).`);
  return r.status === 204 ? null : r.json();
}

async function folder(parent: string, name: string): Promise<string> {
  const q = encodeURIComponent(`'${parent}' in parents and name = '${name.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  const found = await call(`/files?q=${q}&fields=files(id)&${ALL}`);
  if (found.files?.[0]?.id) return found.files[0].id;
  const made = await call(`/files?fields=id&supportsAllDrives=true`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }),
  });
  return made.id;
}

/** Uploads into FOLDER/<folders…>/<name>, making the folders when needed. Returns the new file's id and link. */
export async function uploadToDrive(folders: string[], name: string, data: Blob): Promise<{ id: string; link: string }> {
  let parent = FOLDER;
  for (const f of folders) parent = await folder(parent, f);
  // Resumable upload: one request to start, one with the bytes. Works for big videos.
  const start = await fetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,webViewLink`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', 'X-Upload-Content-Type': data.type || 'video/mp4' },
    body: JSON.stringify({ name, parents: [parent] }),
  });
  const at = start.headers.get('location');
  if (!start.ok || !at) throw new Error(start.status === 404 ? 'Greenlight can’t see the Drive folder. Share it with the service account.' : `Drive said no (${start.status}).`);
  const put = await fetch(at, { method: 'PUT', headers: { 'Content-Type': data.type || 'video/mp4' }, body: data });
  if (!put.ok) throw new Error(`The upload to Drive failed (${put.status}).`);
  const f = await put.json();
  return { id: f.id, link: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view` };
}

/** Moves a file Greenlight filed to Drive's trash (kept 30 days there). */
export async function trashInDrive(id: string) {
  await call(`/files/${encodeURIComponent(id)}?supportsAllDrives=true`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }),
  });
}
