'use client';
import { createBrowserClient } from '@supabase/ssr';

// Browser client acting as the signed-in user (session cookie). Used only for uploads.
export const browserClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
