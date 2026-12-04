import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUsageLimits } from '@/lib/limits';
import { checkIpRateLimit } from '@/lib/ipRateLimit';
import { createBlankWizardState, hydrateWizardState, normalizeTemplateId } from '@/lib/reportBuilder';
import { createInternshipStructureState, createSampleDishlystState, createFinalYearPhase2State } from '@/lib/sampleSeed';
import { captureSafeException } from '@/lib/telemetry';

export async function POST(request: NextRequest) {
  const limits = getUsageLimits();
  const ipCheck = checkIpRateLimit(request, 'create-report', limits.ipUploadRateMax, limits.ipRateWindowMs);
  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        error: 'RATE_LIMITED',
        message: `Too many requests from your IP. Please try again after ${ipCheck.resetAt.toLocaleTimeString()}.`,
        resetAt: ipCheck.resetAt.toISOString(),
      },
      { status: 429, headers: { 'Retry-After': String(ipCheck.retryAfterSeconds) } }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Please sign in first.' },
      { status: 401 }
    );
  }

  let body: { kind?: 'blank' | 'sample' | 'internship' | 'final-year-phase2' | 'duplicate'; sourceReportId?: string; templateId?: string } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  let wizardState =
    body.kind === 'sample'
      ? createSampleDishlystState()
      : body.kind === 'internship'
      ? createInternshipStructureState()
      : body.kind === 'final-year-phase2'
      ? createFinalYearPhase2State()
      : createBlankWizardState('Untitled Mini-Project Report');

  if (body.templateId) {
    wizardState.meta.template = normalizeTemplateId(body.templateId);
  }

  if (body.kind === 'duplicate' && body.sourceReportId) {
    const { data: source, error: srcErr } = await supabase
      .from('reports')
      .select('id, title, template_id, wizard_state')
      .eq('id', body.sourceReportId)
      .single();

    if (srcErr || !source) {
      return NextResponse.json(
        { error: 'NOT_FOUND', message: 'Source report not found.' },
        { status: 404 }
      );
    }

    wizardState = hydrateWizardState(source.wizard_state, source.title);
    wizardState.meta.title = `${wizardState.meta.title} (Copy)`.slice(0, 240);
  }

  const { data: created, error: rpcErr } = await supabase.rpc('create_report_with_limit', {
    p_title: wizardState.meta.title,
    p_template_id: normalizeTemplateId(wizardState.meta.template),
    p_wizard_state: wizardState,
    p_max_reports: limits.maxReportsPerUser,
  });

  if (rpcErr) {
    const msg = rpcErr.message || 'Could not create report.';
    if (msg.includes('REPORT_LIMIT_REACHED')) {
      return NextResponse.json(
        {
          error: 'REPORT_LIMIT_REACHED',
          message: `You have reached the maximum of ${limits.maxReportsPerUser} reports per account. Delete an older report to create a new one.`,
        },
        { status: 429 }
      );
    }
    if (msg.includes('disabled')) {
      return NextResponse.json(
        { error: 'ACCOUNT_DISABLED', message: 'Your account is currently disabled.' },
        { status: 403 }
      );
    }
    captureSafeException(rpcErr, { route: 'POST /api/reports', errorCode: 'CREATE_REPORT_FAILED' });
    return NextResponse.json({ error: 'CREATE_FAILED', message: msg }, { status: 400 });
  }

  const report = Array.isArray(created) ? created[0] : created;
  return NextResponse.json({ report }, { status: 201 });
}
