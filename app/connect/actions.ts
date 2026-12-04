'use server';
import { revalidatePath } from 'next/cache';
import { userClient } from '../lib/supabase';
import { friendly } from '../lib/friendly.mjs';

export type NewKey = { key?: string; error?: string };

// Returns the new key to the page once; it is never stored in plain text or put in a URL.
export async function createKey(_prev: NewKey, form: FormData): Promise<NewKey> {
  const sb = await userClient();
  const { data, error } = await sb.rpc('create_mcp_key', { p_label: String(form.get('label') ?? '') });
  if (error) return { error: friendly(error.message) };
  revalidatePath('/connect');
  return { key: String(data) };
}

export async function revokeKey(form: FormData) {
  const sb = await userClient();
  await sb.rpc('revoke_mcp_key', { p_id: Number(form.get('id')) });
  revalidatePath('/connect');
}
