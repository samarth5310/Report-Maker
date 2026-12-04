import { NextResponse } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const admin = createAdminClient();
  const [
    { data: users },
    { data: reports },
    { data: jobs },
    { data: feedback },
    { data: downloads },
  ] = await Promise.all([
    admin
      .from('user_profiles')
      .select('user_id, email, full_name, college, department, usn, role, download_credits, disabled, disabled_reason, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    admin
      .from('reports')
      .select('id, user_id, title, template_id, status, last_rendered_at, created_at, updated_at')
      .order('updated_at', { ascending: false })
      .limit(200),
    admin
      .from('render_jobs')
      .select('id, report_id, user_id, job_type, status, watermarked, duration_ms, template_id, attempt_count, cached, error_code, error_message, error_details, created_at, completed_at')
      .order('created_at', { ascending: false })
      .limit(250),
    admin
      .from('feedback')
      .select('id, user_id, report_id, template_id, message, status, created_at')
      .order('created_at', { ascending: false })
      .limit(150),
    admin
      .from('downloads')
      .select('id, created_at')
      .gte('created_at', new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()),
  ]);

  // Compute daily render metrics over the fetched jobs
  const dailyMap = new Map<
    string,
    { date: string; total: number; failed: number; durationSum: number; durationCount: number }
  >();

  for (const job of jobs || []) {
    const day = String(job.created_at || '').slice(0, 10);
    if (!day) continue;
    const entry = dailyMap.get(day) || {
      date: day,
      total: 0,
      failed: 0,
      durationSum: 0,
      durationCount: 0,
    };
    entry.total += 1;
    if (job.status === 'failed') entry.failed += 1;
    if (typeof job.duration_ms === 'number') {
      entry.durationSum += job.duration_ms;
      entry.durationCount += 1;
    }
    dailyMap.set(day, entry);
  }

  const dailyMetrics = Array.from(dailyMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 14)
    .map((d) => ({
      date: d.date,
      totalRenders: d.total,
      failedRenders: d.failed,
      failureRatePct: d.total > 0 ? Number(((d.failed / d.total) * 100).toFixed(1)) : 0,
      avgDurationMs: d.durationCount > 0 ? Math.round(d.durationSum / d.durationCount) : 0,
    }));

  return NextResponse.json({
    users: users || [],
    reports: reports || [],
    renderJobs: jobs || [],
    feedback: feedback || [],
    recentDownloadCount: (downloads || []).length,
    dailyMetrics,
  });
}
