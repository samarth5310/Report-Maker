import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  buildReportJson,
  hydrateWizardState,
  normalizeTemplateId,
  validateWizardState,
} from '@/lib/reportBuilder';
import { collectAssetKeys } from '@/lib/assetResolver';
import { canDownloadClean, getExportCreditCost, isEmailVerifiedForExport } from '@/lib/entitlements';
import { computeReportRevisionHash, sanitizeWordExportFilename } from '@/lib/exportUtils';
import { buildReportDocx, resolveDocxImages } from '@/lib/docxBuilder';
import { getUsageLimits } from '@/lib/limits';
import { checkIpRateLimit } from '@/lib/ipRateLimit';
import { captureSafeException } from '@/lib/telemetry';
import type { ReportRecord } from '@/types/report';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: reportId } = await context.params;
  const limits = getUsageLimits();

  const ipCheck = checkIpRateLimit(
    request,
    'render-export',
    limits.ipRenderRateMax,
    limits.ipRateWindowMs
  );
  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        error: 'RATE_LIMITED',
        message: `Too many requests from your IP. Please try again after ${ipCheck.resetAt.toLocaleTimeString()}.`,
        resetAt: ipCheck.resetAt.toISOString(),
        details: [],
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
      { error: 'UNAUTHORIZED', message: 'Please sign in first.', details: [] },
      { status: 401 }
    );
  }

  await supabase.rpc('ensure_user_signup_bonus', {
    p_free_credits: limits.freeCredits,
  });

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('disabled, download_credits')
    .eq('user_id', user.id)
    .maybeSingle();

  if (profile?.disabled) {
    return NextResponse.json(
      { error: 'ACCOUNT_DISABLED', message: 'Your account is currently disabled.', details: [] },
      { status: 403 }
    );
  }

  const { data: report, error: fetchError } = await supabase
    .from('reports')
    .select('*')
    .eq('id', reportId)
    .single<ReportRecord>();

  if (fetchError || !report) {
    return NextResponse.json(
      { error: 'NOT_FOUND', message: 'Report not found or access denied.', details: [] },
      { status: 404 }
    );
  }

  if (!isEmailVerifiedForExport(user)) {
    return NextResponse.json(
      {
        error: 'EMAIL_VERIFICATION_REQUIRED',
        message: 'Please verify your email address before exporting a Word document.',
        details: [{ field: 'meta.title', step: 8, reason: 'Email verification required before first export.' }],
      },
      { status: 403 }
    );
  }

  const wizardState = hydrateWizardState(report.wizard_state, report.title);
  const templateId = normalizeTemplateId(wizardState.meta.template || report.template_id);
  wizardState.meta.template = templateId;

  const validation = validateWizardState(wizardState);
  if (!validation.valid) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: validation.errors[0]?.reason || 'Please fix required fields before generating Word document.',
        details: validation.errors,
      },
      { status: 400 }
    );
  }

  const reportJson = buildReportJson(wizardState);
  await supabase
    .from('reports')
    .update({
      report_json: reportJson,
      template_id: templateId,
      title: wizardState.meta.title.trim() || report.title,
    })
    .eq('id', reportId);

  const assetKeys = Array.from(
    new Set([
      ...collectAssetKeys(reportJson),
      ...(wizardState.meta.logos.university ? [wizardState.meta.logos.university] : []),
      ...(wizardState.meta.logos.college ? [wizardState.meta.logos.college] : []),
    ])
  );

  const storagePaths = assetKeys
    .filter((k) => k.startsWith('asset://'))
    .map((key) => {
      const sp = key.slice('asset://'.length);
      if (!sp.startsWith(`${user.id}/`)) {
        throw new Error(`Access denied for asset path: ${key}`);
      }
      return sp;
    });

  const imageHashes: Record<string, string> = {};
  for (const key of assetKeys) {
    if (key.startsWith('bundled://')) {
      imageHashes[key] = crypto.createHash('sha256').update(key).digest('hex');
    }
  }

  if (storagePaths.length > 0) {
    const { data: assetRows } = await supabase
      .from('report_assets')
      .select('storage_path, sha256, size_bytes')
      .eq('report_id', reportId)
      .in('storage_path', storagePaths);

    const byPath = new Map((assetRows || []).map((r) => [r.storage_path, r]));
    for (const sp of storagePaths) {
      const assetKey = `asset://${sp}`;
      const row = byPath.get(sp);
      imageHashes[assetKey] =
        row?.sha256 ||
        crypto.createHash('sha256').update(`${sp}:${row?.size_bytes || 0}`).digest('hex');
    }
  }

  const baseHash = computeReportRevisionHash({ reportJson, imageHashes, templateId });
  const docxRevisionHash = `docx:${baseHash}`;
  const docxFileName = sanitizeWordExportFilename(wizardState.meta.short_title);
  const requiredCredits = getExportCreditCost(templateId);

  const { data: prevDownload } = await supabase
    .from('downloads')
    .select('id')
    .eq('user_id', user.id)
    .eq('report_id', reportId)
    .eq('revision_hash', docxRevisionHash)
    .limit(1)
    .maybeSingle();

  const availableCredits = Number(profile?.download_credits ?? 0);
  const alreadyDownloadedRevision = Boolean(prevDownload);

  if (
    !canDownloadClean(user, report, {
      credits: availableCredits,
      alreadyDownloadedRevision,
      requiredCredits,
    })
  ) {
    return NextResponse.json(
      {
        error: 'NO_CREDITS',
        message:
          availableCredits > 0
            ? `Need ${requiredCredits} credits to download this template (you have ${availableCredits}): redeem a coupon`
            : 'No downloads left: redeem a coupon',
        redirectTo: '/profile',
        creditsRemaining: availableCredits,
        requiredCredits,
        details: [],
      },
      { status: 402 }
    );
  }

  try {
    const resolvedImages = await resolveDocxImages(assetKeys, async (storagePath) => {
      const { data: fileBlob, error: dlErr } = await supabase.storage
        .from('report-assets')
        .download(storagePath);
      if (dlErr || !fileBlob) {
        throw new Error(dlErr?.message || `Could not download asset ${storagePath}`);
      }
      return Buffer.from(await fileBlob.arrayBuffer());
    });

    const docxBuffer = await buildReportDocx(wizardState, resolvedImages);

    // Deduct credit ONLY AFTER Word document buffer builds cleanly
    const { data: creditRows, error: creditErr } = await supabase.rpc('consume_download_credit', {
      p_report_id: reportId,
      p_revision_hash: docxRevisionHash,
      p_file_name: docxFileName,
    });
    const creditResult = Array.isArray(creditRows) ? creditRows[0] : creditRows;

    if (creditErr || !creditResult?.ok) {
      return NextResponse.json(
        {
          error: creditResult?.error_code || 'NO_CREDITS',
          message: creditResult?.message || 'No downloads left: redeem a coupon',
          redirectTo: '/profile',
          creditsRemaining: Number(creditResult?.balance_after ?? 0),
          details: [],
        },
        { status: 402 }
      );
    }

    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${docxFileName}"`,
        'X-Export-Filename': docxFileName,
        'X-Credits-Remaining': String(creditResult.balance_after),
        'X-Credit-Consumed': String(Boolean(creditResult.credit_consumed)),
        'X-Credit-Cost': String(creditResult.credit_consumed ? requiredCredits : 0),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    captureSafeException(err, {
      route: 'POST /api/reports/[id]/export-docx',
      reportId,
      templateId,
      errorCode: 'DOCX_EXPORT_FAILED',
    });

    return NextResponse.json(
      {
        error: 'DOCX_EXPORT_FAILED',
        message:
          err instanceof Error
            ? err.message
            : 'Could not generate Word (.docx) document. No credits were deducted.',
        details: [],
      },
      { status: 500 }
    );
  }
}
