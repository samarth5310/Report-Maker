import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getUsageLimits } from '@/lib/limits';
import ReportWizard from '@/components/wizard/ReportWizard';
import type { ReportRecord } from '@/types/report';

export const dynamic = 'force-dynamic';

export default async function ReportEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { freeCredits } = getUsageLimits();
  await supabase.rpc('ensure_user_signup_bonus', {
    p_free_credits: freeCredits,
  });

  const [{ data: report, error }, { data: profile }] = await Promise.all([
    supabase
      .from('reports')
      .select('*')
      .eq('id', id)
      .single<ReportRecord>(),
    supabase
      .from('user_profiles')
      .select('download_credits')
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  if (error || !report) {
    notFound();
  }

  return (
    <ReportWizard
      initialReport={report}
      initialCredits={profile?.download_credits ?? freeCredits}
    />
  );
}
