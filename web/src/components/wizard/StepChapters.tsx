'use client';

import { useMemo, useState } from 'react';
import RichTextEditor from '@/components/RichTextEditor';
import ImageUploadField from '@/components/ImageUploadField';
import { computeFigureNumbers, makeId } from '@/lib/reportBuilder';
import type {
  ChapterBlock,
  RichText,
  ValidationIssue,
  WizardChapter,
  WizardState,
} from '@/types/report';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Heading,
  Image as ImageIcon,
  List,
  Pilcrow,
  Plus,
  Sparkles,
  Table as TableIcon,
  Trash2,
} from 'lucide-react';

interface StepChaptersProps {
  reportId: string;
  state: WizardState;
  onChange: (updater: (prev: WizardState) => WizardState) => void;
  issues: ValidationIssue[];
}

function createDefaultBlock(type: ChapterBlock['type']): ChapterBlock {
  switch (type) {
    case 'heading':
      return { id: makeId('blk'), type: 'heading', level: 1, text: 'Section Heading', numbered: true };
    case 'paragraph':
      return { id: makeId('blk'), type: 'paragraph', text: [{ text: '' }] };
    case 'list':
      return { id: makeId('blk'), type: 'list', style: 'bullet', items: [[{ text: '' }]] };
    case 'table':
      return {
        id: makeId('blk'),
        type: 'table',
        caption: '',
        headers: ['Column 1', 'Column 2'],
        rows: [[[{ text: '' }], [{ text: '' }]]],
      };
    case 'figure':
      return { id: makeId('blk'), type: 'figure', path: '', caption: '' };
    case 'summary':
      return { id: makeId('blk'), type: 'summary', text: [[{ text: '' }]] };
  }
}

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) {
    return arr;
  }
  const copy = [...arr];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export default function StepChapters({
  reportId,
  state,
  onChange,
  issues,
}: StepChaptersProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});

  const figureNumberMap = useMemo(
    () => computeFigureNumbers(state.chapters),
    [state.chapters]
  );

  const toggleCollapse = (id: string) =>
    setCollapsedChapters((prev) => ({ ...prev, [id]: !prev[id] }));

  const updateChapter = (chIdx: number, updater: (ch: WizardChapter) => WizardChapter) => {
    onChange((prev) => ({
      ...prev,
      chapters: prev.chapters.map((ch, idx) => (idx === chIdx ? updater(ch) : ch)),
    }));
  };

  const updateBlock = (
    chIdx: number,
    blkIdx: number,
    updater: (blk: ChapterBlock) => ChapterBlock
  ) => {
    updateChapter(chIdx, (ch) => ({
      ...ch,
      blocks: ch.blocks.map((blk, i) => (i === blkIdx ? updater(blk) : blk)),
    }));
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Step 6: Chapters &amp; Content Blocks
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Drag chapters to reorder. Add headings, formatted paragraphs, bullet lists, tables,
            auto-numbered figures, and optional summary blocks inside any chapter.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onChange((prev) => ({
              ...prev,
              chapters: [
                ...prev.chapters,
                {
                  id: makeId('ch'),
                  title: `Chapter ${prev.chapters.length + 1} Title`,
                  blocks: [createDefaultBlock('paragraph')],
                },
              ],
            }))
          }
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800"
        >
          <Plus className="h-4 w-4" />
          Add Chapter
        </button>
      </div>

      {issues.length > 0 && (
        <div className="mt-4 space-y-2">
          {issues.map((item, idx) => (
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

      <div className="mt-5 space-y-5">
        {state.chapters.map((chapter, chIdx) => {
          const isCollapsed = Boolean(collapsedChapters[chapter.id]);
          return (
            <div
              key={chapter.id}
              draggable
              onDragStart={() => setDragIndex(chIdx)}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverIndex !== chIdx) setDragOverIndex(chIdx);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== chIdx) {
                  onChange((prev) => ({
                    ...prev,
                    chapters: moveItem(prev.chapters, dragIndex, chIdx),
                  }));
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              className={`rounded-xl border bg-white shadow-sm transition ${
                dragOverIndex === chIdx && dragIndex !== chIdx
                  ? 'border-brand-600 ring-2 ring-brand-100'
                  : 'border-slate-200'
              }`}
            >
              {/* Chapter header bar */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:px-4 sm:py-3">
                <span
                  title="Drag chapter to reorder"
                  className="hidden cursor-grab text-slate-400 hover:text-slate-600 sm:inline"
                >
                  <GripVertical className="h-4 w-4" />
                </span>
                <button
                  type="button"
                  onClick={() => toggleCollapse(chapter.id)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                <span className="rounded bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">
                  Chapter {chIdx + 1}
                </span>
                <input
                  type="text"
                  value={chapter.title}
                  onChange={(e) =>
                    updateChapter(chIdx, (ch) => ({ ...ch, title: e.target.value }))
                  }
                  placeholder="Chapter title (e.g. Introduction)"
                  className="min-w-0 flex-1 basis-40 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900 sm:basis-auto sm:py-1"
                />

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={chIdx === 0}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        chapters: moveItem(prev.chapters, chIdx, chIdx - 1),
                      }))
                    }
                    title="Move chapter up"
                    className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={chIdx === state.chapters.length - 1}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        chapters: moveItem(prev.chapters, chIdx, chIdx + 1),
                      }))
                    }
                    title="Move chapter down"
                    className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={state.chapters.length <= 1}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        chapters: prev.chapters.filter((_, i) => i !== chIdx),
                      }))
                    }
                    title="Delete chapter"
                    className="rounded border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="p-3 sm:p-4">
                  <div className="space-y-4">
                    {chapter.blocks.length === 0 && (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs text-slate-600">
                        Structure placeholder (no blocks yet). Add headings, paragraphs, lists, or
                        figures using the buttons below.
                      </div>
                    )}
                    {chapter.blocks.map((block, blkIdx) => (
                      <div
                        key={block.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/40 p-3 sm:p-3.5"
                      >
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                              {block.type}
                            </span>
                            {block.type === 'figure' && (
                              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                                {figureNumberMap.get(block.id) || `Fig ${chIdx + 1}.?`}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={blkIdx === 0}
                              onClick={() =>
                                updateChapter(chIdx, (ch) => ({
                                  ...ch,
                                  blocks: moveItem(ch.blocks, blkIdx, blkIdx - 1),
                                }))
                              }
                              className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={blkIdx === chapter.blocks.length - 1}
                              onClick={() =>
                                updateChapter(chIdx, (ch) => ({
                                  ...ch,
                                  blocks: moveItem(ch.blocks, blkIdx, blkIdx + 1),
                                }))
                              }
                              className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                state.meta.template !== 'bgmit-internship-v1' &&
                                chapter.blocks.length <= 1
                              }
                              onClick={() =>
                                updateChapter(chIdx, (ch) => ({
                                  ...ch,
                                  blocks: ch.blocks.filter((_, i) => i !== blkIdx),
                                }))
                              }
                              className="rounded border border-slate-200 bg-white p-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* HEADING BLOCK */}
                        {block.type === 'heading' && (
                          <div className="grid gap-2.5 sm:grid-cols-12">
                            <input
                              type="text"
                              value={block.text}
                              onChange={(e) =>
                                updateBlock(chIdx, blkIdx, (b) =>
                                  b.type === 'heading' ? { ...b, text: e.target.value } : b
                                )
                              }
                              placeholder="Section or subsection heading..."
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium sm:col-span-6"
                            />
                            <select
                              value={block.level}
                              onChange={(e) =>
                                updateBlock(chIdx, blkIdx, (b) =>
                                  b.type === 'heading'
                                    ? { ...b, level: Number(e.target.value) as 1 | 2 | 3 }
                                    : b
                                )
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                            >
                              <option value={1}>Section (e.g. 4.1)</option>
                              <option value={2}>Subsection (e.g. 4.1.1)</option>
                              <option value={3}>Subheading</option>
                            </select>
                            <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-3">
                              <input
                                type="checkbox"
                                checked={block.numbered}
                                onChange={(e) =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'heading'
                                      ? { ...b, numbered: e.target.checked }
                                      : b
                                  )
                                }
                              />
                              Auto-numbered
                            </label>
                          </div>
                        )}

                        {/* PARAGRAPH BLOCK */}
                        {block.type === 'paragraph' && (
                          <RichTextEditor
                            value={block.text}
                            onChange={(next) =>
                              updateBlock(chIdx, blkIdx, (b) =>
                                b.type === 'paragraph' ? { ...b, text: next } : b
                              )
                            }
                            placeholder="Write body paragraph..."
                          />
                        )}

                        {/* LIST BLOCK */}
                        {block.type === 'list' && (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <select
                                value={block.style}
                                onChange={(e) =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'list'
                                      ? { ...b, style: e.target.value as 'bullet' | 'numbered' }
                                      : b
                                  )
                                }
                                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                              >
                                <option value="bullet">Bulleted list</option>
                                <option value="numbered">Numbered list</option>
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'list'
                                      ? { ...b, items: [...b.items, [{ text: '' }]] }
                                      : b
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded bg-white px-2.5 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
                              >
                                <Plus className="h-3 w-3" /> Add Item
                              </button>
                            </div>

                            {block.items.map((itemRuns, itemIdx) => (
                              <div key={itemIdx} className="flex items-start gap-2">
                                <span className="mt-2.5 w-5 text-right text-xs font-medium text-slate-400">
                                  {block.style === 'numbered' ? `${itemIdx + 1}.` : '•'}
                                </span>
                                <div className="flex-1">
                                  <RichTextEditor
                                    compact
                                    value={itemRuns}
                                    onChange={(next) =>
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'list'
                                          ? {
                                              ...b,
                                              items: b.items.map((it, i) =>
                                                i === itemIdx ? next : it
                                              ),
                                            }
                                          : b
                                      )
                                    }
                                    placeholder={`List item ${itemIdx + 1}...`}
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={block.items.length <= 1}
                                  onClick={() =>
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'list'
                                        ? {
                                            ...b,
                                            items: b.items.filter((_, i) => i !== itemIdx),
                                          }
                                        : b
                                    )
                                  }
                                  className="mt-1.5 rounded border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* TABLE GRID EDITOR */}
                        {block.type === 'table' && (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <input
                                type="text"
                                value={block.caption}
                                onChange={(e) =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'table' ? { ...b, caption: e.target.value } : b
                                  )
                                }
                                placeholder="Optional table title / caption..."
                                className="w-full min-w-[160px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBlock(chIdx, blkIdx, (b) => {
                                      if (b.type !== 'table') return b;
                                      return {
                                        ...b,
                                        headers: [...b.headers, `Column ${b.headers.length + 1}`],
                                        rows: b.rows.map((r) => [...r, [{ text: '' }]]),
                                      };
                                    })
                                  }
                                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  + Column
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBlock(chIdx, blkIdx, (b) => {
                                      if (b.type !== 'table') return b;
                                      return {
                                        ...b,
                                        rows: [
                                          ...b.rows,
                                          b.headers.map(() => [{ text: '' }] as RichText),
                                        ],
                                      };
                                    })
                                  }
                                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  + Row
                                </button>
                              </div>
                            </div>

                            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                              <table className="min-w-full divide-y divide-slate-200 text-xs">
                                <thead className="bg-slate-50">
                                  <tr>
                                    {block.headers.map((h, colIdx) => (
                                      <th key={colIdx} className="p-2">
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="text"
                                            value={h}
                                            onChange={(e) =>
                                              updateBlock(chIdx, blkIdx, (b) =>
                                                b.type === 'table'
                                                  ? {
                                                      ...b,
                                                      headers: b.headers.map((hd, i) =>
                                                        i === colIdx ? e.target.value : hd
                                                      ),
                                                    }
                                                  : b
                                              )
                                            }
                                            className="w-full min-w-[110px] rounded border border-slate-300 px-2 py-1 font-semibold"
                                          />
                                          {block.headers.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateBlock(chIdx, blkIdx, (b) =>
                                                  b.type === 'table'
                                                    ? {
                                                        ...b,
                                                        headers: b.headers.filter(
                                                          (_, i) => i !== colIdx
                                                        ),
                                                        rows: b.rows.map((r) =>
                                                          r.filter((_, i) => i !== colIdx)
                                                        ),
                                                      }
                                                    : b
                                                )
                                              }
                                              title="Remove column"
                                              className="text-red-500 hover:text-red-700"
                                            >
                                              ×
                                            </button>
                                          )}
                                        </div>
                                      </th>
                                    ))}
                                    <th className="w-8 p-2" />
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {block.rows.map((row, rowIdx) => (
                                    <tr key={rowIdx}>
                                      {row.map((cellRuns, colIdx) => (
                                        <td key={colIdx} className="p-1.5 align-top">
                                          <RichTextEditor
                                            compact
                                            value={cellRuns}
                                            onChange={(next) =>
                                              updateBlock(chIdx, blkIdx, (b) =>
                                                b.type === 'table'
                                                  ? {
                                                      ...b,
                                                      rows: b.rows.map((r, ri) =>
                                                        ri === rowIdx
                                                          ? r.map((c, ci) =>
                                                              ci === colIdx ? next : c
                                                            )
                                                          : r
                                                      ),
                                                    }
                                                  : b
                                              )
                                            }
                                            placeholder="Cell..."
                                          />
                                        </td>
                                      ))}
                                      <td className="p-2 text-center align-middle">
                                        <button
                                          type="button"
                                          disabled={block.rows.length <= 1}
                                          onClick={() =>
                                            updateBlock(chIdx, blkIdx, (b) =>
                                              b.type === 'table'
                                                ? {
                                                    ...b,
                                                    rows: b.rows.filter((_, ri) => ri !== rowIdx),
                                                  }
                                                : b
                                            )
                                          }
                                          className="text-red-500 hover:text-red-700 disabled:opacity-30"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* FIGURE BLOCK */}
                        {block.type === 'figure' && (
                          <div className="space-y-3">
                            <ImageUploadField
                              reportId={reportId}
                              kind="figure"
                              label={`Figure Image (${figureNumberMap.get(block.id) || `Fig ${chIdx + 1}`})`}
                              helperText="Automatically centered & scaled to fit printable margins."
                              value={block.path}
                              onChange={(nextPath) =>
                                updateBlock(chIdx, blkIdx, (b) =>
                                  b.type === 'figure' ? { ...b, path: nextPath } : b
                                )
                              }
                            />
                            <div>
                              <label className="block text-xs font-medium text-slate-700">
                                Caption ({figureNumberMap.get(block.id)} &lt;caption&gt;) *
                              </label>
                              <input
                                type="text"
                                value={block.caption}
                                onChange={(e) =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'figure' ? { ...b, caption: e.target.value } : b
                                  )
                                }
                                placeholder="e.g. Methodology Workflow diagram"
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                              />
                            </div>
                          </div>
                        )}

                        {/* SUMMARY BLOCK */}
                        {block.type === 'summary' && (
                          <div className="space-y-2">
                            {block.text.map((sRuns, sIdx) => (
                              <RichTextEditor
                                key={sIdx}
                                label={`Chapter Summary Paragraph ${sIdx + 1}`}
                                value={sRuns}
                                onChange={(next) =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'summary'
                                      ? {
                                          ...b,
                                          text: b.text.map((p, pi) => (pi === sIdx ? next : p)),
                                        }
                                      : b
                                  )
                                }
                                placeholder="Summarize key outcomes of this chapter..."
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Block palette bar */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dashed border-slate-200 pt-3">
                    <span className="text-xs font-semibold text-slate-500">Add Block:</span>
                    {(
                      [
                        ['heading', 'Heading', Heading],
                        ['paragraph', 'Paragraph', Pilcrow],
                        ['list', 'List', List],
                        ['table', 'Table', TableIcon],
                        ['figure', 'Figure', ImageIcon],
                        ['summary', 'Summary', Sparkles],
                      ] as const
                    ).map(([type, label, Icon]) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() =>
                          updateChapter(chIdx, (ch) => ({
                            ...ch,
                            blocks: [...ch.blocks, createDefaultBlock(type)],
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
