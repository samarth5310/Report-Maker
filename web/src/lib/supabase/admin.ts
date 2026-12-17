import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { resolveSupabaseEnv } from '@/lib/supabase/env';

export function createAdminClient() {
  const { url, key: serviceKey } = resolveSupabaseEnv(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    'SUPABASE_SERVICE_ROLE_KEY'
  );
  return createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getCurrentUserProfile() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null, profile: null };

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('user_id, email, role, disabled, disabled_reason')
    .eq('user_id', user.id)
    .maybeSingle();

  return { user, profile };
}

export async function requireAdminUser() {
  const { user, profile } = await getCurrentUserProfile();
  if (!user || !profile || profile.role !== 'admin' || profile.disabled) {
    return null;
  }
  return { user, profile };
}
