'use client';

import { useMemo, useState, type DragEvent } from 'react';
import RichTextEditor from '@/components/RichTextEditor';
import ImageUploadField from '@/components/ImageUploadField';
import {
  computeFigureNumbers,
  makeId,
  splitRichParagraphRunsIntoSegments,
  transformTextCase,
} from '@/lib/reportBuilder';
import type {
  ChapterBlock,
  RichText,
  TextAlign,
  ValidationIssue,
  WizardChapter,
  WizardState,
} from '@/types/report';
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  GripVertical,
  Heading,
  Image as ImageIcon,
  Italic,
  List,
  Pilcrow,
  Plus,
  Sparkles,
  SplitSquareVertical,
  Table as TableIcon,
  Trash2,
  Underline,
} from 'lucide-react';

interface StepChaptersProps {
  reportId: string;
  state: WizardState;
  onChange: (updater: (prev: WizardState) => WizardState) => void;
  issues: ValidationIssue[];
}

const HEADING_FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 22, 24];
const BODY_FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24];
const TABLE_FONT_SIZES = [9, 10, 11, 12, 14];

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

function cloneBlock(blk: ChapterBlock): ChapterBlock {
  const copy = JSON.parse(JSON.stringify(blk)) as ChapterBlock;
  copy.id = makeId('blk');
  return copy;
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

function moveBlock(
  chapters: WizardChapter[],
  fromCh: number,
  fromBlk: number,
  toCh: number,
  toBlk: number
): WizardChapter[] {
  if (
    fromCh < 0 ||
    toCh < 0 ||
    fromCh >= chapters.length ||
    toCh >= chapters.length
  ) {
    return chapters;
  }
  if (fromCh === toCh) {
    return chapters.map((ch, idx) =>
      idx === fromCh ? { ...ch, blocks: moveItem(ch.blocks, fromBlk, toBlk) } : ch
    );
  }
  const srcBlock = chapters[fromCh]?.blocks[fromBlk];
  if (!srcBlock) return chapters;
  return chapters.map((ch, idx) => {
    if (idx === fromCh) {
      return { ...ch, blocks: ch.blocks.filter((_, bi) => bi !== fromBlk) };
    }
    if (idx === toCh) {
      const next = [...ch.blocks];
      const clampedTo = Math.max(0, Math.min(toBlk, next.length));
      next.splice(clampedTo, 0, srcBlock);
      return { ...ch, blocks: next };
    }
    return ch;
  });
}

function AlignmentControls({
  value,
  includeJustify = true,
  onChange,
}: {
  value?: TextAlign;
  includeJustify?: boolean;
  onChange: (next: TextAlign | undefined) => void;
}) {
  const options: Array<{ id: TextAlign; label: string; Icon: typeof AlignLeft }> = [
    ...(includeJustify ? [{ id: 'justify' as const, label: 'Justify', Icon: AlignJustify }] : []),
    { id: 'left', label: 'Align Left', Icon: AlignLeft },
    { id: 'center', label: 'Center', Icon: AlignCenter },
    { id: 'right', label: 'Align Right', Icon: AlignRight },
  ];

  return (
    <div className="inline-flex items-center overflow-hidden rounded border border-slate-300 bg-white">
      {options.map(({ id, label, Icon }, idx) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            onClick={() => onChange(active ? undefined : id)}
            className={`p-1 transition ${idx > 0 ? 'border-l border-slate-200' : ''} ${
              active ? 'bg-brand-100 text-brand-800' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}

export default function StepChapters({
  reportId,
  state,
  onChange,
  issues,
}: StepChaptersProps) {
  const [dragChapterIdx, setDragChapterIdx] = useState<number | null>(null);
  const [dragOverChapterIdx, setDragOverChapterIdx] = useState<number | null>(null);
  const [dragBlock, setDragBlock] = useState<{ chIdx: number; blkIdx: number } | null>(null);
  const [dragOverBlock, setDragOverBlock] = useState<{ chIdx: number; blkIdx: number } | null>(null);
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

  const splitParagraphToBlocks = (chIdx: number, blkIdx: number) => {
    const ch = state.chapters[chIdx];
    const blk = ch?.blocks[blkIdx];
    if (!blk || blk.type !== 'paragraph') return;
    const segments = splitRichParagraphRunsIntoSegments(blk.text);
    if (segments.length === 0) return;

    const replacements: ChapterBlock[] = segments.map((seg) =>
      seg.kind === 'paragraph'
        ? {
            id: makeId('blk'),
            type: 'paragraph',
            text: seg.text,
            ...(blk.font_size ? { font_size: blk.font_size } : {}),
            ...(blk.align ? { align: blk.align } : {}),
          }
        : {
            id: makeId('blk'),
            type: 'list',
            style: seg.style,
            items: seg.items,
            ...(blk.font_size ? { font_size: blk.font_size } : {}),
          }
    );

    updateChapter(chIdx, (curr) => {
      const nextBlocks = [...curr.blocks];
      nextBlocks.splice(blkIdx, 1, ...replacements);
      return { ...curr, blocks: nextBlocks };
    });
  };

  const handleChapterHeaderDragStart = (e: DragEvent, chIdx: number) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, select, button, textarea, [contenteditable="true"]')) {
      e.preventDefault();
      return;
    }
    setDragBlock(null);
    setDragChapterIdx(chIdx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `chapter:${chIdx}`);
  };

  const handleBlockDragStart = (e: DragEvent, chIdx: number, blkIdx: number) => {
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, select, button, textarea, [contenteditable="true"]')) {
      e.preventDefault();
      return;
    }
    setDragChapterIdx(null);
    setDragBlock({ chIdx, blkIdx });
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `block:${chIdx}:${blkIdx}`);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Step 6: Chapters &amp; Content Blocks
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Drag chapters or individual subheadings/blocks (or use Up/Down arrows) to reorder.
            Use Word-style sizing, case, alignment, and auto-detected lists inside any block.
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
          const isChapterDropTarget =
            dragChapterIdx !== null && dragOverChapterIdx === chIdx && dragChapterIdx !== chIdx;

          return (
            <div
              key={chapter.id}
              onDragOver={(e) => {
                if (dragChapterIdx !== null) {
                  e.preventDefault();
                  if (dragOverChapterIdx !== chIdx) setDragOverChapterIdx(chIdx);
                } else if (dragBlock !== null && chapter.blocks.length === 0) {
                  e.preventDefault();
                  setDragOverBlock({ chIdx, blkIdx: 0 });
                }
              }}
              onDrop={(e) => {
                if (dragChapterIdx !== null && dragChapterIdx !== chIdx) {
                  e.preventDefault();
                  onChange((prev) => ({
                    ...prev,
                    chapters: moveItem(prev.chapters, dragChapterIdx, chIdx),
                  }));
                } else if (dragBlock !== null && chapter.blocks.length === 0) {
                  e.preventDefault();
                  onChange((prev) => ({
                    ...prev,
                    chapters: moveBlock(prev.chapters, dragBlock.chIdx, dragBlock.blkIdx, chIdx, 0),
                  }));
                }
                setDragChapterIdx(null);
                setDragOverChapterIdx(null);
                setDragBlock(null);
                setDragOverBlock(null);
              }}
              className={`rounded-xl border bg-white shadow-sm transition ${
                isChapterDropTarget
                  ? 'border-brand-600 ring-2 ring-brand-100'
                  : 'border-slate-200'
              }`}
            >
              {/* Chapter header bar (draggable handle strip) */}
              <div
                draggable
                onDragStart={(e) => handleChapterHeaderDragStart(e, chIdx)}
                onDragEnd={() => {
                  setDragChapterIdx(null);
                  setDragOverChapterIdx(null);
                }}
                className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:px-4 sm:py-3"
              >
                <span
                  title="Drag chapter to reorder"
                  className="cursor-grab text-slate-400 hover:text-slate-600"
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

                {/* Chapter Title Case + Size + Reorder */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700">
                    <button
                      type="button"
                      title="Chapter Title UPPERCASE"
                      onClick={() =>
                        updateChapter(chIdx, (ch) => ({
                          ...ch,
                          title: transformTextCase(ch.title, 'upper'),
                        }))
                      }
                      className="px-1.5 py-1 hover:bg-slate-100"
                    >
                      AA
                    </button>
                    <button
                      type="button"
                      title="Chapter Title lowercase"
                      onClick={() =>
                        updateChapter(chIdx, (ch) => ({
                          ...ch,
                          title: transformTextCase(ch.title, 'lower'),
                        }))
                      }
                      className="border-l border-slate-200 px-1.5 py-1 hover:bg-slate-100"
                    >
                      aa
                    </button>
                    <button
                      type="button"
                      title="Chapter Title Case"
                      onClick={() =>
                        updateChapter(chIdx, (ch) => ({
                          ...ch,
                          title: transformTextCase(ch.title, 'title'),
                        }))
                      }
                      className="border-l border-slate-200 px-1.5 py-1 hover:bg-slate-100"
                    >
                      Aa
                    </button>
                  </div>

                  <select
                    aria-label="Chapter title font size"
                    value={chapter.title_font_size ?? ''}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : undefined;
                      updateChapter(chIdx, (ch) => ({ ...ch, title_font_size: val }));
                    }}
                    title="Chapter heading font size"
                    className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700"
                  >
                    <option value="">Size: Default</option>
                    {HEADING_FONT_SIZES.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} pt
                      </option>
                    ))}
                  </select>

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
                        figures using the buttons below, or drag a block here.
                      </div>
                    )}
                    {chapter.blocks.map((block, blkIdx) => {
                      const isBlockDropTarget =
                        dragBlock !== null &&
                        dragOverBlock?.chIdx === chIdx &&
                        dragOverBlock?.blkIdx === blkIdx &&
                        !(dragBlock.chIdx === chIdx && dragBlock.blkIdx === blkIdx);

                      const detectedSegments =
                        block.type === 'paragraph'
                          ? splitRichParagraphRunsIntoSegments(block.text)
                          : [];
                      const hasInlineList = detectedSegments.some((s) => s.kind === 'list');

                      return (
                        <div
                          key={block.id}
                          onDragOver={(e) => {
                            if (dragBlock === null) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (
                              dragOverBlock?.chIdx !== chIdx ||
                              dragOverBlock?.blkIdx !== blkIdx
                            ) {
                              setDragOverBlock({ chIdx, blkIdx });
                            }
                          }}
                          onDrop={(e) => {
                            if (dragBlock === null) return;
                            e.preventDefault();
                            e.stopPropagation();
                            onChange((prev) => ({
                              ...prev,
                              chapters: moveBlock(
                                prev.chapters,
                                dragBlock.chIdx,
                                dragBlock.blkIdx,
                                chIdx,
                                blkIdx
                              ),
                            }));
                            setDragBlock(null);
                            setDragOverBlock(null);
                          }}
                          className={`rounded-lg border bg-slate-50/40 p-3 transition sm:p-3.5 ${
                            isBlockDropTarget
                              ? 'border-brand-600 ring-2 ring-brand-100'
                              : 'border-slate-200'
                          }`}
                        >
                          {/* Block Header Bar (draggable handle + badge + duplicate/up/down/delete) */}
                          <div
                            draggable
                            onDragStart={(e) => handleBlockDragStart(e, chIdx, blkIdx)}
                            onDragEnd={() => {
                              setDragBlock(null);
                              setDragOverBlock(null);
                            }}
                            className="mb-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                title="Drag block to reorder (even across chapters)"
                                className="cursor-grab rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                              >
                                <GripVertical className="h-4 w-4" />
                              </span>
                              <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                                {block.type === 'heading'
                                  ? `Subheading L${block.level}`
                                  : block.type}
                              </span>
                              {block.type === 'figure' && (
                                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                                  {figureNumberMap.get(block.id) || `Fig ${chIdx + 1}.?`}
                                </span>
                              )}
                              {hasInlineList && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  Auto-list detected
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              {hasInlineList && (
                                <button
                                  type="button"
                                  onClick={() => splitParagraphToBlocks(chIdx, blkIdx)}
                                  title="Split paragraph and detected list lines into separate movable blocks"
                                  className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <SplitSquareVertical className="h-3 w-3" />
                                  Split List
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  updateChapter(chIdx, (ch) => {
                                    const next = [...ch.blocks];
                                    next.splice(blkIdx + 1, 0, cloneBlock(block));
                                    return { ...ch, blocks: next };
                                  })
                                }
                                title="Duplicate block"
                                className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={blkIdx === 0}
                                onClick={() =>
                                  updateChapter(chIdx, (ch) => ({
                                    ...ch,
                                    blocks: moveItem(ch.blocks, blkIdx, blkIdx - 1),
                                  }))
                                }
                                title="Move block up"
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
                                title="Move block down"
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
                                title="Delete block"
                                className="rounded border border-slate-200 bg-white p-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* HEADING / SUBHEADING BLOCK */}
                          {block.type === 'heading' && (
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={block.text}
                                  onChange={(e) =>
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'heading' ? { ...b, text: e.target.value } : b
                                    )
                                  }
                                  placeholder="Section or subsection heading..."
                                  style={
                                    block.font_size
                                      ? { fontSize: `${Math.min(Math.max(block.font_size, 11), 24)}px` }
                                      : undefined
                                  }
                                  className={`min-w-0 flex-1 basis-52 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold ${
                                    block.italic ? 'italic' : ''
                                  } ${block.underline ? 'underline' : ''} ${
                                    block.align === 'center'
                                      ? 'text-center'
                                      : block.align === 'right'
                                      ? 'text-right'
                                      : 'text-left'
                                  }`}
                                />
                                <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700">
                                  <button
                                    type="button"
                                    title="Heading UPPERCASE"
                                    onClick={() =>
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'heading'
                                          ? { ...b, text: transformTextCase(b.text, 'upper') }
                                          : b
                                      )
                                    }
                                    className="px-2 py-1.5 hover:bg-slate-100"
                                  >
                                    AA
                                  </button>
                                  <button
                                    type="button"
                                    title="Heading lowercase"
                                    onClick={() =>
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'heading'
                                          ? { ...b, text: transformTextCase(b.text, 'lower') }
                                          : b
                                      )
                                    }
                                    className="border-l border-slate-200 px-2 py-1.5 hover:bg-slate-100"
                                  >
                                    aa
                                  </button>
                                  <button
                                    type="button"
                                    title="Heading Title Case"
                                    onClick={() =>
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'heading'
                                          ? { ...b, text: transformTextCase(b.text, 'title') }
                                          : b
                                      )
                                    }
                                    className="border-l border-slate-200 px-2 py-1.5 hover:bg-slate-100"
                                  >
                                    Aa
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <select
                                  value={block.level}
                                  onChange={(e) =>
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'heading'
                                        ? { ...b, level: Number(e.target.value) as 1 | 2 | 3 }
                                        : b
                                    )
                                  }
                                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                                >
                                  <option value={1}>Section (e.g. 4.1)</option>
                                  <option value={2}>Subsection (e.g. 4.1.1)</option>
                                  <option value={3}>Subheading</option>
                                </select>

                                <select
                                  aria-label="Heading font size"
                                  value={block.font_size ?? ''}
                                  onChange={(e) => {
                                    const fs = e.target.value ? Number(e.target.value) : undefined;
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'heading' ? { ...b, font_size: fs } : b
                                    );
                                  }}
                                  title="Heading font size"
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                                >
                                  <option value="">Size: Default</option>
                                  {HEADING_FONT_SIZES.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz} pt
                                    </option>
                                  ))}
                                </select>

                                <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white">
                                  <button
                                    type="button"
                                    title="Italic heading"
                                    onClick={() =>
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'heading' ? { ...b, italic: !b.italic } : b
                                      )
                                    }
                                    className={`p-1 transition ${
                                      block.italic
                                        ? 'bg-brand-100 text-brand-800'
                                        : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    <Italic className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Underline heading"
                                    onClick={() =>
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'heading'
                                          ? { ...b, underline: !b.underline }
                                          : b
                                      )
                                    }
                                    className={`border-l border-slate-200 p-1 transition ${
                                      block.underline
                                        ? 'bg-brand-100 text-brand-800'
                                        : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    <Underline className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <AlignmentControls
                                  value={block.align}
                                  includeJustify={false}
                                  onChange={(nextAlign) =>
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'heading'
                                        ? {
                                            ...b,
                                            align:
                                              nextAlign === 'left' ||
                                              nextAlign === 'center' ||
                                              nextAlign === 'right'
                                                ? nextAlign
                                                : undefined,
                                          }
                                        : b
                                    )
                                  }
                                />

                                <label className="flex items-center gap-1.5 text-xs text-slate-700">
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
                            </div>
                          )}

                          {/* PARAGRAPH BLOCK */}
                          {block.type === 'paragraph' && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="text-[11px] font-medium text-slate-500">
                                  Block Style:
                                </span>
                                <select
                                  aria-label="Paragraph font size"
                                  value={block.font_size ?? ''}
                                  onChange={(e) => {
                                    const fs = e.target.value ? Number(e.target.value) : undefined;
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'paragraph' ? { ...b, font_size: fs } : b
                                    );
                                  }}
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px]"
                                >
                                  <option value="">Font Size: Default (12 pt)</option>
                                  {BODY_FONT_SIZES.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz} pt
                                    </option>
                                  ))}
                                </select>
                                <AlignmentControls
                                  value={block.align}
                                  onChange={(nextAlign) =>
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'paragraph' ? { ...b, align: nextAlign } : b
                                    )
                                  }
                                />
                              </div>
                              <RichTextEditor
                                value={block.text}
                                blockFontSize={block.font_size}
                                textAlign={block.align}
                                onChange={(next) =>
                                  updateBlock(chIdx, blkIdx, (b) =>
                                    b.type === 'paragraph' ? { ...b, text: next } : b
                                  )
                                }
                                placeholder="Write body paragraph... (Type - or 1. + Space to auto-start a list)"
                              />
                            </div>
                          )}

                          {/* LIST BLOCK */}
                          {block.type === 'list' && (
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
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
                                  <select
                                    aria-label="List font size"
                                    value={block.font_size ?? ''}
                                    onChange={(e) => {
                                      const fs = e.target.value
                                        ? Number(e.target.value)
                                        : undefined;
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'list' ? { ...b, font_size: fs } : b
                                      );
                                    }}
                                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                                  >
                                    <option value="">Size: Default</option>
                                    {BODY_FONT_SIZES.map((sz) => (
                                      <option key={sz} value={sz}>
                                        {sz} pt
                                      </option>
                                    ))}
                                  </select>
                                </div>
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
                                <div key={itemIdx} className="flex items-start gap-1.5 sm:gap-2">
                                  <span className="mt-2.5 w-5 shrink-0 text-right text-xs font-medium text-slate-400">
                                    {block.style === 'numbered' ? `${itemIdx + 1}.` : '•'}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <RichTextEditor
                                      compact
                                      blockFontSize={block.font_size}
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
                                  <div className="mt-1 flex flex-col gap-1 sm:flex-row">
                                    <button
                                      type="button"
                                      disabled={itemIdx === 0}
                                      onClick={() =>
                                        updateBlock(chIdx, blkIdx, (b) =>
                                          b.type === 'list'
                                            ? {
                                                ...b,
                                                items: moveItem(b.items, itemIdx, itemIdx - 1),
                                              }
                                            : b
                                        )
                                      }
                                      title="Move item up"
                                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={itemIdx === block.items.length - 1}
                                      onClick={() =>
                                        updateBlock(chIdx, blkIdx, (b) =>
                                          b.type === 'list'
                                            ? {
                                                ...b,
                                                items: moveItem(b.items, itemIdx, itemIdx + 1),
                                              }
                                            : b
                                        )
                                      }
                                      title="Move item down"
                                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </button>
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
                                      title="Remove item"
                                      className="rounded border border-slate-200 bg-white p-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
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
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    aria-label="Table font size"
                                    value={block.font_size ?? ''}
                                    onChange={(e) => {
                                      const fs = e.target.value
                                        ? Number(e.target.value)
                                        : undefined;
                                      updateBlock(chIdx, blkIdx, (b) =>
                                        b.type === 'table' ? { ...b, font_size: fs } : b
                                      );
                                    }}
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                  >
                                    <option value="">Size: Default</option>
                                    {TABLE_FONT_SIZES.map((sz) => (
                                      <option key={sz} value={sz}>
                                        {sz} pt
                                      </option>
                                    ))}
                                  </select>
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
                                              blockFontSize={block.font_size}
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
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="text-[11px] font-medium text-slate-500">
                                  Summary Style:
                                </span>
                                <select
                                  aria-label="Summary font size"
                                  value={block.font_size ?? ''}
                                  onChange={(e) => {
                                    const fs = e.target.value ? Number(e.target.value) : undefined;
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'summary' ? { ...b, font_size: fs } : b
                                    );
                                  }}
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px]"
                                >
                                  <option value="">Font Size: Default</option>
                                  {BODY_FONT_SIZES.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz} pt
                                    </option>
                                  ))}
                                </select>
                                <AlignmentControls
                                  value={block.align}
                                  onChange={(nextAlign) =>
                                    updateBlock(chIdx, blkIdx, (b) =>
                                      b.type === 'summary' ? { ...b, align: nextAlign } : b
                                    )
                                  }
                                />
                              </div>
                              {block.text.map((sRuns, sIdx) => (
                                <RichTextEditor
                                  key={sIdx}
                                  blockFontSize={block.font_size}
                                  textAlign={block.align}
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
                      );
                    })}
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
