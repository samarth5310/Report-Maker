import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';
import { buildReportJson, hydrateWizardState, normalizeTemplateId } from '@/lib/reportBuilder';
import { collectAssetKeys } from '@/lib/assetResolver';
import { resolveRenderServiceBaseUrl } from '@/lib/limits';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { jobId } = await context.params;
  const admin = createAdminClient();

  const { data: oldJob, error: jobErr } = await admin
    .from('render_jobs')
    .select('id, report_id, user_id, job_type, watermarked, template_id')
    .eq('id', jobId)
    .single();

  if (jobErr || !oldJob) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Render job not found.' }, { status: 404 });
  }

  const { data: report, error: repErr } = await admin
    .from('reports')
    .select('*')
    .eq('id', oldJob.report_id)
    .single();

  if (repErr || !report) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Parent report no longer exists.' }, { status: 404 });
  }

  const wizardState = hydrateWizardState(report.wizard_state, report.title);
  const templateId = normalizeTemplateId(oldJob.template_id || wizardState.meta.template || report.template_id);
  wizardState.meta.template = templateId;
  const reportJson = buildReportJson(wizardState);

  const startedAt = Date.now();
  const { data: newJob } = await admin
    .from('render_jobs')
    .insert({
      report_id: report.id,
      user_id: report.user_id,
      job_type: oldJob.job_type,
      status: 'running',
      watermarked: oldJob.watermarked,
      template_id: templateId,
    })
    .select('id')
    .single();

  try {
    const assetKeys = collectAssetKeys(reportJson);
    const imageUrls: Record<string, string> = {};
    if (assetKeys.length > 0) {
      const storagePaths = assetKeys.map((k) => k.slice('asset://'.length));
      const { data: signed } = await admin.storage
        .from('report-assets')
        .createSignedUrls(storagePaths, 120);
      assetKeys.forEach((k, idx) => {
        if (signed?.[idx]?.signedUrl) imageUrls[k] = signed[idx].signedUrl;
      });
    }

    const renderBaseUrl = resolveRenderServiceBaseUrl();
    const token = process.env.RENDER_SERVICE_TOKEN || '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const resp = await fetch(`${renderBaseUrl}/render`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        reportJson,
        imageUrls,
        watermark: oldJob.watermarked ? 'DRAFT PREVIEW' : false,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!resp.ok) {
      const body = await resp.json().catch(() => ({ message: `HTTP ${resp.status}` }));
      if (newJob?.id) {
        await admin
          .from('render_jobs')
          .update({
            status: 'failed',
            duration_ms: Date.now() - startedAt,
            error_code: body.error || 'COMPILE_ERROR',
            error_message: body.message || 'Admin rerun failed',
            error_details: body.details || [],
            completed_at: new Date().toISOString(),
          })
          .eq('id', newJob.id);
      }
      return NextResponse.json({ ok: false, error: body.message || 'Re-run failed', newJobId: newJob?.id }, { status: 422 });
    }

    if (newJob?.id) {
      await admin
        .from('render_jobs')
        .update({
          status: 'succeeded',
          duration_ms: Date.now() - startedAt,
          completed_at: new Date().toISOString(),
        })
        .eq('id', newJob.id);
    }

    return NextResponse.json({ ok: true, newJobId: newJob?.id, durationMs: Date.now() - startedAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Admin rerun failed';
    if (newJob?.id) {
      await admin
        .from('render_jobs')
        .update({
          status: 'failed',
          duration_ms: Date.now() - startedAt,
          error_code: 'ADMIN_RERUN_ERROR',
          error_message: msg,
          completed_at: new Date().toISOString(),
        })
        .eq('id', newJob.id);
    }
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
