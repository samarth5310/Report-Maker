'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getExportCreditCost } from '@/lib/entitlements';
import { makeId } from '@/lib/reportBuilder';
import type {
  ReportEntitlements,
  ReportStatus,
  ValidationIssue,
  ValidationResult,
  WizardState,
} from '@/types/report';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  ServerCrash,
  Trash2,
} from 'lucide-react';

interface StepProps {
  step: number;
  reportId: string;
  reportStatus: ReportStatus;
  entitlements: ReportEntitlements;
  credits: number;
  onCreditsChange: (nextCredits: number) => void;
  state: WizardState;
  onChange: (updater: (prev: WizardState) => WizardState) => void;
  validation: ValidationResult;
  onJumpToStep: (step: number) => void;
  onEnsureSaved: () => Promise<boolean>;
}

interface RenderErrorDetail {
  field?: string;
  step?: number;
  line?: number;
  reason: string;
}

interface ExportState {
  status: 'idle' | 'generating' | 'ready' | 'failed';
  format?: 'pdf' | 'docx';
  signedUrl?: string;
  fileName?: string;
  cached?: boolean;
  expiresInSeconds?: number;
  creditNote?: string;
  noCredits?: boolean;
  errorMessage?: string;
  errorDetails?: RenderErrorDetail[];
}

export default function StepReferencesAndReview({
  step,
  reportId,
  credits,
  onCreditsChange,
  state,
  onChange,
  validation,
  onJumpToStep,
  onEnsureSaved,
}: StepProps) {
  const [rendering, setRendering] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [rateInfo, setRateInfo] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<{
    message: string;
    details: RenderErrorDetail[];
  } | null>(null);
  const [engineHealth, setEngineHealth] = useState<{
    checked: boolean;
    checking: boolean;
    ok: boolean;
    message?: string;
  }>({ checked: false, checking: false, ok: true });
  const [exportState, setExportState] = useState<ExportState>({ status: 'idle' });
  const [docxDownloadUrl, setDocxDownloadUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
      if (docxDownloadUrl) {
        URL.revokeObjectURL(docxDownloadUrl);
      }
    };
  }, [pdfUrl, docxDownloadUrl]);

  function checkEngineHealth(isCancelled?: () => boolean) {
    setEngineHealth((prev) => ({ ...prev, checking: true }));
    fetch('/api/health')
      .then((r) => r.json())
      .then((data) => {
        if (!isCancelled?.()) {
          setEngineHealth({
            checked: true,
            checking: false,
            ok: Boolean(data?.renderServiceOk),
            message: data?.message,
          });
        }
      })
      .catch(() => {
        if (!isCancelled?.()) {
          setEngineHealth({
            checked: true,
            checking: false,
            ok: false,
            message: 'PDF render engine is waking up or offline. Please retry in a few seconds.',
          });
        }
      });
  }

  useEffect(() => {
    if (step !== 8) return;
    let active = true;
    checkEngineHealth(() => !active);
    return () => {
      active = false;
    };
  }, [step]);

  if (step === 7) {
    const stepIssues = [...validation.errors, ...validation.warnings].filter(
      (i) => i.step === 7
    );

    return (
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Step 7: References</h2>
            <p className="mt-1 text-sm text-slate-600">
              Add books, IEEE/journal papers, and documentation links rendered as a numbered
              bibliography.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                references: [...prev.references, { id: makeId('ref'), text: '', url: '' }],
              }))
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            Add Reference
          </button>
        </div>

        {stepIssues.length > 0 && (
          <div className="mt-4 space-y-2">
            {stepIssues.map((item, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2 text-xs ${
                  item.severity === 'error'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{item.reason}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 space-y-3">
          {state.references.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
              No references added yet (optional for structure-only internship drafts). Click{' '}
              <strong>Add Reference</strong> when ready.
            </div>
          )}
          {state.references.map((ref, idx) => (
            <div
              key={ref.id}
              className="grid items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-12"
            >
              <span className="mt-2 text-xs font-bold text-slate-500 sm:col-span-1">
                [{idx + 1}]
              </span>
              <div className="space-y-2 sm:col-span-10">
                <input
                  type="text"
                  value={ref.text}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      references: prev.references.map((r) =>
                        r.id === ref.id ? { ...r, text: e.target.value } : r
                      ),
                    }))
                  }
                  placeholder="Citation label, author, title, year..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
                <input
                  type="url"
                  value={ref.url}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      references: prev.references.map((r) =>
                        r.id === ref.id ? { ...r, url: e.target.value } : r
                      ),
                    }))
                  }
                  placeholder="Optional URL (https://...)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-700"
                />
              </div>
              <div className="mt-1 flex items-center gap-1 sm:col-span-1 sm:flex-col">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() =>
                    onChange((prev) => {
                      const next = [...prev.references];
                      const [item] = next.splice(idx, 1);
                      next.splice(idx - 1, 0, item);
                      return { ...prev, references: next };
                    })
                  }
                  title="Move reference up"
                  className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === state.references.length - 1}
                  onClick={() =>
                    onChange((prev) => {
                      const next = [...prev.references];
                      const [item] = next.splice(idx, 1);
                      next.splice(idx + 1, 0, item);
                      return { ...prev, references: next };
                    })
                  }
                  title="Move reference down"
                  className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={
                    state.meta.template !== 'bgmit-internship-v1' &&
                    state.references.length <= 1
                  }
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      references: prev.references.filter((r) => r.id !== ref.id),
                    }))
                  }
                  title="Delete reference"
                  className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  async function handleGeneratePreview() {
    setRenderError(null);
    setRendering(true);
    try {
      const savedOk = await onEnsureSaved();
      if (!savedOk) {
        setRenderError({
          message: 'Could not save latest draft changes before rendering.',
          details: [],
        });
        return;
      }

      const resp = await fetch(`/api/reports/${reportId}/preview`, {
        method: 'POST',
      });

      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        setRenderError({
          message: body.message || `Preview generation failed (HTTP ${resp.status}).`,
          details: Array.isArray(body.details) ? body.details : [],
        });
        return;
      }

      const used = resp.headers.get('X-RateLimit-Used');
      const limit = resp.headers.get('X-RateLimit-Limit');
      if (used && limit) {
        setRateInfo(`Hourly preview quota used: ${used} / ${limit}`);
      }

      const blob = await resp.blob();
      const nextUrl = URL.createObjectURL(blob);
      setPdfUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return nextUrl;
      });
    } catch (err) {
      setRenderError({
        message: err instanceof Error ? err.message : 'Network error calling preview API.',
        details: [],
      });
    } finally {
      setRendering(false);
    }
  }

  const requiredCredits = getExportCreditCost(state.meta.template);
  const hasEnoughCredits = credits >= requiredCredits;

  async function handleCleanExport() {
    setExportState({ status: 'generating' });
    try {
      const savedOk = await onEnsureSaved();
      if (!savedOk) {
        setExportState({
          status: 'failed',
          errorMessage: 'Could not save latest draft before exporting.',
          errorDetails: [],
        });
        return;
      }

      const resp = await fetch(`/api/reports/${reportId}/export`, { method: 'POST' });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const isNoCredits = resp.status === 402 || body.error === 'NO_CREDITS';
        if (isNoCredits && typeof body.creditsRemaining === 'number') {
          onCreditsChange(body.creditsRemaining);
        }
        setExportState({
          status: 'failed',
          noCredits: isNoCredits,
          errorMessage: isNoCredits
            ? body.message || 'No downloads left: redeem a coupon'
            : body.message || `Clean export failed (HTTP ${resp.status}).`,
          errorDetails: Array.isArray(body.details) ? body.details : [],
        });
        return;
      }

      if (typeof body.creditsRemaining === 'number') {
        onCreditsChange(body.creditsRemaining);
      }

      const usedCount = typeof body.creditCost === 'number' ? body.creditCost : requiredCredits;

      setExportState({
        status: 'ready',
        format: 'pdf',
        signedUrl: body.signedUrl,
        fileName: body.fileName,
        cached: Boolean(body.cached),
        expiresInSeconds: body.expiresInSeconds || 300,
        creditNote:
          body.creditConsumed === false
            ? 'Free re-download (unchanged revision)'
            : `${usedCount} download credit${usedCount === 1 ? '' : 's'} used`,
      });

      // Trigger immediate download cleanly in browser
      if (body.signedUrl) {
        const a = document.createElement('a');
        a.href = body.signedUrl;
        a.download = body.fileName || 'report.pdf';
        a.rel = 'noopener noreferrer';
        a.click();
      }
    } catch (err) {
      setExportState({
        status: 'failed',
        errorMessage:
          err instanceof Error
            ? err.message
            : 'PDF engine is temporarily unavailable. Please try again later.',
        errorDetails: [],
      });
    }
  }

  async function handleWordExport() {
    setExportState({ status: 'generating', format: 'docx' });
    try {
      const savedOk = await onEnsureSaved();
      if (!savedOk) {
        setExportState({
          status: 'failed',
          format: 'docx',
          errorMessage: 'Could not save latest draft before exporting.',
          errorDetails: [],
        });
        return;
      }

      const resp = await fetch(`/api/reports/${reportId}/export-docx`, { method: 'POST' });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        const isNoCredits = resp.status === 402 || body.error === 'NO_CREDITS';
        if (isNoCredits && typeof body.creditsRemaining === 'number') {
          onCreditsChange(body.creditsRemaining);
        }
        setExportState({
          status: 'failed',
          format: 'docx',
          noCredits: isNoCredits,
          errorMessage: isNoCredits
            ? 'No downloads left: redeem a coupon'
            : body.message || `Word export failed (HTTP ${resp.status}).`,
          errorDetails: Array.isArray(body.details) ? body.details : [],
        });
        return;
      }

      const remainingHeader = resp.headers.get('X-Credits-Remaining');
      if (remainingHeader !== null && !Number.isNaN(Number(remainingHeader))) {
        onCreditsChange(Number(remainingHeader));
      }
      const creditConsumed = resp.headers.get('X-Credit-Consumed') !== 'false';
      const usedCostHeader = Number(resp.headers.get('X-Credit-Cost') || requiredCredits);
      const fileName = resp.headers.get('X-Export-Filename') || 'report.docx';

      const blob = await resp.blob();
      const nextUrl = URL.createObjectURL(blob);
      setDocxDownloadUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return nextUrl;
      });

      setExportState({
        status: 'ready',
        format: 'docx',
        signedUrl: nextUrl,
        fileName,
        creditNote: creditConsumed
          ? `Editable Word (.docx) · ${usedCostHeader} download credit${usedCostHeader === 1 ? '' : 's'} used`
          : 'Editable Word (.docx) · Free re-download (unchanged revision)',
      });

      const a = document.createElement('a');
      a.href = nextUrl;
      a.download = fileName;
      a.click();
    } catch (err) {
      setExportState({
        status: 'failed',
        format: 'docx',
        errorMessage:
          err instanceof Error ? err.message : 'Word export failed. No credits were deducted.',
        errorDetails: [],
      });
    }
  }

  const allIssues: ValidationIssue[] = [...validation.errors, ...validation.warnings];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Step 8: Review, Preview &amp; Export
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Verify formatting checks, inspect the watermarked preview, or download a clean PDF or
          editable Word (.docx) document.
        </p>
      </div>

      {/* Render engine health warning or waking-up banner */}
      {engineHealth.checking && !engineHealth.checked && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-700" />
          <span>Connecting to PDF engine (may take ~25 seconds if waking from idle)...</span>
        </div>
      )}
      {engineHealth.checked && !engineHealth.ok && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <ServerCrash className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">PDF Render Service Offline / Starting Up</p>
              <p className="mt-0.5">
                {engineHealth.message || 'The PDF engine is temporarily down. Please try again in a few seconds.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={engineHealth.checking}
            onClick={() => checkEngineHealth()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            {engineHealth.checking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Retry / Wake Engine
          </button>
        </div>
      )}

      {/* Content responsibility disclaimer */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <strong className="text-slate-800">Formatting Disclaimer:</strong> This tool formats your
        submitted content. You are responsible for reviewing the generated PDF and confirming with
        your guide/department that margins, cover details, and text meet submission requirements.
      </div>

      {/* Checklist summary */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex items-center gap-2">
          {validation.valid ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-red-600" />
          )}
          <h3 className="text-sm font-semibold text-slate-900">
            {validation.valid
              ? 'All required fields valid — ready to render PDF'
              : `${validation.errors.length} required fix(es) needed before PDF compilation`}
          </h3>
        </div>

        {allIssues.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {allIssues.map((issue, i) => (
              <div
                key={`${issue.field}-${i}`}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  issue.severity === 'error'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <span>{issue.reason}</span>
                <button
                  type="button"
                  onClick={() => onJumpToStep(issue.step)}
                  className="shrink-0 font-semibold underline hover:no-underline"
                >
                  Go to Step {issue.step}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Preview vs Clean Export cards */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-slate-900">Watermarked Draft Preview</h3>
          <p className="mt-1 text-xs text-slate-600">
            Renders an in-browser PDF with diagonal draft watermark, TOC dot leaders, and Figure
            numbering (10 previews/hour).
          </p>
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              disabled={!validation.valid || rendering}
              onClick={handleGeneratePreview}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
            >
              {rendering ? (
                <Loader2 className="h-4 w-4 animate-spin text-brand-700" />
              ) : (
                <Eye className="h-4 w-4 text-brand-700" />
              )}
              {rendering ? 'Compiling Preview...' : 'Generate Preview'}
            </button>

            {pdfUrl && (
              <a
                href={pdfUrl}
                download={`${state.meta.short_title || 'report'}-preview.pdf`}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:w-auto"
              >
                <Download className="h-3.5 w-3.5" />
                Save Draft Copy
              </a>
            )}
          </div>
          {rateInfo && <p className="mt-2 text-xs text-slate-500">{rateInfo}</p>}
        </div>

        <div className="rounded-xl border border-brand-200 bg-brand-50/30 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Clean Final Export ({requiredCredits} credit{requiredCredits === 1 ? '' : 's'} per export)
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                hasEnoughCredits
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              <CreditCard className="h-3 w-3" />
              {credits} credit{credits === 1 ? '' : 's'} left
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Uses {requiredCredits} credit{requiredCredits === 1 ? '' : 's'} per new clean export
            {requiredCredits === 2 ? ' (Final Year Project Phase-2 template)' : ''}. Re-downloading
            an unchanged build is always free.
          </p>

          {!hasEnoughCredits && exportState.status !== 'failed' && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>
                {credits === 0
                  ? 'No downloads left: redeem a coupon (unchanged re-downloads remain free).'
                  : `Need ${requiredCredits} credits to download this template (you have ${credits}): redeem a coupon.`}
              </span>
              <Link
                href="/profile"
                className="inline-flex items-center gap-1 rounded bg-amber-700 px-2.5 py-1 font-semibold text-white hover:bg-amber-800"
              >
                <Gift className="h-3 w-3" />
                Redeem Coupon
              </Link>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              disabled={!validation.valid || exportState.status === 'generating'}
              onClick={handleCleanExport}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-50 sm:w-auto"
            >
              {exportState.status === 'generating' && exportState.format !== 'docx' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {exportState.status === 'generating' && exportState.format !== 'docx'
                ? 'Preparing Clean PDF...'
                : 'Download PDF'}
            </button>

            <button
              type="button"
              disabled={!validation.valid || exportState.status === 'generating'}
              onClick={handleWordExport}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-brand-700 bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 shadow-sm hover:bg-brand-50 disabled:opacity-50 sm:w-auto"
            >
              {exportState.status === 'generating' && exportState.format === 'docx' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              {exportState.status === 'generating' && exportState.format === 'docx'
                ? 'Preparing Word (.docx)...'
                : 'Download Word (.docx)'}
            </button>

            {exportState.status === 'ready' && exportState.signedUrl && (
              <a
                href={exportState.signedUrl}
                download={exportState.fileName || (exportState.format === 'docx' ? 'report.docx' : 'report.pdf')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 sm:w-auto"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Download Ready File
              </a>
            )}

            {exportState.status === 'failed' && !exportState.noCredits && (
              <button
                type="button"
                onClick={exportState.format === 'docx' ? handleWordExport : handleCleanExport}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 sm:w-auto"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Export
              </button>
            )}
          </div>

          {exportState.status === 'ready' && (
            <div className="mt-3 min-w-0 overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900">
              <p className="break-words font-semibold">
                Ready: <span className="break-all font-mono">{exportState.fileName}</span>{' '}
                {exportState.format === 'docx'
                  ? '(editable Word .docx)'
                  : exportState.cached
                  ? '(reused unchanged build)'
                  : '(freshly compiled)'}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700">
                {exportState.format === 'docx'
                  ? 'Open in Microsoft Word to edit text, tables, and headings.'
                  : `Link expires in ${Math.round((exportState.expiresInSeconds || 300) / 60)} minutes.`}
                {exportState.creditNote ? ` • ${exportState.creditNote}` : ''}
              </p>
            </div>
          )}

          {exportState.status === 'failed' && exportState.errorMessage && (
            <div
              className={`mt-3 rounded-lg border p-3 text-xs ${
                exportState.noCredits
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{exportState.errorMessage}</p>
                {exportState.noCredits && (
                  <Link
                    href="/profile"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white hover:bg-brand-800"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    Redeem Coupon on Profile
                  </Link>
                )}
              </div>
              {exportState.errorDetails && exportState.errorDetails.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {exportState.errorDetails.map((d, idx) => (
                    <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {d.field ? <code className="font-mono font-semibold">{d.field}</code> : 'Field'}:{' '}
                        {d.reason}
                      </span>
                      {typeof d.step === 'number' && (
                        <button
                          type="button"
                          onClick={() => onJumpToStep(d.step!)}
                          className="shrink-0 font-semibold underline"
                        >
                          Fix in Step {d.step}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Preview Render Errors */}
      {renderError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <h4 className="text-sm font-bold text-red-800">Preview Error: {renderError.message}</h4>
          {renderError.details.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {renderError.details.map((d, idx) => (
                <li
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-3 py-2 text-xs text-red-800"
                >
                  <span>
                    {d.field ? <code className="font-mono font-semibold">{d.field}</code> : 'Field'}:{' '}
                    {d.reason}
                  </span>
                  {typeof d.step === 'number' && (
                    <button
                      type="button"
                      onClick={() => onJumpToStep(d.step!)}
                      className="inline-flex items-center gap-1 font-semibold text-brand-700 underline"
                    >
                      Fix in Step {d.step}
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Embedded PDF viewer */}
      {rendering && (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white">
          <Loader2 className="h-8 w-8 animate-spin text-brand-700" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            Running 2-pass XeLaTeX typography &amp; watermark pipeline...
          </p>
          <p className="mt-1 text-xs text-slate-500">This typically takes 5–12 seconds.</p>
        </div>
      )}

      {!rendering && pdfUrl && (
        <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-800 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200">
            <span>Watermarked Preview PDF</span>
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded bg-slate-700 px-2.5 py-1 font-medium text-white hover:bg-slate-600"
            >
              <ExternalLink className="h-3 w-3" />
              Open in New Tab
            </a>
          </div>
          <iframe
            title="Report PDF Preview"
            src={pdfUrl}
            className="h-[60vh] min-h-[380px] w-full bg-white sm:h-[760px]"
          />
        </div>
      )}
    </div>
  );
}
