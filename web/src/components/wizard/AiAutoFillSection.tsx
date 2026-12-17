'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import {
  buildAiPromptMarkdown,
  buildAiTemplateJson,
  getAiTemplateSpec,
  importAiJsonIntoWizardState,
  type AiImportStats,
} from '@/lib/aiTemplateBridge';
import type { WizardState } from '@/types/report';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileJson,
  FileText,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

interface AiAutoFillModalProps {
  open: boolean;
  onClose: () => void;
  state: WizardState;
  onApplyState: (nextState: WizardState) => void;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeBaseFileName(state: WizardState): string {
  const raw = (state.meta.short_title || state.meta.title || 'VTU-Report')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (raw || 'VTU-Report').slice(0, 48);
}

/**
 * Compact Step 1 banner giving users immediate 1-click access to download the
 * template-specific AI prompt / JSON format or upload/paste filled AI JSON.
 */
export function AiAutoFillBanner({
  state,
  onApplyState,
  onOpenModal,
}: {
  state: WizardState;
  onApplyState: (nextState: WizardState) => void;
  onOpenModal: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const spec = getAiTemplateSpec(state.meta.template);
  const baseName = sanitizeBaseFileName(state);

  function handleDownloadPrompt() {
    const md = buildAiPromptMarkdown(state);
    triggerDownload(`${baseName}_AI_Prompt.md`, md, 'text/markdown;charset=utf-8');
  }

  function handleDownloadJson() {
    const jsonObj = buildAiTemplateJson(state);
    triggerDownload(
      `${baseName}_Template.json`,
      JSON.stringify(jsonObj, null, 2),
      'application/json;charset=utf-8'
    );
  }

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(buildAiPromptMarkdown(state));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      handleDownloadPrompt();
    }
  }

  async function handleQuickFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusMsg(null);
    try {
      const text = await file.text();
      const result = importAiJsonIntoWizardState(text, state);
      onApplyState(result.state);
      const figNote =
        result.stats.skippedFigurePlaceholders > 0
          ? ` (${result.stats.skippedFigurePlaceholders} figure placeholder(s) skipped — upload real images in Step 6)`
          : '';
      setStatusMsg({
        type: 'success',
        text: `Auto-filled ${result.stats.chapters} chapters, ${result.stats.blocks} blocks, and ${result.stats.references} references from "${file.name}".${figNote}`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not import JSON file.',
      });
    }
  }

  return (
    <div className="mb-5 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/80 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600 text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-sm font-bold text-slate-900">
              AI Auto-Fill Format &amp; JSON Import
            </h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Don&apos;t start from scratch: download the pre-filled prompt &amp; word-count template
            for <strong>{spec.label}</strong>, give it with your project notes to any AI agent,
            then upload or paste the returned JSON to auto-fill all steps.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenModal}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Open AI Paste &amp; Guide
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleDownloadPrompt}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <FileText className="h-3.5 w-3.5" />
          1. Download AI Prompt + Guide (.md)
        </button>

        <button
          type="button"
          onClick={handleDownloadJson}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <FileJson className="h-3.5 w-3.5" />
          Download JSON Skeleton (.json)
        </button>

        <button
          type="button"
          onClick={handleCopyPrompt}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <ClipboardCopy className="h-3.5 w-3.5" />
          )}
          {copied ? 'Prompt Copied!' : 'Copy Prompt'}
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
        >
          <Upload className="h-3.5 w-3.5" />
          2. Upload AI JSON
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.txt,application/json,text/plain"
          onChange={handleQuickFileUpload}
          className="hidden"
        />
      </div>

      {statusMsg && (
        <div
          className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            statusMsg.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Full modal accessible from any step of the report wizard for downloading the
 * pre-filled AI format, pasting or uploading AI-returned JSON, and auto-filling
 * all steps cleanly.
 */
export default function AiAutoFillModal({
  open,
  onClose,
  state,
  onApplyState,
}: AiAutoFillModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonInput, setJsonInput] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importedSummary, setImportedSummary] = useState<{
    stats: AiImportStats;
    remainingIssues: number;
  } | null>(null);

  if (!open) return null;

  const spec = getAiTemplateSpec(state.meta.template);
  const baseName = sanitizeBaseFileName(state);

  function handleDownloadPrompt() {
    const md = buildAiPromptMarkdown(state);
    triggerDownload(`${baseName}_AI_Prompt.md`, md, 'text/markdown;charset=utf-8');
  }

  function handleDownloadTemplateJson() {
    const templateObj = buildAiTemplateJson(state);
    triggerDownload(
      `${baseName}_Template.json`,
      JSON.stringify(templateObj, null, 2),
      'application/json;charset=utf-8'
    );
  }

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(buildAiPromptMarkdown(state));
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      handleDownloadPrompt();
    }
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setImportedSummary(null);
    try {
      const content = await file.text();
      setJsonInput(content);
      const res = importAiJsonIntoWizardState(content, state);
      onApplyState(res.state);
      setImportedSummary({
        stats: res.stats,
        remainingIssues: res.validation.errors.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed reading JSON file.');
    }
  }

  function handleApplyPastedJson() {
    setError(null);
    setImportedSummary(null);
    try {
      const res = importAiJsonIntoWizardState(jsonInput, state);
      onApplyState(res.state);
      setImportedSummary({
        stats: res.stats,
        remainingIssues: res.validation.errors.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-autofill-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 id="ai-autofill-title" className="text-base font-bold text-slate-900">
                AI Prompt Template &amp; JSON Auto-Fill
              </h2>
              <p className="text-xs text-slate-600">
                Active template: <strong>{spec.label}</strong> ({spec.templateId})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            aria-label="Close AI Auto-Fill dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Step 1: Download / Copy */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
              Step 1 — Download or Copy Pre-Filled AI Format
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">
              Includes your pre-filled report details ({state.meta.title || 'Project Title'}, team,
              guide, college), exact chapter checklist ({spec.recommendedChapters.length} sections),
              and word-count targets (Abstract: {spec.abstractWordGuide}).
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadPrompt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download AI Prompt + Format (.md)
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplateJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileJson className="h-3.5 w-3.5" />
                Download JSON Skeleton (.json)
              </button>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedPrompt ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <ClipboardCopy className="h-3.5 w-3.5" />
                )}
                {copiedPrompt ? 'Copied to Clipboard!' : 'Copy Full Prompt'}
              </button>
            </div>
          </div>

          {/* Expected chapters preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-800">
              Required Sections Included in This Template ({spec.recommendedChapters.length} chapters):
            </p>
            <div className="mt-2 grid gap-1.5 text-[11px] text-slate-600 sm:grid-cols-2">
              {spec.recommendedChapters.map((ch, idx) => (
                <div key={ch.title} className="truncate">
                  <span className="font-semibold text-slate-800">{idx + 1}. {ch.title}:</span>{' '}
                  {ch.focus}
                </div>
              ))}
            </div>
          </div>

          {/* Step 2: Upload / Paste AI JSON */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Step 2 — Upload `.json` File or Paste AI Output
              </h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload .json File
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt,application/json,text/plain"
                onChange={handleFileSelect}
                className="hidden"
              />
            </div>

            <textarea
              rows={9}
              value={jsonInput}
              onChange={(e) => {
                setJsonInput(e.target.value);
                setError(null);
              }}
              placeholder='Paste the AI JSON response here (you can include ```json ... ``` fences — they are stripped automatically)...'
              className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Your existing uploaded logos and figures are preserved automatically. Importing fills
              Project Details, Team, Faculty, Abstract, Chapters, and References, then autosaves.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {importedSummary && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Report Auto-Filled Successfully!
              </div>
              <p className="mt-1">
                Imported <strong>{importedSummary.stats.chapters}</strong> chapter(s),{' '}
                <strong>{importedSummary.stats.blocks}</strong> content block(s),{' '}
                <strong>{importedSummary.stats.teamMembers}</strong> team member(s), and{' '}
                <strong>{importedSummary.stats.references}</strong> reference(s).
                {importedSummary.stats.skippedFigurePlaceholders > 0 &&
                  ` Skipped ${importedSummary.stats.skippedFigurePlaceholders} dummy figure path(s) — upload real PNG/JPG images in Step 6.`}
                {importedSummary.remainingIssues > 0 &&
                  ` (${importedSummary.remainingIssues} validation item(s) still need review — check highlighted steps.)`}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {importedSummary ? 'Done & Review Steps' : 'Close'}
          </button>
          <button
            type="button"
            disabled={!jsonInput.trim()}
            onClick={handleApplyPastedJson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Apply Pasted JSON to Report
          </button>
        </div>
      </div>
    </div>
  );
}
