import { createBrowserClient } from '@supabase/ssr';
import { resolveSupabaseEnv } from '@/lib/supabase/env';

export function createClient() {
  // Keep literal process.env.* reads so Next.js inlines NEXT_PUBLIC_* into browser bundles.
  const { url, key: anonKey } = resolveSupabaseEnv(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    'NEXT_PUBLIC_SUPABASE_ANON_KEY'
  );
  return createBrowserClient(url, anonKey);
}
