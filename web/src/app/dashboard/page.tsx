import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getUsageLimits } from '@/lib/limits';
import DashboardClient from '@/components/DashboardClient';
import type { ReportRecord } from '@/types/report';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { freeCredits, maxReportsPerUser } = getUsageLimits();
  await supabase.rpc('ensure_user_signup_bonus', {
    p_free_credits: freeCredits,
  });

  const [{ data: reports }, { data: profile }] = await Promise.all([
    supabase
      .from('reports')
      .select('*')
      .order('updated_at', { ascending: false }),
    supabase
      .from('user_profiles')
      .select('role, download_credits')
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  return (
    <DashboardClient
      initialReports={(reports as ReportRecord[]) || []}
      userEmail={user.email || 'Signed-in user'}
      isAdmin={profile?.role === 'admin'}
      maxReports={maxReportsPerUser}
      downloadCredits={profile?.download_credits ?? 0}
    />
  );
}
