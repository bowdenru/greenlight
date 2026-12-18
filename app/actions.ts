'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { userClient, CHECKS } from './lib/supabase';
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
  revalidatePath('/');
  back(`/items/${id}`, decision === 'approved' ? 'Approved.' : 'Sent back for changes.', 'ok');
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
export type Lane = 'request' | 'editing' | 'submitted' | 'revision' | 'approved' | 'posted' | 'archived';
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
      return e ? fail(e.message) : done('Marked as posted.');
    }
    case 'archived': {
      const e = await setStatus('archived');
      return e ? fail(e.message) : done('Archived.');
    }
    case 'submitted':
      return fail('To submit, open the item and upload a new version.');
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
