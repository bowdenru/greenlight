import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../lib/supabase';

export const dynamic = 'force-dynamic';

// Health check for uptime monitoring: 200 when the app and the database answer, 503 otherwise.
export async function GET() {
  const started = Date.now();
  let database = 'down';
  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    // A signed-out request is refused by RLS; getting that refusal back proves the database answered.
    const { error } = await sb.from('items').select('id').limit(1);
    database = !error || /permission denied/i.test(error.message) ? 'up' : `error: ${error.message}`;
  } catch (e) {
    database = `error: ${(e as Error).message}`;
  }
  const ok = database === 'up';
  return NextResponse.json(
    { ok, app: 'up', database, ms: Date.now() - started, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local' },
    { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } },
  );
}
