'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import {
  buildReportJson,
  hydrateWizardState,
  normalizeTemplateId,
  validateWizardState,
} from '@/lib/reportBuilder';
import StepsFrontMatter from '@/components/wizard/StepsFrontMatter';
import StepChapters from '@/components/wizard/StepChapters';
import StepReferencesAndReview from '@/components/wizard/StepReferencesAndReview';
import SidePreviewPanel from '@/components/wizard/SidePreviewPanel';
import AiAutoFillModal from '@/components/wizard/AiAutoFillSection';
import FeedbackModal from '@/components/FeedbackModal';
import LegalFooter from '@/components/LegalFooter';
import type { ReportRecord, WizardState } from '@/types/report';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Sparkles,
  User,
} from 'lucide-react';

const WIZARD_STEPS = [
  { id: 1, label: 'Project Details' },
  { id: 2, label: 'Team & Faculty' },
  { id: 3, label: 'Logos' },
  { id: 4, label: 'Ack & Declaration' },
  { id: 5, label: 'Abstract' },
  { id: 6, label: 'Chapters' },
  { id: 7, label: 'References' },
  { id: 8, label: 'Review & Preview' },
];

export default function ReportWizard({
  initialReport,
  initialCredits = 0,
}: {
  initialReport: ReportRecord;
  initialCredits?: number;
}) {
  const [step, setStep] = useState(1);
  const [showSidePreview, setShowSidePreview] = useState(false);
  const [showAiAutoFill, setShowAiAutoFill] = useState(false);
  const [credits, setCredits] = useState<number>(initialCredits);
  const [state, setState] = useState<WizardState>(() =>
    hydrateWizardState(initialReport.wizard_state, initialReport.title)
  );
  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string>(initialReport.updated_at);

  const isFirstRender = useRef(true);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  useEffect(() => {
    // Silently warm up free-tier PDF render service when opening the editor
    fetch('/api/health').catch(() => {});
  }, []);

  const validation = useMemo(() => validateWizardState(state), [state]);

  const stepIssueCounts = useMemo(() => {
    const map = new Map<number, { errors: number; warnings: number }>();
    for (const err of validation.errors) {
      const cur = map.get(err.step) || { errors: 0, warnings: 0 };
      cur.errors += 1;
      map.set(err.step, cur);
    }
    for (const warn of validation.warnings) {
      const cur = map.get(warn.step) || { errors: 0, warnings: 0 };
      cur.warnings += 1;
      map.set(warn.step, cur);
    }
    return map;
  }, [validation]);

  const persistToSupabase = useCallback(
    async (snapshot: WizardState): Promise<boolean> => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const supabase = createClient();
        const reportJson = buildReportJson(snapshot);
        const { error } = await supabase
          .from('reports')
          .update({
            title: snapshot.meta.title.trim() || 'Untitled Mini-Project Report',
            template_id: normalizeTemplateId(snapshot.meta.template),
            wizard_state: snapshot,
            report_json: reportJson,
          })
          .eq('id', initialReport.id);

        if (error) throw error;
        setSaveStatus('saved');
        setLastSavedAt(new Date().toISOString());
        return true;
      } catch (err) {
        setSaveStatus('error');
        setSaveError(err instanceof Error ? err.message : 'Autosave failed.');
        return false;
      }
    },
    [initialReport.id]
  );

  // Debounced autosave every 2 seconds after edits
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    setSaveStatus('dirty');
    const timer = setTimeout(() => {
      void persistToSupabase(latestStateRef.current);
    }, 2000);

    return () => clearTimeout(timer);
  }, [state, persistToSupabase]);

  const handleStateChange = useCallback(
    (updater: (prev: WizardState) => WizardState) => {
      setState((prev) => updater(prev));
    },
    []
  );

  const currentStepIssues = useMemo(
    () =>
      [...validation.errors, ...validation.warnings].filter(
        (issue) => issue.step === step
      ),
    [validation, step]
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-14">
      {/* Top bar (sticky on sm+ so mobile forms keep full viewport height) */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur sm:sticky sm:top-0 sm:z-20">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <Link
              href="/dashboard"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900 sm:max-w-md">
                {state.meta.title.trim() || 'Untitled Mini-Project Report'}
              </p>
              <p className="text-[11px] text-slate-500" suppressHydrationWarning>
                {lastSavedAt
                  ? `Last saved ${new Date(lastSavedAt).toLocaleTimeString()}`
                  : 'Autosave enabled'}
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end sm:gap-2.5">
            <div className="flex items-center gap-1.5 text-xs">
              {saveStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
                  Saving...
                </span>
              )}
              {saveStatus === 'dirty' && (
                <span className="text-amber-600">Unsaved...</span>
              )}
              {saveStatus === 'saved' && (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}
              {saveStatus === 'error' && (
                <span className="inline-flex items-center gap-1 text-red-600">
                  <AlertCircle className="h-3.5 w-3.5" />
                  {saveError || 'Save failed'}
                </span>
              )}
            </div>

            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
              title="Download credits & coupons"
            >
              <CreditCard className="h-3.5 w-3.5" />
              {credits} credits
            </Link>

            <Link
              href="/profile"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <User className="h-3.5 w-3.5" />
              Profile
            </Link>

            <button
              type="button"
              onClick={() => setShowAiAutoFill(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
              title="Download AI prompt template or upload filled JSON"
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Auto-Fill
            </button>

            <button
              type="button"
              onClick={() => setShowSidePreview((v) => !v)}
              aria-pressed={showSidePreview}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                showSidePreview
                  ? 'border-brand-700 bg-brand-700 text-white hover:bg-brand-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Toggle side preview panel"
            >
              {showSidePreview ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Side Preview:</span>{' '}
              {showSidePreview ? 'Preview On' : 'Preview'}
            </button>

            <FeedbackModal
              reportId={initialReport.id}
              templateId={normalizeTemplateId(state.meta.template)}
              buttonLabel="Issue?"
            />

            <button
              type="button"
              onClick={() => void persistToSupabase(state)}
              disabled={saveStatus === 'saving'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>
      </header>

      <div
        className={`mx-auto mt-4 grid grid-cols-1 gap-4 px-3 sm:mt-6 sm:gap-6 sm:px-6 lg:grid-cols-12 ${
          showSidePreview ? 'max-w-[1600px]' : 'max-w-7xl'
        }`}
      >
        {/* Step Navigation (horizontal swipe strip on mobile, sticky sidebar on desktop) */}
        <aside className={`min-w-0 ${showSidePreview ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <nav className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-20 lg:flex-col lg:gap-0 lg:space-y-1 lg:overflow-x-visible lg:p-3">
            {WIZARD_STEPS.map((item) => {
              const counts = stepIssueCounts.get(item.id);
              const isActive = step === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-xs transition sm:text-sm lg:w-full lg:py-2.5 ${
                    isActive
                      ? 'bg-brand-700 font-semibold text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.id}
                    </span>
                    {item.label}
                  </span>
                  {counts && counts.errors > 0 ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive
                          ? 'bg-red-200 text-red-900'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {counts.errors}
                    </span>
                  ) : counts && counts.warnings > 0 ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive
                          ? 'bg-amber-200 text-amber-900'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      !
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Step Content Card */}
        <section className={`min-w-0 ${showSidePreview ? 'lg:col-span-5' : 'lg:col-span-9'}`}>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 lg:p-7">
            {step >= 1 && step <= 5 && (
              <StepsFrontMatter
                step={step}
                reportId={initialReport.id}
                state={state}
                onChange={handleStateChange}
                issues={currentStepIssues}
                onOpenAiAutoFill={() => setShowAiAutoFill(true)}
              />
            )}

            {step === 6 && (
              <StepChapters
                reportId={initialReport.id}
                state={state}
                onChange={handleStateChange}
                issues={currentStepIssues}
              />
            )}

            {(step === 7 || step === 8) && (
              <StepReferencesAndReview
                step={step}
                reportId={initialReport.id}
                reportStatus={initialReport.status}
                entitlements={initialReport.entitlements}
                credits={credits}
                onCreditsChange={setCredits}
                state={state}
                onChange={handleStateChange}
                validation={validation}
                onJumpToStep={(target) => setStep(target)}
                onEnsureSaved={() => persistToSupabase(latestStateRef.current)}
              />
            )}

            {/* Step footer controls */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-5">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              <span className="text-xs text-slate-500">
                Step {step} of {WIZARD_STEPS.length}
              </span>

              {step < 8 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(8, s + 1))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Back to Step 1
                </button>
              )}
            </div>
          </div>
        </section>

        {showSidePreview && (
          <aside className="lg:col-span-5">
            <SidePreviewPanel
              reportId={initialReport.id}
              step={step}
              state={state}
              validation={validation}
              onEnsureSaved={() => persistToSupabase(latestStateRef.current)}
              onJumpToStep={(target) => setStep(target)}
              onClose={() => setShowSidePreview(false)}
            />
          </aside>
        )}
      </div>
      <AiAutoFillModal
        open={showAiAutoFill}
        onClose={() => setShowAiAutoFill(false)}
        state={state}
        onApplyState={(nextState) => setState(nextState)}
      />
      <LegalFooter />
    </div>
  );
}
