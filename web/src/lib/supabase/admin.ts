import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/lib/supabase/server';

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for admin/cron operation.'
    );
  }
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
