'use client';

import { useState } from 'react';
import RichTextEditor from '@/components/RichTextEditor';
import ImageUploadField from '@/components/ImageUploadField';
import { AiAutoFillBanner } from '@/components/wizard/AiAutoFillSection';
import {
  AVAILABLE_TEMPLATES,
  BUNDLED_COLLEGE_LOGO,
  BUNDLED_UNIVERSITY_LOGO,
  buildAutoAcknowledgement,
  buildAutoDeclaration,
  makeId,
  transformTextCase,
} from '@/lib/reportBuilder';
import type { RichText, ValidationIssue, WizardState } from '@/types/report';
import { AlertTriangle, Plus, RotateCcw, Trash2 } from 'lucide-react';

interface StepProps {
  step: number;
  reportId: string;
  state: WizardState;
  onChange: (updater: (prev: WizardState) => WizardState) => void;
  issues: ValidationIssue[];
  onOpenAiAutoFill?: () => void;
}

function StepAlerts({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <div className="mb-5 space-y-2">
      {issues.map((item, idx) => (
        <div
          key={`${item.field}-${idx}`}
          className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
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
  );
}

export default function StepsFrontMatter({
  step,
  reportId,
  state,
  onChange,
  issues,
  onOpenAiAutoFill,
}: StepProps) {
  const [ackResetKey, setAckResetKey] = useState(0);
  const [declResetKey, setDeclResetKey] = useState(0);

  if (step === 1) {
    return (
      <div>
        <h2 className="text-lg font-bold text-slate-900">Step 1: Project Details</h2>
        <p className="mt-1 text-sm text-slate-600">
          Used across your cover page, running header, certificate, and page footers.
        </p>

        <div className="mt-4">
          <StepAlerts issues={issues} />
        </div>

        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
          <strong className="text-slate-800">Disclaimer:</strong> This tool formats your own
          entered text and images. You are responsible for report content and confirming format
          compliance with your college department.
        </div>

        <AiAutoFillBanner
          state={state}
          onApplyState={(nextState) => onChange(() => nextState)}
          onOpenModal={() => onOpenAiAutoFill?.()}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Report Template
            </label>
            <select
              value={state.meta.template}
              onChange={(e) => {
                const chosen = AVAILABLE_TEMPLATES.find((t) => t.id === e.target.value);
                onChange((prev) => ({
                  ...prev,
                  meta: {
                    ...prev.meta,
                    template: e.target.value,
                    report_type: chosen ? chosen.defaultReportType : prev.meta.report_type,
                  },
                }));
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {AVAILABLE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.id})
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              {AVAILABLE_TEMPLATES.find((t) => t.id === state.meta.template)?.description}
            </p>
            {state.meta.template === 'bgmit-final-year-phase2-v1' && (
              <div className="mt-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs text-purple-900">
                <strong>Final Year Project Phase-2 Template:</strong> Clean PDF or Word exports for
                this template use <strong>2 credits</strong> per new revision (watermarked previews
                and unchanged re-downloads stay free).
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-medium text-slate-700">
                Full Project Title *
              </label>
              <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700">
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, title: transformTextCase(prev.meta.title, 'upper') },
                    }))
                  }
                  className="px-2 py-1 hover:bg-slate-100"
                >
                  AA
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, title: transformTextCase(prev.meta.title, 'lower') },
                    }))
                  }
                  className="border-l border-slate-200 px-2 py-1 hover:bg-slate-100"
                >
                  aa
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, title: transformTextCase(prev.meta.title, 'title') },
                    }))
                  }
                  className="border-l border-slate-200 px-2 py-1 hover:bg-slate-100"
                >
                  Aa
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={state.meta.title}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, title: e.target.value },
                }))
              }
              placeholder="e.g. DISH CENTRIC PRICE COMPARISON AND ORDERING PLATFORM"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            <p className="mt-1 text-xs text-slate-500">
              {state.meta.title.length}/240 chars (recommended under 130 for cover fit)
            </p>
          </div>

          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-medium text-slate-700">
                Short Title (Running Header) *
              </label>
              <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700">
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      meta: {
                        ...prev.meta,
                        short_title: transformTextCase(prev.meta.short_title, 'upper'),
                      },
                    }))
                  }
                  className="px-2 py-1 hover:bg-slate-100"
                >
                  AA
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      meta: {
                        ...prev.meta,
                        short_title: transformTextCase(prev.meta.short_title, 'lower'),
                      },
                    }))
                  }
                  className="border-l border-slate-200 px-2 py-1 hover:bg-slate-100"
                >
                  aa
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      meta: {
                        ...prev.meta,
                        short_title: transformTextCase(prev.meta.short_title, 'title'),
                      },
                    }))
                  }
                  className="border-l border-slate-200 px-2 py-1 hover:bg-slate-100"
                >
                  Aa
                </button>
              </div>
            </div>
            <input
              type="text"
              value={state.meta.short_title}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, short_title: e.target.value },
                }))
              }
              placeholder="e.g. DISH CENTRIC PRICE COMPARISON"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            <p className="mt-1 text-xs text-slate-500">
              {state.meta.short_title.length}/90 chars (rendered uppercase in Chapter 1+ headers)
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Department *</label>
            <input
              type="text"
              value={state.meta.department}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: {
                    ...prev.meta,
                    department: e.target.value,
                    department_short: `Dept of ${e.target.value}`,
                  },
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Academic Year *</label>
            <input
              type="text"
              value={state.meta.academic_year}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, academic_year: e.target.value },
                }))
              }
              placeholder="2025-2026"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Degree *</label>
            <input
              type="text"
              value={state.meta.degree}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, degree: e.target.value },
                }))
              }
              placeholder="Bachelor of Engineering"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">Report Type</label>
              <input
                type="text"
                value={state.meta.report_type}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, report_type: e.target.value },
                  }))
                }
                placeholder="Mini-Project"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Semester</label>
              <input
                type="text"
                value={state.meta.semester}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, semester: e.target.value },
                  }))
                }
                placeholder="V"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">University *</label>
            <input
              type="text"
              value={state.meta.university.name}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: {
                    ...prev.meta,
                    university: { ...prev.meta.university, name: e.target.value },
                  },
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">City</label>
              <input
                type="text"
                value={state.meta.university.location}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    meta: {
                      ...prev.meta,
                      university: { ...prev.meta.university, location: e.target.value },
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Pincode</label>
              <input
                type="text"
                value={state.meta.university.pincode}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    meta: {
                      ...prev.meta,
                      university: { ...prev.meta.university, pincode: e.target.value },
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">College Name *</label>
            <input
              type="text"
              value={state.meta.college.name}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: {
                    ...prev.meta,
                    college: { ...prev.meta.college, name: e.target.value },
                  },
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Society / Trust</label>
            <input
              type="text"
              value={state.meta.college.society}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  meta: {
                    ...prev.meta,
                    college: { ...prev.meta.college, society: e.target.value },
                  },
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">College Short Name</label>
              <input
                type="text"
                value={state.meta.college.short_name}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    meta: {
                      ...prev.meta,
                      college: { ...prev.meta.college, short_name: e.target.value },
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">College City & Pin</label>
              <input
                type="text"
                value={state.meta.college.location}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    meta: {
                      ...prev.meta,
                      college: { ...prev.meta.college, location: e.target.value },
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {state.meta.template === 'bgmit-internship-v1' && (
            <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 sm:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Internship Certificate &amp; Organization Details
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Used to populate the BGMIT Internship Certificate and Acknowledgement pages.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Company / Organization
                  </label>
                  <input
                    type="text"
                    value={state.meta.internship?.organization || ''}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          internship: {
                            ...(prev.meta.internship || {
                              organization: '',
                              industry_supervisor: '',
                              industry_supervisor_role: '',
                              internship_coordinator: '',
                              certificate_date: '',
                              university_address: '',
                            }),
                            organization: e.target.value,
                          },
                        },
                      }))
                    }
                    placeholder="e.g. Edutainer"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Industry Supervisor Name
                  </label>
                  <input
                    type="text"
                    value={state.meta.internship?.industry_supervisor || ''}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          internship: {
                            ...(prev.meta.internship!),
                            industry_supervisor: e.target.value,
                          },
                        },
                      }))
                    }
                    placeholder="e.g. Mr. Bunty Deb"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Industry Supervisor Role
                  </label>
                  <input
                    type="text"
                    value={state.meta.internship?.industry_supervisor_role || ''}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          internship: {
                            ...(prev.meta.internship!),
                            industry_supervisor_role: e.target.value,
                          },
                        },
                      }))
                    }
                    placeholder="e.g. Program Coordinator"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Internship Coordinator (Faculty)
                  </label>
                  <input
                    type="text"
                    value={state.meta.internship?.internship_coordinator || ''}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          internship: {
                            ...(prev.meta.internship!),
                            internship_coordinator: e.target.value,
                          },
                        },
                      }))
                    }
                    placeholder="e.g. Prof. Manjunath S. Gabasavalagi"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Certificate Date (leave blank for signature line)
                  </label>
                  <input
                    type="text"
                    value={state.meta.internship?.certificate_date || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          front_matter_date: val,
                          front_matter_date_mode: val.trim()
                            ? 'custom'
                            : prev.meta.front_matter_date_mode === 'none'
                            ? 'none'
                            : 'blank_line',
                          internship: {
                            ...(prev.meta.internship!),
                            certificate_date: val,
                          },
                        },
                      }));
                    }}
                    placeholder="DD/MM/YYYY (no auto date)"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    University Address (Certificate)
                  </label>
                  <input
                    type="text"
                    value={state.meta.internship?.university_address || ''}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          internship: {
                            ...(prev.meta.internship!),
                            university_address: e.target.value,
                          },
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Cover (Page 1), Certificate (Page 2), Border & Date Options */}
          <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Page 1 &amp; Page 2 Styling, Border Width &amp; Front-Matter Date
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Customize Cover Page (Page 1) &amp; Certificate Page (Page 2) font sizes, page border
              thickness, and manual date display for pages before Chapter 1 (no auto date is added).
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Page 1 (Cover Page) Font Size
                </label>
                <select
                  value={state.meta.cover_font_size ?? ''}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : undefined;
                    onChange((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, cover_font_size: val },
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="">Default (Large Cover Preset)</option>
                  <option value={13}>13 pt</option>
                  <option value={14}>14 pt</option>
                  <option value={15}>15 pt</option>
                  <option value={16}>16 pt (Big)</option>
                  <option value={18}>18 pt (Extra Big)</option>
                  <option value={20}>20 pt (Huge)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Page 2 (Certificate Page) Font Size
                </label>
                <select
                  value={state.meta.certificate_font_size ?? ''}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : undefined;
                    onChange((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, certificate_font_size: val },
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="">Default (Large Certificate Preset)</option>
                  <option value={12}>12 pt</option>
                  <option value={13}>13 pt</option>
                  <option value={14}>14 pt (Big)</option>
                  <option value={15}>15 pt</option>
                  <option value={16}>16 pt (Extra Big)</option>
                  <option value={18}>18 pt (Huge)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Page Border Size (Pages before Chapter 1)
                </label>
                <select
                  value={state.meta.border_width ?? ''}
                  onChange={(e) => {
                    const val = e.target.value !== '' ? Number(e.target.value) : undefined;
                    onChange((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, border_width: val },
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="">Default Template Border</option>
                  <option value={0}>No Border (0 pt)</option>
                  <option value={0.8}>Thin (0.8 pt)</option>
                  <option value={1.5}>Medium (1.5 pt)</option>
                  <option value={2.5}>Thick (2.5 pt)</option>
                  <option value={4}>Extra Thick (4 pt)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Front-Matter Date Option (No Auto Date)
                </label>
                <select
                  value={
                    state.meta.front_matter_date_mode ||
                    (state.meta.template === 'bgmit-internship-v1'
                      ? state.meta.internship?.certificate_date?.trim()
                        ? 'custom'
                        : 'blank_line'
                      : 'none')
                  }
                  onChange={(e) => {
                    const mode = e.target.value as 'none' | 'blank_line' | 'custom';
                    onChange((prev) => ({
                      ...prev,
                      meta: {
                        ...prev.meta,
                        front_matter_date_mode: mode,
                        ...(mode !== 'custom' && prev.meta.internship
                          ? {
                              internship: {
                                ...prev.meta.internship,
                                certificate_date: '',
                              },
                            }
                          : {}),
                      },
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="none">No Date Shown</option>
                  <option value="blank_line">Blank Signature Line (Date: ______)</option>
                  <option value="custom">Custom Manual Date</option>
                </select>
              </div>

              {(state.meta.front_matter_date_mode === 'custom' ||
                (state.meta.template === 'bgmit-internship-v1' &&
                  !state.meta.front_matter_date_mode &&
                  Boolean(state.meta.internship?.certificate_date?.trim()))) && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Custom Date Text (shown on Certificate / Front Matter — leave blank to keep empty)
                  </label>
                  <input
                    type="text"
                    value={
                      state.meta.front_matter_date ??
                      state.meta.internship?.certificate_date ??
                      ''
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange((prev) => ({
                        ...prev,
                        meta: {
                          ...prev.meta,
                          front_matter_date_mode: 'custom',
                          front_matter_date: val,
                          ...(prev.meta.internship
                            ? {
                                internship: {
                                  ...prev.meta.internship,
                                  certificate_date: val,
                                },
                              }
                            : {}),
                        },
                      }));
                    }}
                    placeholder="e.g. 17 December 2026"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 2) {
    return (
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Step 2: Team Members, Guide, HOD &amp; Principal
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Add 1 to 6 students with their USNs and enter the faculty signatories.
        </p>

        <div className="mt-4">
          <StepAlerts issues={issues} />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Team Members ({state.team.length}/6)
            </h3>
            <button
              type="button"
              disabled={state.team.length >= 6}
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  team: [
                    ...prev.team,
                    { id: makeId('mem'), name: '', usn: '' },
                  ],
                }))
              }
              className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Member
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {state.team.map((member, idx) => (
              <div key={member.id} className="grid items-center gap-2.5 sm:grid-cols-12">
                <span className="text-xs font-medium text-slate-500 sm:col-span-1">
                  #{idx + 1}
                </span>
                <input
                  type="text"
                  value={member.name}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      team: prev.team.map((m) =>
                        m.id === member.id ? { ...m, name: e.target.value } : m
                      ),
                    }))
                  }
                  placeholder="Mr. / Ms. FULL NAME"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-6"
                />
                <input
                  type="text"
                  value={member.usn}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      team: prev.team.map((m) =>
                        m.id === member.id ? { ...m, usn: e.target.value.toUpperCase() } : m
                      ),
                    }))
                  }
                  placeholder="2LB23CS001"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase sm:col-span-4"
                />
                <button
                  type="button"
                  disabled={state.team.length <= 1}
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      team: prev.team.filter((m) => m.id !== member.id),
                    }))
                  }
                  title="Remove member"
                  className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-red-600 hover:bg-red-50 disabled:opacity-40 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Project Guide</h3>
            <div className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Name *</label>
                <input
                  type="text"
                  value={state.guide.name}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      guide: { ...prev.guide, name: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Designation *</label>
                <input
                  type="text"
                  value={state.guide.designation}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      guide: { ...prev.guide, designation: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Pronoun</label>
                <select
                  value={state.guide.pronoun || 'his'}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      guide: { ...prev.guide, pronoun: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="his">his</option>
                  <option value="her">her</option>
                  <option value="their">their</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Head of Department (HOD)</h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={state.hod.name}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      hod: { ...prev.hod, name: e.target.value },
                    }))
                  }
                  placeholder="Prof. HOD Name"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:col-span-2"
                />
                <select
                  value={state.hod.pronoun || 'his'}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      hod: { ...prev.hod, pronoun: e.target.value },
                    }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="his">his</option>
                  <option value="her">her</option>
                  <option value="their">their</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Principal</h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={state.principal.name}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      principal: { ...prev.principal, name: e.target.value },
                    }))
                  }
                  placeholder="Dr. Principal Name"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:col-span-2"
                />
                <select
                  value={state.principal.pronoun || 'his'}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      principal: { ...prev.principal, pronoun: e.target.value },
                    }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="his">his</option>
                  <option value="her">her</option>
                  <option value="their">their</option>
                </select>
              </div>
            </div>

            {state.meta.template === 'bgmit-final-year-phase2-v1' && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Project Coordinator (Certificate of Approval)
                </h3>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={state.coordinator?.name || ''}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        coordinator: {
                          name: e.target.value,
                          designation: prev.coordinator?.designation || 'Project Coordinator',
                          pronoun: prev.coordinator?.pronoun || 'his',
                        },
                      }))
                    }
                    placeholder="Prof. Project Coordinator"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={state.coordinator?.designation || 'Project Coordinator'}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        coordinator: {
                          name: prev.coordinator?.name || '',
                          designation: e.target.value,
                          pronoun: prev.coordinator?.pronoun || 'his',
                        },
                      }))
                    }
                    placeholder="Project Coordinator"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (step === 3) {
    return (
      <div>
        <h2 className="text-lg font-bold text-slate-900">Step 3: University &amp; College Logos</h2>
        <p className="mt-1 text-sm text-slate-600">
          Bundled VTU and BGMIT Mudhol logos are pre-selected by default. You can upload custom
          PNG/JPG crests at any time.
        </p>

        <div className="mt-4">
          <StepAlerts issues={issues} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <ImageUploadField
            reportId={reportId}
            kind="university_logo"
            label="University Logo"
            helperText="Displayed centered below the university heading on the cover page."
            value={state.meta.logos.university}
            defaultBundledPath={BUNDLED_UNIVERSITY_LOGO}
            onChange={(nextPath) =>
              onChange((prev) => ({
                ...prev,
                meta: {
                  ...prev.meta,
                  logos: { ...prev.meta.logos, university: nextPath },
                },
              }))
            }
          />
          <ImageUploadField
            reportId={reportId}
            kind="college_logo"
            label="College Crest / Emblem"
            helperText="Used on both the Cover Page and Certificate Page."
            value={state.meta.logos.college}
            defaultBundledPath={BUNDLED_COLLEGE_LOGO}
            onChange={(nextPath) =>
              onChange((prev) => ({
                ...prev,
                meta: {
                  ...prev.meta,
                  logos: { ...prev.meta.logos, college: nextPath },
                },
              }))
            }
          />
        </div>
      </div>
    );
  }

  if (step === 4) {
    const displayedAck = state.acknowledgement_custom_mode
      ? state.acknowledgement_paragraphs
      : buildAutoAcknowledgement(state);
    const displayedDecl = state.declaration_custom_mode
      ? state.declaration_text
      : buildAutoDeclaration(state);

    const updateAckParagraph = (idx: number, nextRuns: RichText) => {
      onChange((prev) => {
        const currentList = prev.acknowledgement_custom_mode
          ? [...prev.acknowledgement_paragraphs]
          : buildAutoAcknowledgement(prev);
        currentList[idx] = nextRuns;
        return {
          ...prev,
          acknowledgement_custom_mode: true,
          acknowledgement_paragraphs: currentList,
        };
      });
    };

    const removeAckParagraph = (idx: number) => {
      onChange((prev) => {
        const currentList = prev.acknowledgement_custom_mode
          ? [...prev.acknowledgement_paragraphs]
          : buildAutoAcknowledgement(prev);
        if (currentList.length <= 1) return prev;
        return {
          ...prev,
          acknowledgement_custom_mode: true,
          acknowledgement_paragraphs: currentList.filter((_, i) => i !== idx),
        };
      });
      setAckResetKey((k) => k + 1);
    };

    return (
      <div className="space-y-8">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Step 4: Acknowledgement &amp; Declaration
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Auto-populated from your Guide, HOD, Principal, and Team details. Edit any paragraph
            freely with bold or italic emphasis.
          </p>
        </div>

        <StepAlerts issues={issues} />

        {/* Acknowledgement section */}
        <section className="rounded-xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Acknowledgement</h3>
              <p className="text-xs text-slate-500">
                {state.acknowledgement_custom_mode
                  ? 'Custom edited text'
                  : 'Live auto-generated from Step 1 & Step 2'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {state.acknowledgement_custom_mode && (
                <button
                  type="button"
                  onClick={() => {
                    onChange((prev) => ({
                      ...prev,
                      acknowledgement_custom_mode: false,
                      acknowledgement_paragraphs: buildAutoAcknowledgement(prev),
                    }));
                    setAckResetKey((k) => k + 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Auto-Generated
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onChange((prev) => {
                    const current = prev.acknowledgement_custom_mode
                      ? prev.acknowledgement_paragraphs
                      : buildAutoAcknowledgement(prev);
                    return {
                      ...prev,
                      acknowledgement_custom_mode: true,
                      acknowledgement_paragraphs: [
                        ...current,
                        [{ text: 'Additional acknowledgement note...' }],
                      ],
                    };
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Paragraph
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {displayedAck.map((para, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <div className="flex-1">
                  <RichTextEditor
                    value={para}
                    externalVersion={ackResetKey}
                    onChange={(next) => updateAckParagraph(idx, next)}
                  />
                </div>
                <button
                  type="button"
                  disabled={displayedAck.length <= 1}
                  onClick={() => removeAckParagraph(idx)}
                  className="mt-1 rounded-lg border border-slate-200 p-2 text-red-600 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Declaration section */}
        <section className="rounded-xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Declaration</h3>
              <p className="text-xs text-slate-500">
                {state.declaration_custom_mode
                  ? 'Custom edited declaration'
                  : 'Live auto-generated statement above the student signature table'}
              </p>
            </div>
            {state.declaration_custom_mode && (
              <button
                type="button"
                onClick={() => {
                  onChange((prev) => ({
                    ...prev,
                    declaration_custom_mode: false,
                    declaration_text: buildAutoDeclaration(prev),
                  }));
                  setDeclResetKey((k) => k + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to Auto-Generated
              </button>
            )}
          </div>

          <div className="mt-4">
            <RichTextEditor
              value={displayedDecl}
              externalVersion={declResetKey}
              onChange={(next) =>
                onChange((prev) => ({
                  ...prev,
                  declaration_custom_mode: true,
                  declaration_text: next,
                }))
              }
            />
          </div>
        </section>
      </div>
    );
  }

  // Step 5: Abstract
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Step 5: Abstract</h2>
          <p className="mt-1 text-sm text-slate-600">
            Write a clear executive summary of the problem, methodology, tech stack, and outcomes.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onChange((prev) => ({
              ...prev,
              abstract: [...prev.abstract, [{ text: '' }]],
            }))
          }
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Paragraph
        </button>
      </div>

      <div className="mt-4">
        <StepAlerts issues={issues} />
      </div>

      <div className="space-y-4">
        {state.abstract.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
            No abstract paragraphs added yet (optional for structure-only internship drafts). Click{' '}
            <strong>Add Paragraph</strong> if your department requires an abstract.
          </div>
        )}
        {state.abstract.map((para, idx) => (
          <div key={idx} className="flex items-start gap-2.5">
            <div className="flex-1">
              <RichTextEditor
                label={`Paragraph ${idx + 1}`}
                value={para}
                onChange={(next) =>
                  onChange((prev) => ({
                    ...prev,
                    abstract: prev.abstract.map((p, i) => (i === idx ? next : p)),
                  }))
                }
                placeholder="Write abstract paragraph..."
              />
            </div>
            <button
              type="button"
              disabled={state.abstract.length <= 1}
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  abstract: prev.abstract.filter((_, i) => i !== idx),
                }))
              }
              className="mt-6 rounded-lg border border-slate-200 p-2 text-red-600 hover:bg-red-50 disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
