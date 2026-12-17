'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeFigureNumbers,
  normalizeTemplateId,
  splitRichParagraphRunsIntoSegments,
} from '@/lib/reportBuilder';
import type { RichText, ValidationResult, WizardState } from '@/types/report';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  PanelRightClose,
  RefreshCw,
} from 'lucide-react';

interface SidePreviewPanelProps {
  reportId: string;
  step: number;
  state: WizardState;
  validation: ValidationResult;
  onEnsureSaved: () => Promise<boolean>;
  onJumpToStep: (step: number) => void;
  onClose: () => void;
}

interface RenderErrorDetail {
  field?: string;
  step?: number;
  reason: string;
}

function RichRuns({ runs }: { runs: RichText }) {
  return (
    <>
      {runs.map((run, idx) => {
        let content: React.ReactNode = run.text;
        if (run.underline) {
          content = <u>{content}</u>;
        }
        if (run.italic) {
          content = <em>{content}</em>;
        }
        if (run.bold) {
          content = <strong>{content}</strong>;
        }
        const style =
          typeof run.font_size === 'number' && run.font_size >= 8 && run.font_size <= 36
            ? { fontSize: `${run.font_size}pt` }
            : undefined;
        return (
          <span key={idx} style={style}>
            {content}
          </span>
        );
      })}
    </>
  );
}

function previewAlignClass(align?: string): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  if (align === 'left') return 'text-left';
  return 'text-justify';
}

export default function SidePreviewPanel({
  reportId,
  step,
  state,
  validation,
  onEnsureSaved,
  onJumpToStep,
  onClose,
}: SidePreviewPanelProps) {
  const [mode, setMode] = useState<'live' | 'pdf'>('live');
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [rateInfo, setRateInfo] = useState<string | null>(null);
  const [compileError, setCompileError] = useState<{
    message: string;
    details: RenderErrorDetail[];
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const coverRef = useRef<HTMLDivElement | null>(null);
  const frontRef = useRef<HTMLDivElement | null>(null);
  const abstractRef = useRef<HTMLDivElement | null>(null);
  const chaptersRef = useRef<HTMLDivElement | null>(null);
  const refsRef = useRef<HTMLDivElement | null>(null);

  const figureNumbers = useMemo(() => computeFigureNumbers(state.chapters), [state.chapters]);
  const templateId = normalizeTemplateId(state.meta.template);
  const isInternship = templateId === 'bgmit-internship-v1';
  const isMajor = templateId === 'vtu-major-project-v1';
  const isPhase2 = templateId === 'bgmit-final-year-phase2-v1';

  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [pdfUrl]);

  // Smoothly keep active step roughly aligned when switching steps in Instant Draft mode
  useEffect(() => {
    if (mode !== 'live') return;
    const target =
      step === 1 || step === 3
        ? coverRef.current
        : step === 2 || step === 4
        ? frontRef.current
        : step === 5
        ? abstractRef.current
        : step === 6
        ? chaptersRef.current
        : refsRef.current;

    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [step, mode]);

  async function handleCompilePdf() {
    setCompileError(null);
    setCompiling(true);
    try {
      const savedOk = await onEnsureSaved();
      if (!savedOk) {
        setCompileError({
          message: 'Could not save latest changes before compiling preview.',
          details: [],
        });
        return;
      }

      const resp = await fetch(`/api/reports/${reportId}/preview`, { method: 'POST' });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        setCompileError({
          message: body.message || `Preview failed (HTTP ${resp.status}).`,
          details: Array.isArray(body.details) ? body.details : [],
        });
        return;
      }

      const used = resp.headers.get('X-RateLimit-Used');
      const limit = resp.headers.get('X-RateLimit-Limit');
      if (used && limit) {
        setRateInfo(`Hourly preview quota: ${used} / ${limit}`);
      }

      const blob = await resp.blob();
      const nextUrl = URL.createObjectURL(blob);
      setPdfUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return nextUrl;
      });
    } catch (err) {
      setCompileError({
        message: err instanceof Error ? err.message : 'Network error compiling preview.',
        details: [],
      });
    } finally {
      setCompiling(false);
    }
  }

  return (
    <div className="flex h-[70vh] min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)]">
      {/* Side Preview Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-brand-700" />
          <span className="text-xs font-bold text-slate-900">Side Preview</span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded-md px-2 py-1 transition ${
                mode === 'live'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Instant
            </button>
            <button
              type="button"
              onClick={() => setMode('pdf')}
              className={`rounded-md px-2 py-1 transition ${
                mode === 'pdf'
                  ? 'bg-brand-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              XeLaTeX PDF
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Hide side preview"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <PanelRightClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {mode === 'live' ? (
        <>
          {/* Section jump strip */}
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-white px-3 py-1.5 text-[11px]">
            {(
              [
                ['Cover', coverRef],
                ['Front Matter', frontRef],
                ['Abstract', abstractRef],
                ['Chapters', chaptersRef],
                ['Refs', refsRef],
              ] as const
            ).map(([label, ref]) => (
              <button
                key={label}
                type="button"
                onClick={() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="rounded px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                {label}
              </button>
            ))}
          </div>

          {/* Instant Live A4 Sheets */}
          <div
            ref={scrollRef}
            className="flex-1 space-y-4 overflow-y-auto bg-slate-200/70 p-3 font-serif text-slate-900 sm:space-y-5 sm:p-4"
          >
            {/* 1. Cover Sheet */}
            <div
              ref={coverRef}
              style={{
                ...(typeof state.meta.border_width === 'number'
                  ? state.meta.border_width === 0
                    ? { border: 'none' }
                    : { borderWidth: `${Math.max(1, Math.round(state.meta.border_width))}px` }
                  : {}),
                ...(state.meta.cover_font_size
                  ? { fontSize: `${Math.round(state.meta.cover_font_size * 0.8)}px` }
                  : {}),
              }}
              className={`rounded bg-white p-4 text-center shadow-sm sm:p-6 ${
                state.meta.border_width === 0
                  ? ''
                  : isInternship || isPhase2
                  ? 'border-2 border-slate-900'
                  : isMajor
                  ? 'border-2 border-blue-900'
                  : 'border-4 border-double border-slate-800'
              }`}
            >
              <p className="text-[1.05em] font-bold uppercase tracking-wide text-red-800">
                {state.meta.university.name || 'Visvesvaraya Technological University'}
              </p>
              <p className="text-[0.95em] text-slate-600">
                {[state.meta.university.location, state.meta.university.pincode]
                  .filter(Boolean)
                  .join(', ')}
              </p>

              <div className="my-4">
                <p className={`text-[1.05em] font-bold uppercase ${isPhase2 ? 'text-slate-900' : 'text-blue-800'}`}>
                  {state.meta.department || 'Department'}
                </p>
                <p className="mt-2 text-[1em] font-semibold uppercase text-slate-700">
                  {isInternship
                    ? 'Internship Report On'
                    : `${state.meta.report_type || 'Mini-Project'} Report On`}
                </p>
                <p
                  className={`mt-1.5 text-[1.25em] font-bold ${
                    isPhase2 ? 'text-red-700' : isMajor ? 'text-blue-900' : 'text-purple-800'
                  }`}
                >
                  &ldquo;{state.meta.title.trim() || 'Untitled Report'}&rdquo;
                </p>
              </div>

              <p className="text-[0.95em] italic text-slate-600">Submitted by</p>
              <div className="mx-auto mt-1.5 max-w-xs border border-slate-300 text-[0.95em]">
                {state.team.map((m, i) => (
                  <div
                    key={m.id}
                    className={`flex justify-between px-2 py-1 ${
                      i > 0 ? 'border-t border-slate-200' : ''
                    }`}
                  >
                    <span className="font-semibold text-blue-900">{m.name || 'Student Name'}</span>
                    <span className="font-mono text-slate-700">{m.usn || 'USN'}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 text-[0.95em] text-slate-700">
                <p>
                  Under the guidance of{' '}
                  <strong className="text-slate-900">{state.guide.name || 'Guide Name'}</strong>
                </p>
                {state.meta.college.name && (
                  <p className="mt-1 font-bold text-red-800">{state.meta.college.name}</p>
                )}
                <p className="mt-1 font-semibold">{state.meta.academic_year || '2025 – 26'}</p>
              </div>
            </div>

            {/* 2. Front Matter Summary */}
            <div
              ref={frontRef}
              style={
                typeof state.meta.border_width === 'number'
                  ? state.meta.border_width === 0
                    ? undefined
                    : { borderWidth: `${Math.max(1, Math.round(state.meta.border_width))}px` }
                  : undefined
              }
              className={`space-y-4 rounded bg-white p-4 shadow-sm sm:p-6 ${
                state.meta.border_width === 0
                  ? 'border border-slate-200'
                  : 'border border-slate-300'
              }`}
            >
              <div
                style={
                  state.meta.certificate_font_size
                    ? { fontSize: `${Math.round(state.meta.certificate_font_size * 0.8)}px` }
                    : undefined
                }
              >
                <h4 className="border-b border-slate-200 pb-1 text-center text-[1.15em] font-bold uppercase tracking-wide text-red-800">
                  Certificate
                </h4>
                <p className="mt-2 text-justify text-[1em] leading-relaxed text-slate-700">
                  Certified that the {state.meta.report_type || 'Mini-Project'} work entitled{' '}
                  <strong className="text-purple-800">
                    &ldquo;{state.meta.title || 'Project Title'}&rdquo;
                  </strong>{' '}
                  has been carried out by{' '}
                  <strong>
                    {state.team.map((t) => t.name || 'Student').join(', ')}
                  </strong>{' '}
                  under the guidance of <strong>{state.guide.name || 'Guide'}</strong> during{' '}
                  <strong>{state.meta.academic_year}</strong>.
                </p>
                <div className="mt-4 flex flex-wrap justify-between gap-2 text-[0.95em] font-semibold text-slate-700">
                  <span>{state.guide.name || 'Guide'}</span>
                  <span>{state.hod.name || 'HOD'}</span>
                </div>
                {(state.meta.front_matter_date_mode === 'blank_line' ||
                  state.meta.front_matter_date_mode === 'custom' ||
                  (isInternship && state.meta.front_matter_date_mode !== 'none')) && (
                  <p className="mt-2 text-[0.9em] text-slate-700">
                    Date:{' '}
                    {state.meta.front_matter_date_mode === 'custom' ||
                    state.meta.internship?.certificate_date?.trim()
                      ? state.meta.front_matter_date?.trim() ||
                        state.meta.internship?.certificate_date?.trim() ||
                        '__________'
                      : '__________'}
                  </p>
                )}
              </div>

              <div className="border-t border-slate-200 pt-3">
                <h4 className="text-center text-xs font-bold uppercase tracking-wide text-slate-900">
                  Acknowledgement
                </h4>
                <div className="mt-2 space-y-1.5 text-justify text-[11px] leading-relaxed text-slate-700">
                  {state.acknowledgement_paragraphs.map((p, idx) => (
                    <p key={idx}>
                      <RichRuns runs={p} />
                    </p>
                  ))}
                  {state.acknowledgement_extra.map((p, idx) => (
                    <p key={`extra-${idx}`}>{p}</p>
                  ))}
                </div>
              </div>
            </div>

            {/* 3. Abstract */}
            <div ref={abstractRef} className="rounded border border-slate-300 bg-white p-6 shadow-sm">
              <h4 className="text-center text-xs font-bold uppercase tracking-wide text-slate-900">
                Abstract
              </h4>
              {state.abstract.length === 0 ? (
                <p className="mt-2 text-center text-[11px] italic text-slate-400">
                  No abstract paragraphs added yet.
                </p>
              ) : (
                <div className="mt-2 space-y-2 text-justify text-[11px] leading-relaxed text-slate-800">
                  {state.abstract.map((p, idx) => (
                    <p key={idx}>
                      <RichRuns runs={p} />
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Chapters */}
            <div ref={chaptersRef} className="space-y-4">
              {state.chapters.map((ch, chIdx) => {
                let secNum = 0;
                let subNum = 0;
                return (
                  <div
                    key={ch.id}
                    className="rounded border border-slate-300 bg-white p-6 shadow-sm"
                  >
                    <div className="border-b border-slate-200 pb-2 text-center">
                      <p className="text-[11px] font-bold text-slate-600">
                        Chapter {chIdx + 1}
                      </p>
                      <h4
                        style={
                          ch.title_font_size
                            ? { fontSize: `${Math.round(ch.title_font_size * 0.85)}px` }
                            : undefined
                        }
                        className="text-xs font-bold uppercase text-slate-900"
                      >
                        {ch.title || `Chapter ${chIdx + 1}`}
                      </h4>
                    </div>

                    <div className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-slate-800">
                      {ch.blocks.length === 0 && (
                        <p className="italic text-slate-400">No content blocks in this chapter yet.</p>
                      )}
                      {ch.blocks.map((block) => {
                        if (block.type === 'heading') {
                          let label = '';
                          if (block.numbered) {
                            if (block.level === 1) {
                              secNum += 1;
                              subNum = 0;
                              label = `${chIdx + 1}.${secNum} `;
                            } else {
                              subNum += 1;
                              label = `${chIdx + 1}.${secNum || 1}.${subNum} `;
                            }
                          }
                          return (
                            <h5
                              key={block.id}
                              style={
                                block.font_size
                                  ? { fontSize: `${Math.round(block.font_size * 0.9)}px` }
                                  : undefined
                              }
                              className={`font-bold text-slate-900 ${
                                block.level === 1 ? 'mt-2 text-xs' : 'mt-1.5 text-[11px]'
                              } ${block.italic ? 'italic' : ''} ${
                                block.underline ? 'underline' : ''
                              } ${
                                block.align === 'center'
                                  ? 'text-center'
                                  : block.align === 'right'
                                  ? 'text-right'
                                  : 'text-left'
                              }`}
                            >
                              {label}
                              {block.text || 'Untitled Heading'}
                            </h5>
                          );
                        }

                        if (block.type === 'paragraph') {
                          const segments = splitRichParagraphRunsIntoSegments(block.text);
                          const paraStyle = block.font_size
                            ? { fontSize: `${Math.round(block.font_size * 0.9)}px` }
                            : undefined;
                          const alignCls = previewAlignClass(block.align);
                          if (segments.length === 0) {
                            return (
                              <p key={block.id} style={paraStyle} className={alignCls}>
                                <RichRuns runs={block.text} />
                              </p>
                            );
                          }
                          return (
                            <div key={block.id} style={paraStyle} className="space-y-1.5">
                              {segments.map((seg, sIdx) =>
                                seg.kind === 'paragraph' ? (
                                  <p key={sIdx} className={alignCls}>
                                    <RichRuns runs={seg.text} />
                                  </p>
                                ) : seg.style === 'numbered' ? (
                                  <ol key={sIdx} className="list-decimal space-y-0.5 pl-5">
                                    {seg.items.map((item, iIdx) => (
                                      <li key={iIdx} className={alignCls}>
                                        <RichRuns runs={item} />
                                      </li>
                                    ))}
                                  </ol>
                                ) : (
                                  <ul key={sIdx} className="list-disc space-y-0.5 pl-5">
                                    {seg.items.map((item, iIdx) => (
                                      <li key={iIdx} className={alignCls}>
                                        <RichRuns runs={item} />
                                      </li>
                                    ))}
                                  </ul>
                                )
                              )}
                            </div>
                          );
                        }

                        if (block.type === 'list') {
                          const Tag = block.style === 'numbered' ? 'ol' : 'ul';
                          return (
                            <Tag
                              key={block.id}
                              style={
                                block.font_size
                                  ? { fontSize: `${Math.round(block.font_size * 0.9)}px` }
                                  : undefined
                              }
                              className={`space-y-1 pl-5 ${
                                block.style === 'numbered' ? 'list-decimal' : 'list-disc'
                              }`}
                            >
                              {block.items.map((item, idx) => (
                                <li key={idx}>
                                  <RichRuns runs={item} />
                                </li>
                              ))}
                            </Tag>
                          );
                        }

                        if (block.type === 'table') {
                          return (
                            <div key={block.id} className="my-2 overflow-x-auto">
                              {block.caption && (
                                <p className="mb-1 text-center text-[10px] font-semibold text-slate-700">
                                  {block.caption}
                                </p>
                              )}
                              <table
                                style={
                                  block.font_size
                                    ? { fontSize: `${Math.round(block.font_size * 0.9)}px` }
                                    : undefined
                                }
                                className="w-full border-collapse border border-slate-300 text-[10px]"
                              >
                                <thead>
                                  <tr className="bg-slate-100">
                                    {block.headers.map((h, i) => (
                                      <th key={i} className="border border-slate-300 px-2 py-1 text-left">
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {block.rows.map((row, rIdx) => (
                                    <tr key={rIdx}>
                                      {row.map((cell, cIdx) => (
                                        <td key={cIdx} className="border border-slate-300 px-2 py-1">
                                          <RichRuns runs={cell} />
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        }

                        if (block.type === 'figure') {
                          const figNum = figureNumbers.get(block.id) || `Fig ${chIdx + 1}.?`;
                          return (
                            <div
                              key={block.id}
                              className="my-2 rounded border border-dashed border-slate-300 bg-slate-50 p-3 text-center"
                            >
                              <FileText className="mx-auto h-5 w-5 text-slate-400" />
                              <p className="mt-1 text-[10px] font-semibold text-slate-700">
                                {figNum}: {block.caption || block.originalName || 'Figure'}
                              </p>
                            </div>
                          );
                        }

                        if (block.type === 'summary') {
                          const sumStyle = block.font_size
                            ? { fontSize: `${Math.round(block.font_size * 0.9)}px` }
                            : undefined;
                          const alignCls = previewAlignClass(block.align);
                          return (
                            <div
                              key={block.id}
                              style={sumStyle}
                              className="rounded border-l-2 border-brand-600 bg-slate-50 px-3 py-2 text-[11px]"
                            >
                              <p className="font-bold text-slate-800">Summary</p>
                              {block.text.map((p, idx) => (
                                <p key={idx} className={`mt-1 ${alignCls}`}>
                                  <RichRuns runs={p} />
                                </p>
                              ))}
                            </div>
                          );
                        }

                        return null;
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 5. References */}
            <div ref={refsRef} className="rounded border border-slate-300 bg-white p-4 shadow-sm sm:p-6">
              <h4 className="text-center text-xs font-bold uppercase tracking-wide text-slate-900">
                References
              </h4>
              {state.references.length === 0 ? (
                <p className="mt-2 text-center text-[11px] italic text-slate-400">
                  No references added yet.
                </p>
              ) : (
                <ol className="mt-2 space-y-1.5 text-[11px] text-slate-800">
                  {state.references.map((r, i) => (
                    <li key={r.id} className="break-words">
                      <span className="font-bold">[{i + 1}]</span> {r.text}
                      {r.url && (
                        <span className="ml-1 break-all font-mono text-[10px] text-blue-700">{r.url}</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </>
      ) : (
        /* Real Compiled XeLaTeX PDF Pane */
        <div className="flex flex-1 flex-col overflow-hidden p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!validation.valid || compiling}
                onClick={() => void handleCompilePdf()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
              >
                {compiling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {compiling ? 'Compiling...' : pdfUrl ? 'Refresh PDF' : 'Compile Watermarked PDF'}
              </button>
              {pdfUrl && (
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open PDF
                </a>
              )}
            </div>

            {rateInfo && <span className="text-[11px] text-slate-500">{rateInfo}</span>}
          </div>

          {!validation.valid && (
            <div className="mb-2.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {validation.errors.length} required fix(es) needed before PDF compile:
              </div>
              <button
                type="button"
                onClick={() => onJumpToStep(validation.errors[0].step)}
                className="mt-1 font-semibold underline"
              >
                Go to Step {validation.errors[0].step}: {validation.errors[0].reason}
              </button>
            </div>
          )}

          {compileError && (
            <div className="mb-2.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-800">
              <p className="font-semibold">{compileError.message}</p>
              {compileError.details.slice(0, 3).map((d, i) => (
                <p key={i} className="mt-1">
                  {d.field ? `${d.field}: ` : ''}
                  {d.reason}
                </p>
              ))}
            </div>
          )}

          {compiling ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-brand-700" />
              <p className="mt-2 text-xs font-medium text-slate-700">
                Running 2-pass XeLaTeX preview...
              </p>
            </div>
          ) : pdfUrl ? (
            <iframe
              title="Live Side PDF Preview"
              src={pdfUrl}
              className="flex-1 rounded-xl border border-slate-300 bg-white"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
              <Eye className="mb-2 h-7 w-7 text-slate-400" />
              <p className="font-medium text-slate-700">
                Click &ldquo;Compile Watermarked PDF&rdquo; above
              </p>
              <p className="mt-1">
                Renders the real PDF right alongside your editor (or switch to{' '}
                <strong>Instant</strong> for zero-quota live typing preview).
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
