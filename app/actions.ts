'use server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { userClient, me, CHECKS } from './lib/supabase';
import { friendly } from './lib/friendly.mjs';

const back = (path: string, msg: string, kind: 'error' | 'ok' = 'error') =>
  redirect(`${path}?${kind}=${encodeURIComponent(kind === 'error' ? friendly(msg) : msg)}`);

export async function signIn(form: FormData) {
  const sb = await userClient();
  const { error } = await sb.auth.signInWithPassword({
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
  });
  if (error) back('/login', error.message);
  redirect('/');
}

export async function createItem(form: FormData) {
  const sb = await userClient();
  const promo = String(form.get('promotion_id') ?? '');
  const { data, error } = await sb.from('items').insert({
    title: String(form.get('title') ?? '').trim() || null,
    platforms: String(form.get('platforms') ?? ''),
    post_on: String(form.get('post_on') ?? '') || null,
    promotion_id: promo ? Number(promo) : null,
  }).select('id').single();
  if (error) back('/queue', error.message);
  redirect(`/items/${data!.id}`);
}

export async function submitVersion(form: FormData) {
  const id = Number(form.get('item_id'));
  const sb = await userClient();
  const row: Record<string, unknown> = {
    item_id: id,
    caption: String(form.get('caption') ?? ''),
    media_url: String(form.get('media_url') ?? '') || null,
  };
  for (const [k] of CHECKS) row[k] = form.get(k) === 'on';
  const { error } = await sb.from('versions').insert(row);
  if (error) back(`/items/${id}`, error.message);
  revalidatePath('/');
  back(`/items/${id}`, 'New version submitted for review.', 'ok');
}

export async function reviewVersion(form: FormData) {
  const id = Number(form.get('item_id'));
  const sb = await userClient();
  const decision = String(form.get('decision'));
  const { error } = await sb.from('reviews').insert({
    version_id: Number(form.get('version_id')),
    decision,
    note: String(form.get('note') ?? ''),
  });
  if (error) back(`/items/${id}`, error.message);
  // Optional: the Approver suggests a day (and time) for the Content Manager to schedule it.
  const day = String(form.get('suggest_day') ?? ''), time = String(form.get('suggest_time') ?? '');
  if (decision === 'approved' && day) {
    const { error: e2 } = await sb.rpc('suggest_post', { p_item: id, p_day: day, p_time: time || null });
    if (e2) back(`/items/${id}`, `Approved, but the suggested day wasn’t saved: ${friendly(e2.message)}`);
  }
  revalidatePath('/');
  back(`/items/${id}`, decision === 'approved' ? (day ? 'Approved. Your suggested day was sent to the Content Manager.' : 'Approved.') : 'Sent back for changes.', 'ok');
}

export async function suggestPost(form: FormData) {
  const id = Number(form.get('item_id'));
  const day = String(form.get('suggest_day') ?? ''), time = String(form.get('suggest_time') ?? '');
  if (!day) back(`/items/${id}`, 'Pick a day to suggest.');
  const sb = await userClient();
  const { error } = await sb.rpc('suggest_post', { p_item: id, p_day: day, p_time: time || null });
  if (error) back(`/items/${id}`, friendly(error.message));
  revalidatePath('/');
  back(`/items/${id}`, 'Suggestion sent to the Content Manager.', 'ok');
}

export async function markReady(form: FormData) {
  const id = Number(form.get('item_id'));
  const sb = await userClient();
  const { data, error } = await sb.from('items').update({ status: 'ready' }).eq('id', id).select('id');
  if (error) back(`/items/${id}`, error.message);
  if (!data?.length) back(`/items/${id}`, 'Nothing changed: this item was not found or you cannot change it.');
  revalidatePath('/');
  back(`/items/${id}`, 'Marked ready to post.', 'ok');
}

export async function createPromotion(form: FormData) {
  const sb = await userClient();
  const start = String(form.get('starts_on'));
  let end = String(form.get('ends_on') ?? '');
  if (!end && start) {
    const d = new Date(start + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 13); // two-week run by default
    end = d.toISOString().slice(0, 10);
  }
  const { error } = await sb.from('promotions').insert({
    name: String(form.get('name') ?? '').trim(),
    promo_code: String(form.get('promo_code') ?? '').trim().toUpperCase(),
    starts_on: start,
    ends_on: end,
    ad_spend: Number(form.get('ad_spend') || 0),
  });
  if (error) back('/promotions', error.message);
  back('/promotions', 'Promotion added.', 'ok');
}

export async function enterResults(form: FormData) {
  const sb = await userClient();
  const { error } = await sb.from('promotions').update({
    ad_spend: Number(form.get('ad_spend') || 0),
    revenue: form.get('revenue') === '' ? null : Number(form.get('revenue')),
  }).eq('id', Number(form.get('id')));
  if (error) back('/promotions', error.message);
  back('/promotions', 'Results saved.', 'ok');
}

export async function giveAccess(form: FormData) {
  const sb = await userClient();
  const { error } = await sb.rpc('set_role', {
    p_user: String(form.get('user_id')),
    p_name: String(form.get('name') ?? ''),
    p_role: String(form.get('role')),
  });
  if (error) back('/team', error.message);
  revalidatePath('/team');
  back('/team', 'Access saved.', 'ok');
}

export async function removeAccess(form: FormData) {
  const sb = await userClient();
  const { error } = await sb.rpc('remove_access', { p_user: String(form.get('user_id')) });
  if (error) back('/team', error.message);
  revalidatePath('/team');
  back('/team', 'Access removed.', 'ok');
}

export async function changePassword(form: FormData) {
  const { checkNewPassword } = await import('./lib/password.mjs');
  const pw = String(form.get('password') ?? '');
  const problem = checkNewPassword(pw, String(form.get('again') ?? ''));
  if (problem) redirect(`/account?error=${encodeURIComponent(problem)}`);
  const sb = await userClient();
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) back('/account', error.message);
  back('/account', 'Password changed. Use the new one next time you sign in.', 'ok');
}

// ── Board: each drag maps to the same database actions as the buttons, so the rule still applies ──
export type Lane = 'request' | 'editing' | 'submitted' | 'revision' | 'approved' | 'scheduled' | 'posted' | 'archived';
export async function moveCard(itemId: number, to: Lane, note?: string): Promise<{ ok: true; msg: string } | { ok: false; error: string }> {
  const sb = await userClient();
  const fail = (m: string) => ({ ok: false as const, error: friendly(m) });
  const { data: item } = await sb.from('items').select('id, title, status').eq('id', itemId).single();
  if (!item) return fail('That item was not found.');
  const { data: latest } = await sb.from('versions').select('id, number').eq('item_id', itemId).order('number', { ascending: false }).limit(1).maybeSingle();
  const done = (msg: string) => { revalidatePath('/board'); revalidatePath('/'); revalidatePath('/queue'); return { ok: true as const, msg }; };
  const setStatus = async (st: string) => (await sb.from('items').update({ status: st }).eq('id', itemId)).error;

  switch (to) {
    case 'editing': {
      if (!['requested', 'changes_needed'].includes(item.status)) return fail('Only requests and revisions can be moved into Editing.');
      const e = await setStatus('draft');
      return e ? fail(e.message) : done('Moved to Editing.');
    }
    case 'revision': {
      if (!latest) return fail('Nothing has been submitted yet.');
      const { error } = await sb.from('reviews').insert({ version_id: latest.id, decision: 'changes_needed', note: note ?? '' });
      return error ? fail(error.message) : done('Sent to Revision with your note.');
    }
    case 'approved': {
      if (item.status !== 'in_review' || !latest) return fail('Only a submitted item can be approved.');
      const { error } = await sb.from('reviews').insert({ version_id: latest.id, decision: 'approved', note: note ?? '' });
      return error ? fail(error.message) : done(`Approved v${latest.number}.`);
    }
    case 'posted': {
      if (item.status === 'approved') { const e = await setStatus('ready'); if (e) return fail(e.message); }
      const e = await setStatus('posted');
      if (!e) after(() => fileInDrive(sb, itemId).catch(() => {}));
      return e ? fail(e.message) : done('Marked as posted.');
    }
    case 'archived': {
      const e = await setStatus('archived');
      return e ? fail(e.message) : done('Archived.');
    }
    case 'submitted':
      return fail('To submit, open the item and upload a new version.');
    case 'scheduled':
      return fail('Open the card and press Schedule to pick a day and time.');
    default:
      return fail('Requests are created with the New request button.');
  }
}

export async function createRequest(form: FormData) {
  const sb = await userClient();
  const g = (k: string) => String(form.get(k) ?? '').trim();
  const { error } = await sb.from('items').insert({
    title: g('title') || null,
    kind: g('kind') || 'other',
    due_on: g('due_on') || null,
    post_on: g('post_on') || null,
    platforms: g('platforms'),
    details: g('details'),
  });
  if (error) back('/', error.message);
  revalidatePath('/');
  back('/', 'Request added.', 'ok');
}

export async function markPosted(form: FormData) {
  const id = Number(form.get('item_id'));
  const sb = await userClient();
  const { error } = await sb.from('items').update({ status: 'posted' }).eq('id', id);
  if (error) back(`/items/${id}`, error.message);
  after(() => fileInDrive(sb, id).catch(() => {}));
  revalidatePath('/'); revalidatePath('/board');
  back(`/items/${id}`, 'Marked as posted.', 'ok');
}

// ── Phase 2: comments pinned to a moment in a version ──
export async function addComment(versionId: number, at: number | null, body: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sb = await userClient();
  const { error } = await sb.from('comments').insert({ version_id: versionId, at_seconds: at, body });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath('/items/[id]', 'page');
  return { ok: true };
}

export async function resolveComment(id: number, resolved: boolean) {
  const sb = await userClient();
  await sb.rpc('resolve_comment', { p_id: id, p_resolved: resolved });
  revalidatePath('/items/[id]', 'page');
}

export async function updateItem(form: FormData) {
  const id = Number(form.get('item_id'));
  const g = (k: string) => String(form.get(k) ?? '').trim();
  const sb = await userClient();
  const { error } = await sb.from('items').update({
    title: g('title'), kind: g('kind') || 'other', due_on: g('due_on') || null, post_on: g('post_on') || null,
    platforms: g('platforms'), details: g('details'),
  }).eq('id', id);
  if (error) back(`/items/${id}`, error.message);
  revalidatePath('/');
  back(`/items/${id}`, 'Request updated.', 'ok');
}

// ── Ideas: paste from any AI, then turn one into a Request ──
export async function addIdeas(form: FormData) {
  const { splitIdeas } = await import('./lib/ideas.mjs');
  const sb = await userClient();
  const source = String(form.get('source') ?? '').trim().slice(0, 60);
  const ideas = splitIdeas(String(form.get('text') ?? '')).slice(0, 50);
  if (!ideas.length) back('/?ideas=1', 'Paste at least one idea.');
  const { error } = await sb.from('ideas').insert(ideas.map((body: string) => ({ body: body.slice(0, 4000), source })));
  if (error) back('/?ideas=1', error.message);
  revalidatePath('/');
  back('/', `Added ${ideas.length} ${ideas.length === 1 ? 'idea' : 'ideas'}.`, 'ok');
}

export async function promoteIdea(form: FormData) {
  const { ideaTitle } = await import('./lib/ideas.mjs');
  const sb = await userClient();
  const id = Number(form.get('idea_id'));
  const title = String(form.get('title') ?? '').trim() || ideaTitle(String(form.get('body') ?? ''));
  const { error } = await sb.rpc('promote_idea', { p_idea: id, p_title: title });
  if (error) back('/', error.message.replace(/^Greenlight: /, ''));
  revalidatePath('/');
  back('/', `"${title}" is now a request.`, 'ok');
}

export async function dismissIdea(form: FormData) {
  const sb = await userClient();
  const { error } = await sb.rpc('dismiss_idea', { p_idea: Number(form.get('idea_id')) });
  if (error) back('/', error.message.replace(/^Greenlight: /, ''));
  revalidatePath('/');
  back('/', 'Idea dismissed.', 'ok');
}

// One-button steps from the item page: start editing, post, archive. Same rules as dragging on the board.
export async function stepAction(form: FormData) {
  const id = Number(form.get('item_id'));
  const to = String(form.get('to')) as Lane;
  const r = await moveCard(id, to);
  if (r.ok) back(`/items/${id}`, r.msg, 'ok');
  else back(`/items/${id}`, (r as { error: string }).error);
}

// ── Publishing: Metricool, or post it yourself ──
export async function scheduleInMetricool(form: FormData) {
  const { schedulePost } = await import('./lib/metricool');
  const id = Number(form.get('item_id'));
  const date = String(form.get('date') ?? ''), time = String(form.get('time') ?? '');
  const networks = form.getAll('network').map(String);
  if (!date || !time) back(`/items/${id}`, 'Pick a date and time.');
  if (!networks.length) back(`/items/${id}`, 'Pick at least one place to post.');
  const { sb, profile } = await me();
  if (profile?.realRole !== 'content_manager' || profile.preview) back(`/items/${id}`, 'Only the Content Manager schedules posts. Suggest a day instead.');
  const { data: item } = await sb.from('items').select('id, title, status').eq('id', id).single();
  if (!item || !['approved', 'ready'].includes(item.status)) back(`/items/${id}`, 'Only an approved post can be scheduled.');
  const { data: v } = await sb.from('versions').select('caption, media_url').eq('item_id', id).order('number', { ascending: false }).limit(1).single();
  if (!v?.media_url) back(`/items/${id}`, 'This post has no video to send.');
  let videoUrl = v!.media_url as string;
  if (videoUrl.startsWith('storage:')) {
    const { data } = await sb.storage.from('media').createSignedUrl(videoUrl.slice(8), 60 * 60 * 24 * 7);
    if (!data?.signedUrl) back(`/items/${id}`, 'Couldn’t prepare the video for Metricool.');
    videoUrl = data!.signedUrl;
  }
  const at = parkTime(date, time);
  if (at.getTime() < Date.now() + 5 * 60 * 1000) back(`/items/${id}`, 'Pick a time at least 5 minutes from now.');
  let mcId = '';
  try {
    mcId = await schedulePost({ title: item!.title, caption: v!.caption, videoUrl, dateTime: `${date}T${time}:00`, networks });
  } catch (e) { back(`/items/${id}`, (e as Error).message); }
  const { error } = await sb.rpc('schedule_item', { p_item: id, p_at: at.toISOString(), p_networks: networks.join(','), p_metricool_id: mcId });
  if (error) {
    // Greenlight said no, so take it back out of Metricool: nothing goes out that Greenlight doesn't know about.
    const { unschedulePost } = await import('./lib/metricool');
    await unschedulePost(mcId).catch(() => {});
    back(`/items/${id}`, friendly(error.message));
  }
  after(() => fileInDrive(sb, id, date).catch(() => {}));
  revalidatePath('/');
  back(`/items/${id}`, 'Scheduled in Metricool.', 'ok');
}

export async function unscheduleFromMetricool(form: FormData) {
  const { unschedulePost } = await import('./lib/metricool');
  const id = Number(form.get('item_id'));
  const sb = await userClient();
  const { data: item } = await sb.from('items').select('metricool_id').eq('id', id).single();
  if (item?.metricool_id) {
    try { await unschedulePost(item.metricool_id); } catch (e) { back(`/items/${id}`, (e as Error).message); }
  }
  const { error } = await sb.rpc('unschedule_item', { p_item: id });
  if (error) back(`/items/${id}`, friendly(error.message));
  // Not going out after all, so its copy comes back out of Drive (to Drive's trash).
  const { data: filed } = await sb.from('drive_files').select('file_id').eq('item_id', id).maybeSingle();
  if (filed) {
    const { trashInDrive } = await import('./lib/gdrive');
    await trashInDrive(filed.file_id).catch(() => {});
    await sb.from('drive_files').delete().eq('item_id', id);
  }
  revalidatePath('/');
  back(`/items/${id}`, 'Unscheduled. It’s back in Approved.', 'ok');
}

// "2026-12-20" + "17:00" in park time (America/Denver, daylight saving included) → the exact moment.
function parkTime(date: string, time: string) {
  const guess = new Date(`${date}T${time}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess).map((x) => [x.type, x.value]));
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess.getTime() + (guess.getTime() - shown));
}

/** Content Manager only: look at Greenlight the way the GM sees it (pages only; nothing can be approved). */
export async function setGmView(form: FormData) {
  const { profile } = await me();
  const on = form.get('on') === '1' && profile?.realRole === 'content_manager';
  const store = await cookies();
  if (on) store.set('gl_view', 'gm', { path: '/', httpOnly: true, sameSite: 'lax', secure: true, maxAge: 60 * 60 * 8 });
  else store.delete('gl_view');
  const back = String(form.get('back') || '/');
  redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/');
}

// ── Drive: every posted (or scheduled) video is copied into the park's "Videos from Russell" folder ──
// Runs after the page answers, so marking Posted or scheduling never waits on the upload.
// If it fails (Drive not set up yet, file too big), the item page offers "Save to Drive".
type Client = Awaited<ReturnType<typeof userClient>>;
async function fileInDrive(sb: Client, itemId: number, day?: string): Promise<{ link: string } | { error: string }> {
  const { driveReady, uploadToDrive } = await import('./lib/gdrive');
  const { driveFolders, driveFileName, parkDay } = await import('./lib/drivepath.mjs');
  if (!driveReady()) return { error: 'Drive isn’t connected yet.' };
  const { data: had } = await sb.from('drive_files').select('link').eq('item_id', itemId).maybeSingle();
  if (had) return { link: had.link };
  const { data: item } = await sb.from('items').select('title, scheduled_for').eq('id', itemId).single();
  const { data: v } = await sb.from('versions').select('media_url').eq('item_id', itemId).order('number', { ascending: false }).limit(1).maybeSingle();
  const src = v?.media_url as string | undefined;
  if (!item || !src) return { error: 'This post has no video to save.' };
  let blob: Blob | null = null;
  if (src.startsWith('storage:')) {
    blob = (await sb.storage.from('media').download(src.slice(8))).data;
  } else {
    const r = await fetch(src).catch(() => null);
    if (r?.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) blob = await r.blob();
  }
  if (!blob) return { error: 'Couldn’t get the video file. If it’s a link, it has to be a direct file link.' };
  const when = day ?? parkDay(item.scheduled_for ? new Date(item.scheduled_for) : new Date());
  const folders = driveFolders(when);
  const name = driveFileName(when, item.title, src);
  const f = await uploadToDrive(folders, name, blob);
  const { error } = await sb.from('drive_files').insert({ item_id: itemId, file_id: f.id, link: f.link, path: [...folders, name].join(' / ') });
  if (error) return { error: error.message };
  return { link: f.link };
}

export async function saveToDrive(form: FormData) {
  const id = Number(form.get('item_id'));
  const sb = await userClient();
  let r: { link: string } | { error: string };
  try { r = await fileInDrive(sb, id); } catch (e) { r = { error: (e as Error).message }; }
  revalidatePath(`/items/${id}`);
  if ('error' in r) back(`/items/${id}`, r.error);
  back(`/items/${id}`, 'Saved to Drive.', 'ok');
}
