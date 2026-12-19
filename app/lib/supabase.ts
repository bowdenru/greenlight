import { createServerClient } from '@supabase/ssr';
import { createClient as createPlainClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { viewAs } from './viewas.mjs';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** A Supabase client acting as the signed-in user (cookies). Never the service key. */
export async function userClient() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // called from a server component; middleware refreshes the session
        }
      },
    },
  });
}

/** A Supabase client acting as whoever owns this access token (used by the MCP server). */
export function tokenClient(accessToken: string) {
  return createPlainClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Role = 'approver' | 'content_manager';

export async function me() {
  const sb = await userClient();
  const { data } = await sb.auth.getUser();
  type P = { id: string; name: string; role: Role; realRole: Role; preview: boolean };
  if (!data.user) return { sb, user: null, profile: null as null | P };
  const { data: row } = await sb.from('profiles').select('id, name, role').eq('id', data.user.id).single();
  // Pages show the GM's view when the Content Manager switched it on; actions use realRole and the database checks the real role.
  const profile = viewAs(row, (await cookies()).get('gl_view')?.value) as null | P;
  return { sb, user: data.user, profile };
}

export const CHECKS = [
  ['check_real_photos', 'Real footage only (no AI-made or AI-altered park shots)'],
  ['check_no_closed', 'No closed or off-season attractions in frame'],
  ['check_safe_area', 'Captions and on-screen text are correct (spelling, dates, prices) and readable'],
  ['check_brand', 'Brand look: logo, fonts and colors'],
  ['check_legal', 'Required offer or legal line is there (if it is a promo)'],
] as const;

export const STATUS_LABEL: Record<string, string> = {
  requested: 'Request',
  draft: 'Editing',
  in_review: 'Submitted',
  changes_needed: 'Revision',
  approved: 'Approved',
  ready: 'Ready to post',
  posted: 'Posted',
  archived: 'Archived',
};

export const KIND_LABEL: Record<string, string> = {
  short_form: 'Short form video',
  long_form: 'Long form video',
  photo: 'Photo / graphic',
  sign: 'Sign / print',
  other: 'Other',
};
