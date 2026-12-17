import crypto from 'crypto';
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
import { computeReportRevisionHash, sanitizeExportFilename } from '@/lib/exportUtils';
import { getUsageLimits, resolveRenderServiceBaseUrl } from '@/lib/limits';
import { checkIpRateLimit } from '@/lib/ipRateLimit';
import { captureSafeException } from '@/lib/telemetry';
import type { ReportRecord } from '@/types/report';

const CLEAN_EXPORT_SIGNED_URL_SECONDS = 300; // 5 minutes

async function fetchRenderServiceWithRetry(
  url: string,
  headers: Record<string, string>,
  payloadJson: string
): Promise<{ response?: Response; attempts: number; infraError?: string }> {
  let attempts = 0;
  let lastError = 'PDF engine unavailable';

  for (let i = 0; i < 2; i++) {
    attempts += 1;
    const reqStart = Date.now();
    try {
      // Allow up to 85s so cold starts + 2-pass XeLaTeX finish within Render's 100s limit
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: payloadJson,
        signal: AbortSignal.timeout(85000),
      });
      // Single retry on quick transient 502/503/504 ONLY if we haven't already spent most of the request budget
      if (
        i === 0 &&
        Date.now() - reqStart < 25000 &&
        (resp.status === 502 || resp.status === 503 || resp.status === 504)
      ) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      return { response: resp, attempts };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error reaching render service';
      const isTimeout =
        err instanceof Error &&
        (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message));
      // Never spawn a duplicate heavy compile on the same 0.1-CPU container after a timeout
      if (i === 0 && !isTimeout && Date.now() - reqStart < 25000) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      break;
    }
  }

  return { attempts, infraError: lastError };
}

export async function handleReportRender(
  request: NextRequest,
  reportId: string,
  mode: 'preview' | 'export'
) {
  const limits = getUsageLimits();
  const ipCheck = checkIpRateLimit(
    request,
    `render-${mode}`,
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

  if (mode === 'export' && !isEmailVerifiedForExport(user)) {
    return NextResponse.json(
      {
        error: 'EMAIL_VERIFICATION_REQUIRED',
        message: 'Please verify your email address before exporting a clean PDF.',
        details: [{ field: 'meta.title', step: 8, reason: 'Email verification required before first clean export.' }],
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
        message: validation.errors[0]?.reason || 'Please fix required fields before generating PDF.',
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

  const watermarked = mode === 'preview';

  // Resolve asset keys + hashes
  const assetKeys = collectAssetKeys(reportJson);
  const storagePaths = assetKeys.map((key) => {
    const sp = key.slice('asset://'.length);
    if (!sp.startsWith(`${user.id}/`)) {
      throw new Error(`Access denied for asset path: ${key}`);
    }
    return sp;
  });

  const imageHashes: Record<string, string> = {};
  const universityLogo = (reportJson.meta as { logos?: { university?: string } })?.logos?.university;
  const collegeLogo = (reportJson.meta as { logos?: { college?: string } })?.logos?.college;
  if (typeof universityLogo === 'string' && universityLogo.startsWith('bundled://')) {
    imageHashes[universityLogo] = crypto.createHash('sha256').update(universityLogo).digest('hex');
  }
  if (typeof collegeLogo === 'string' && collegeLogo.startsWith('bundled://')) {
    imageHashes[collegeLogo] = crypto.createHash('sha256').update(collegeLogo).digest('hex');
  }

  if (storagePaths.length > 0) {
    const { data: assetRows } = await supabase
      .from('report_assets')
      .select('storage_path, sha256, size_bytes')
      .eq('report_id', reportId)
      .in('storage_path', storagePaths);

    const byPath = new Map((assetRows || []).map((r) => [r.storage_path, r]));
    assetKeys.forEach((assetKey, idx) => {
      const sp = storagePaths[idx];
      const row = byPath.get(sp);
      imageHashes[assetKey] =
        row?.sha256 ||
        crypto.createHash('sha256').update(`${sp}:${row?.size_bytes || 0}`).digest('hex');
    });
  }

  const revisionHash = computeReportRevisionHash({ reportJson, imageHashes, templateId });
  const exportFileName = sanitizeExportFilename(wizardState.meta.short_title);
  const requiredCredits = getExportCreditCost(templateId);

  if (mode === 'export') {
    const { data: prevDownload } = await supabase
      .from('downloads')
      .select('id')
      .eq('user_id', user.id)
      .eq('report_id', reportId)
      .eq('revision_hash', revisionHash)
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
  }

  // Claim atomic rate-limited render job in Postgres
  const { data: claimRows, error: claimError } = await supabase.rpc('claim_render_job', {
    p_report_id: reportId,
    p_job_type: mode,
    p_watermarked: watermarked,
    p_preview_limit_per_hour: limits.previewsPerHour,
    p_export_limit_per_day: 999999,
    p_template_id: templateId,
  });

  if (claimError) {
    return NextResponse.json(
      {
        error: 'RATE_LIMIT_ERROR',
        message: claimError.message || 'Could not schedule render job.',
        details: [],
      },
      { status: 400 }
    );
  }

  const claim = Array.isArray(claimRows) ? claimRows[0] : claimRows;
  if (!claim || !claim.allowed) {
    const resetDate = claim?.reset_at ? new Date(claim.reset_at) : new Date(Date.now() + 3600000);
    const retrySeconds = Math.max(10, Math.ceil((resetDate.getTime() - Date.now()) / 1000));
    const windowLabel = mode === 'preview' ? 'hour (previews)' : '24 hours (clean exports)';
    return NextResponse.json(
      {
        error: 'RATE_LIMITED',
        message: `Usage limit reached (${claim?.used_in_window}/${claim?.limit_value} in the last ${windowLabel}). Limit resets at ${resetDate.toLocaleTimeString()}.`,
        resetAt: resetDate.toISOString(),
        details: [],
      },
      { status: 429, headers: { 'Retry-After': String(retrySeconds) } }
    );
  }

  const jobId = claim.job_id as string;
  const startedAt = Date.now();

  try {
    // Clean PDF cache lookup before invoking XeLaTeX
    if (mode === 'export') {
      const { data: cachedPdf } = await supabase
        .from('generated_pdfs')
        .select('id, storage_path')
        .eq('report_id', reportId)
        .eq('revision_hash', revisionHash)
        .maybeSingle();

      if (cachedPdf?.storage_path) {
        const { data: signedCache, error: signCacheErr } = await supabase.storage
          .from('generated-pdfs')
          .createSignedUrl(cachedPdf.storage_path, CLEAN_EXPORT_SIGNED_URL_SECONDS, {
            download: exportFileName,
          });

        if (!signCacheErr && signedCache?.signedUrl) {
          const { data: creditRows, error: creditErr } = await supabase.rpc('consume_download_credit', {
            p_report_id: reportId,
            p_revision_hash: revisionHash,
            p_file_name: exportFileName,
          });
          const creditResult = Array.isArray(creditRows) ? creditRows[0] : creditRows;

          if (creditErr || !creditResult?.ok) {
            await supabase.rpc('finish_render_job', {
              p_job_id: jobId,
              p_status: 'failed',
              p_duration_ms: Date.now() - startedAt,
              p_error_code: creditResult?.error_code || 'NO_CREDITS',
              p_error_message: creditResult?.message || 'No downloads left: redeem a coupon',
              p_error_details: null,
              p_attempt_count: 1,
              p_cached: true,
            });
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

          await supabase.rpc('finish_render_job', {
            p_job_id: jobId,
            p_status: 'succeeded',
            p_duration_ms: Date.now() - startedAt,
            p_error_code: null,
            p_error_message: null,
            p_error_details: null,
            p_attempt_count: 1,
            p_cached: true,
          });

          return NextResponse.json({
            status: 'ready',
            cached: true,
            signedUrl: signedCache.signedUrl,
            fileName: exportFileName,
            revisionHash,
            expiresInSeconds: CLEAN_EXPORT_SIGNED_URL_SECONDS,
            creditsRemaining: creditResult.balance_after,
            creditConsumed: Boolean(creditResult.credit_consumed),
            creditCost: creditResult.credit_consumed ? requiredCredits : 0,
            rateLimit: { used: claim.used_in_window, limit: claim.limit_value },
          });
        }
      }
    }

    // Prepare signed image URLs or air-gapped base64 inlineImages
    const imageUrls: Record<string, string> = {};
    const inlineImages: Record<string, string> = {};
    const useInlineTransport = process.env.RENDER_SERVICE_INTERNAL_ONLY === 'true';

    if (assetKeys.length > 0) {
      const { data: signedList, error: signErr } = await supabase.storage
        .from('report-assets')
        .createSignedUrls(storagePaths, 120);

      if (signErr || !signedList) {
        throw new Error(signErr?.message || 'Could not sign uploaded image URLs.');
      }

      for (let idx = 0; idx < assetKeys.length; idx++) {
        const assetKey = assetKeys[idx];
        const entry = signedList[idx];
        if (!entry || entry.error || !entry.signedUrl) {
          throw new Error(entry?.error || `Missing signed URL for ${assetKey}`);
        }
        if (useInlineTransport) {
          const imgResp = await fetch(entry.signedUrl, { signal: AbortSignal.timeout(15000) });
          if (!imgResp.ok) {
            throw new Error(`Failed reading image asset from storage (HTTP ${imgResp.status})`);
          }
          const imgBuf = Buffer.from(await imgResp.arrayBuffer());
          inlineImages[assetKey] = imgBuf.toString('base64');
        } else {
          imageUrls[assetKey] = entry.signedUrl;
        }
      }
    }

    const renderBaseUrl = resolveRenderServiceBaseUrl();
    const renderToken = process.env.RENDER_SERVICE_TOKEN || '';

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (renderToken) {
      headers.Authorization = `Bearer ${renderToken}`;
    }

    const renderFetch = await fetchRenderServiceWithRetry(
      `${renderBaseUrl}/render`,
      headers,
      JSON.stringify({
        reportJson,
        imageUrls,
        inlineImages,
        watermark: watermarked ? 'DRAFT PREVIEW' : false,
      })
    );

    if (!renderFetch.response) {
      await supabase.rpc('finish_render_job', {
        p_job_id: jobId,
        p_status: 'failed',
        p_duration_ms: Date.now() - startedAt,
        p_error_code: 'RENDER_SERVICE_UNAVAILABLE',
        p_error_message: renderFetch.infraError || 'PDF service unavailable',
        p_error_details: [],
        p_attempt_count: renderFetch.attempts,
        p_cached: false,
      });

      captureSafeException(new Error(renderFetch.infraError || 'Render service offline'), {
        route: `POST /api/reports/[id]/${mode}`,
        reportId,
        templateId,
        errorCode: 'RENDER_SERVICE_UNAVAILABLE',
      });

      return NextResponse.json(
        {
          error: 'RENDER_SERVICE_UNAVAILABLE',
          message: 'The PDF engine is temporarily unavailable. Please try again in a few moments.',
          details: [],
        },
        { status: 503 }
      );
    }

    const renderResp = renderFetch.response;

    if (!renderResp.ok) {
      let errPayload: { error?: string; message?: string; details?: unknown[] } = {};
      try {
        errPayload = await renderResp.json();
      } catch {
        errPayload = {
          error: 'RENDER_SERVICE_ERROR',
          message: `Render service returned HTTP ${renderResp.status}`,
          details: [],
        };
      }

      const isInfra = renderResp.status >= 500;
      const friendlyMsg = isInfra
        ? 'The PDF engine is temporarily busy or unavailable. Please try again shortly.'
        : errPayload.message || 'PDF generation failed.';

      await supabase.rpc('finish_render_job', {
        p_job_id: jobId,
        p_status: 'failed',
        p_duration_ms: Date.now() - startedAt,
        p_error_code: errPayload.error || 'COMPILE_ERROR',
        p_error_message: friendlyMsg,
        p_error_details: errPayload.details || [],
        p_attempt_count: renderFetch.attempts,
        p_cached: false,
      });

      if (isInfra) {
        captureSafeException(new Error(errPayload.message || `HTTP ${renderResp.status}`), {
          route: `POST /api/reports/[id]/${mode}`,
          reportId,
          templateId,
          errorCode: errPayload.error || 'RENDER_SERVICE_ERROR',
        });
      }

      return NextResponse.json(
        {
          error: errPayload.error || 'COMPILE_ERROR',
          message: friendlyMsg,
          details: errPayload.details || [],
        },
        { status: renderResp.status }
      );
    }

    const pdfBytes = Buffer.from(await renderResp.arrayBuffer());

    // Store clean export PDF in private Supabase bucket + downloads log + return 5-min signed URL
    if (mode === 'export') {
      const storagePath = `${user.id}/${reportId}/${revisionHash}.pdf`;
      const { error: uploadPdfErr } = await supabase.storage
        .from('generated-pdfs')
        .upload(storagePath, pdfBytes, {
          contentType: 'application/pdf',
          upsert: true,
        });

      if (uploadPdfErr) {
        throw new Error(`Failed storing clean PDF: ${uploadPdfErr.message}`);
      }

      await supabase.from('generated_pdfs').upsert(
        {
          report_id: reportId,
          user_id: user.id,
          template_id: templateId,
          revision_hash: revisionHash,
          storage_path: storagePath,
          size_bytes: pdfBytes.byteLength,
        },
        { onConflict: 'report_id,revision_hash' }
      );

      const { data: signedExport, error: signedExportErr } = await supabase.storage
        .from('generated-pdfs')
        .createSignedUrl(storagePath, CLEAN_EXPORT_SIGNED_URL_SECONDS, {
          download: exportFileName,
        });

      if (signedExportErr || !signedExport?.signedUrl) {
        throw new Error('Clean PDF compiled, but creating download URL failed.');
      }

      const { data: creditRows, error: creditErr } = await supabase.rpc('consume_download_credit', {
        p_report_id: reportId,
        p_revision_hash: revisionHash,
        p_file_name: exportFileName,
      });
      const creditResult = Array.isArray(creditRows) ? creditRows[0] : creditRows;

      if (creditErr || !creditResult?.ok) {
        await supabase.rpc('finish_render_job', {
          p_job_id: jobId,
          p_status: 'failed',
          p_duration_ms: Date.now() - startedAt,
          p_error_code: creditResult?.error_code || 'NO_CREDITS',
          p_error_message: creditResult?.message || 'No downloads left: redeem a coupon',
          p_error_details: null,
          p_attempt_count: renderFetch.attempts,
          p_cached: false,
        });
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

      await supabase.rpc('finish_render_job', {
        p_job_id: jobId,
        p_status: 'succeeded',
        p_duration_ms: Date.now() - startedAt,
        p_error_code: null,
        p_error_message: null,
        p_error_details: null,
        p_attempt_count: renderFetch.attempts,
        p_cached: false,
      });

      return NextResponse.json({
        status: 'ready',
        cached: false,
        signedUrl: signedExport.signedUrl,
        fileName: exportFileName,
        revisionHash,
        expiresInSeconds: CLEAN_EXPORT_SIGNED_URL_SECONDS,
        creditsRemaining: creditResult.balance_after,
        creditConsumed: Boolean(creditResult.credit_consumed),
        creditCost: creditResult.credit_consumed ? requiredCredits : 0,
        rateLimit: { used: claim.used_in_window, limit: claim.limit_value },
      });
    }

    // Preview mode returns inline watermarked PDF stream
    await supabase.rpc('finish_render_job', {
      p_job_id: jobId,
      p_status: 'succeeded',
      p_duration_ms: Date.now() - startedAt,
      p_error_code: null,
      p_error_message: null,
      p_error_details: null,
      p_attempt_count: renderFetch.attempts,
      p_cached: false,
    });

    return new NextResponse(pdfBytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${exportFileName.replace(/\.pdf$/i, '')}-preview.pdf"`,
        'X-Watermarked': 'true',
        'X-RateLimit-Used': String(claim.used_in_window),
        'X-RateLimit-Limit': String(claim.limit_value),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected render proxy failure';
    await supabase.rpc('finish_render_job', {
      p_job_id: jobId,
      p_status: 'failed',
      p_duration_ms: Date.now() - startedAt,
      p_error_code: 'RENDER_PROXY_ERROR',
      p_error_message: message,
      p_error_details: [{ field: 'meta.title', step: 8, reason: message }],
      p_attempt_count: 1,
      p_cached: false,
    });

    captureSafeException(err, {
      route: `POST /api/reports/[id]/${mode}`,
      reportId,
      templateId,
      errorCode: 'RENDER_PROXY_ERROR',
    });

    return NextResponse.json(
      {
        error: 'RENDER_PROXY_ERROR',
        message: 'PDF generation hit an unexpected error. Please try again later.',
        details: [{ field: 'meta.title', step: 8, reason: message }],
      },
      { status: 502 }
    );
  }
}
