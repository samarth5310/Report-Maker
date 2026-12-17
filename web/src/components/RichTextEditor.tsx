'use client';

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  RemoveFormatting,
  Underline,
} from 'lucide-react';
import {
  normalizeRuns,
  splitRichParagraphRunsIntoSegments,
  transformRichTextCase,
  transformTextCase,
  type TextCaseMode,
} from '@/lib/reportBuilder';
import type { InlineRun, RichText, TextAlign } from '@/types/report';

interface RichTextEditorProps {
  value: RichText;
  onChange: (next: RichText) => void;
  placeholder?: string;
  compact?: boolean;
  allowLists?: boolean;
  externalVersion?: number;
  label?: string;
  blockFontSize?: number;
  textAlign?: TextAlign;
}

const FONT_SIZE_OPTIONS = [10, 11, 12, 13, 14, 16, 18, 20, 24];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineRunsHtml(runs: RichText): string {
  if (!Array.isArray(runs) || runs.length === 0) return '';
  return runs
    .map((run) => {
      if (!run || !run.text) return '';
      let html = escapeHtml(run.text).replace(/\n/g, '<br>');
      if (run.underline) html = `<u>${html}</u>`;
      if (run.italic) html = `<em>${html}</em>`;
      if (run.bold) html = `<strong>${html}</strong>`;
      if (typeof run.font_size === 'number' && run.font_size >= 8 && run.font_size <= 36) {
        html = `<span data-fs="${run.font_size}" style="font-size:${run.font_size}pt">${html}</span>`;
      }
      return html;
    })
    .join('');
}

function runsToHtml(runs: RichText, allowLists: boolean): string {
  if (!Array.isArray(runs) || runs.length === 0) return '';
  if (!allowLists) {
    return renderInlineRunsHtml(runs);
  }

  const plain = runs.map((r) => r.text || '').join('');
  const hasListLines = /(^|\n)\s*(?:[-*•]|\d{1,2}[.)])\s+\S/.test(plain);
  if (!hasListLines) {
    return renderInlineRunsHtml(runs);
  }

  const segments = splitRichParagraphRunsIntoSegments(runs);
  if (segments.length === 0) {
    return renderInlineRunsHtml(runs);
  }

  return segments
    .map((seg) => {
      if (seg.kind === 'paragraph') {
        return `<div>${renderInlineRunsHtml(seg.text)}</div>`;
      }
      const tag = seg.style === 'numbered' ? 'ol' : 'ul';
      const cls =
        seg.style === 'numbered'
          ? 'list-decimal pl-5 my-1 space-y-0.5'
          : 'list-disc pl-5 my-1 space-y-0.5';
      const itemsHtml = seg.items
        .map((item) => `<li>${renderInlineRunsHtml(item)}</li>`)
        .join('');
      return `<${tag} class="${cls}">${itemsHtml}</${tag}>`;
    })
    .join('');
}

function parseFontSizeAttr(el: HTMLElement): number | undefined {
  const ds = el.getAttribute('data-fs');
  if (ds) {
    const n = Number(ds);
    if (Number.isFinite(n) && n >= 8 && n <= 36) return n;
  }
  const styleSize = el.style?.fontSize;
  if (styleSize) {
    const ptMatch = styleSize.match(/^(\d+(?:\.\d+)?)pt$/i);
    if (ptMatch) {
      const n = Number(ptMatch[1]);
      if (Number.isFinite(n) && n >= 8 && n <= 36) return Math.round(n * 10) / 10;
    }
  }
  return undefined;
}

function domToRuns(root: HTMLElement): InlineRun[] {
  const out: InlineRun[] = [];

  const pushText = (
    text: string,
    bold: boolean,
    italic: boolean,
    underline: boolean,
    fontSize?: number
  ) => {
    if (!text) return;
    const chunk: InlineRun = { text };
    if (bold) chunk.bold = true;
    if (italic) chunk.italic = true;
    if (underline) chunk.underline = true;
    if (fontSize !== undefined) chunk.font_size = fontSize;
    out.push(chunk);
  };

  const walk = (
    node: Node,
    bold: boolean,
    italic: boolean,
    underline: boolean,
    fontSize?: number
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushText(node.textContent || '', bold, italic, underline, fontSize);
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'BR') {
      if (el.nextSibling !== null) {
        pushText('\n', bold, italic, underline, fontSize);
      }
      return;
    }

    const nextBold =
      bold ||
      tag === 'B' ||
      tag === 'STRONG' ||
      el.style.fontWeight === 'bold' ||
      Number(el.style.fontWeight) >= 600;
    const nextItalic =
      italic || tag === 'I' || tag === 'EM' || el.style.fontStyle === 'italic';
    const nextUnderline =
      underline ||
      tag === 'U' ||
      (el.style.textDecoration || '').includes('underline') ||
      (el.style.textDecorationLine || '').includes('underline');
    const nextFontSize = parseFontSizeAttr(el) ?? fontSize;

    if (tag === 'UL' || tag === 'OL') {
      let idx = 0;
      for (let i = 0; i < el.childNodes.length; i++) {
        const child = el.childNodes[i];
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName === 'LI') {
          idx += 1;
          if (out.length > 0) {
            pushText('\n', false, false, false, undefined);
          }
          const prefix = tag === 'OL' ? `${idx}. ` : '• ';
          pushText(prefix, false, false, false, undefined);
          for (let j = 0; j < child.childNodes.length; j++) {
            walk(child.childNodes[j], nextBold, nextItalic, nextUnderline, nextFontSize);
          }
        } else {
          walk(child, nextBold, nextItalic, nextUnderline, nextFontSize);
        }
      }
      return;
    }

    const isBlock = tag === 'DIV' || tag === 'P';
    if (isBlock && out.length > 0 && !out[out.length - 1].text.endsWith('\n')) {
      pushText('\n', false, false, false, undefined);
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], nextBold, nextItalic, nextUnderline, nextFontSize);
    }
  };

  for (let i = 0; i < root.childNodes.length; i++) {
    walk(root.childNodes[i], false, false, false, undefined);
  }

  const cleaned = normalizeRuns(out);
  return cleaned.length > 0 ? cleaned : [{ text: '' }];
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = 'Enter formatted text (bold, italic, underline, lists, sizing)...',
  compact = false,
  allowLists,
  externalVersion = 0,
  label,
  blockFontSize,
  textAlign,
}: RichTextEditorProps) {
  const listsEnabled = allowLists ?? !compact;
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSerializedRef = useRef<string>('');
  const [activeBold, setActiveBold] = useState(false);
  const [activeItalic, setActiveItalic] = useState(false);
  const [activeUnderline, setActiveUnderline] = useState(false);
  const [activeListType, setActiveListType] = useState<'bullet' | 'numbered' | null>(null);

  const serializedValue = JSON.stringify(normalizeRuns(value));

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const isFocused = document.activeElement === el;
    if (!isFocused && serializedValue !== lastSerializedRef.current) {
      el.innerHTML = runsToHtml(value, listsEnabled);
      lastSerializedRef.current = serializedValue;
    }
  }, [serializedValue, value, externalVersion, listsEnabled]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = runsToHtml(value, listsEnabled);
    lastSerializedRef.current = JSON.stringify(normalizeRuns(value));
    // Re-sync explicitly on externalVersion resets
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalVersion]);

  function refreshSelectionState() {
    try {
      setActiveBold(document.queryCommandState('bold'));
      setActiveItalic(document.queryCommandState('italic'));
      setActiveUnderline(document.queryCommandState('underline'));
      if (listsEnabled) {
        if (document.queryCommandState('insertUnorderedList')) {
          setActiveListType('bullet');
        } else if (document.queryCommandState('insertOrderedList')) {
          setActiveListType('numbered');
        } else {
          setActiveListType(null);
        }
      }
    } catch {
      // Ignore queryCommandState errors when selection is outside
    }
  }

  function syncFromDom() {
    const el = editorRef.current;
    if (!el) return;
    const next = domToRuns(el);
    lastSerializedRef.current = JSON.stringify(next);
    onChange(next);
    refreshSelectionState();
  }

  function applyFormat(cmd: 'bold' | 'italic' | 'underline') {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false);
    syncFromDom();
  }

  function applyList(kind: 'bullet' | 'numbered') {
    const el = editorRef.current;
    if (!el || !listsEnabled) return;
    el.focus();
    document.execCommand(
      kind === 'bullet' ? 'insertUnorderedList' : 'insertOrderedList',
      false
    );
    syncFromDom();
  }

  function applyFontSize(sizeStr: string) {
    const el = editorRef.current;
    if (!el) return;
    const parsedSize = sizeStr && sizeStr !== 'clear' ? Number(sizeStr) : undefined;
    const sel = window.getSelection();
    const hasSelectionInside =
      sel &&
      sel.rangeCount > 0 &&
      !sel.isCollapsed &&
      el.contains(sel.anchorNode);

    if (hasSelectionInside && sel) {
      const range = sel.getRangeAt(0);
      const selectedFrag = range.extractContents();
      selectedFrag.querySelectorAll('[data-fs], [style]').forEach((node) => {
        const htmlNode = node as HTMLElement;
        htmlNode.removeAttribute('data-fs');
        htmlNode.style.fontSize = '';
      });
      const wrapper = document.createElement('span');
      if (parsedSize) {
        wrapper.setAttribute('data-fs', String(parsedSize));
        wrapper.style.fontSize = `${parsedSize}pt`;
      }
      wrapper.appendChild(selectedFrag);
      range.insertNode(wrapper);
      sel.removeAllRanges();
      const newRange = document.createRange();
      newRange.selectNodeContents(wrapper);
      sel.addRange(newRange);
      syncFromDom();
      return;
    }

    // Whole block fallback when nothing is highlighted
    const current = domToRuns(el);
    const updated = current.map((run) => {
      const next: InlineRun = { ...run };
      if (parsedSize) next.font_size = parsedSize;
      else delete next.font_size;
      return next;
    });
    const norm = normalizeRuns(updated);
    const finalRuns = norm.length > 0 ? norm : [{ text: '' }];
    el.innerHTML = runsToHtml(finalRuns, listsEnabled);
    lastSerializedRef.current = JSON.stringify(normalizeRuns(finalRuns));
    onChange(finalRuns);
  }

  function applyCaseTransform(mode: TextCaseMode) {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    const hasSelectionInside =
      sel &&
      sel.rangeCount > 0 &&
      !sel.isCollapsed &&
      el.contains(sel.anchorNode);

    if (hasSelectionInside && sel) {
      const selectedText = sel.toString();
      if (selectedText) {
        document.execCommand('insertText', false, transformTextCase(selectedText, mode));
        syncFromDom();
        return;
      }
    }

    const current = domToRuns(el);
    const next = transformRichTextCase(current, mode);
    el.innerHTML = runsToHtml(next, listsEnabled);
    lastSerializedRef.current = JSON.stringify(normalizeRuns(next));
    onChange(next);
  }

  function clearFormatting() {
    const el = editorRef.current;
    if (!el) return;
    const plain = domToRuns(el)
      .map((r) => r.text)
      .join('');
    const next: RichText = [{ text: plain }];
    el.innerHTML = runsToHtml(next, listsEnabled);
    lastSerializedRef.current = JSON.stringify(normalizeRuns(next));
    onChange(next);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!listsEnabled || e.key !== ' ') return;
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE || !el.contains(node)) return;

    // Don't double-trigger inside an existing <li>
    let parent: Node | null = node.parentNode;
    while (parent && parent !== el) {
      if ((parent as HTMLElement).tagName === 'LI') return;
      parent = parent.parentNode;
    }

    const beforeCaret = (node.textContent || '').slice(0, range.startOffset);
    const isBulletPrefix = beforeCaret === '-' || beforeCaret === '*' || beforeCaret === '•';
    const isNumberPrefix = /^\d{1,2}[.)]$/.test(beforeCaret);

    if (!isBulletPrefix && !isNumberPrefix) return;

    e.preventDefault();
    const delRange = document.createRange();
    delRange.setStart(node, 0);
    delRange.setEnd(node, range.startOffset);
    sel.removeAllRanges();
    sel.addRange(delRange);
    document.execCommand('delete', false);
    document.execCommand(
      isBulletPrefix ? 'insertUnorderedList' : 'insertOrderedList',
      false
    );
    syncFromDom();
  }

  function handlePaste(e: ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    const clean = compact ? plain.replace(/\r?\n+/g, ' ') : plain;
    document.execCommand('insertText', false, clean);
    syncFromDom();
    if (listsEnabled && /(^|\n)\s*(?:[-*•]|\d{1,2}[.)])\s+\S/.test(clean)) {
      const el = editorRef.current;
      if (el) {
        const parsed = domToRuns(el);
        el.innerHTML = runsToHtml(parsed, true);
      }
    }
  }

  const isEmpty = value.every((r) => !r.text);
  const alignClass =
    textAlign === 'center'
      ? 'text-center'
      : textAlign === 'right'
      ? 'text-right'
      : textAlign === 'justify'
      ? 'text-justify'
      : 'text-left';

  return (
    <div>
      {label && (
        <label className="mb-1 block text-xs font-medium text-slate-700">{label}</label>
      )}
      <div className="overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('bold');
              }}
              title="Bold (Ctrl+B)"
              className={`rounded p-1.5 transition ${
                activeBold
                  ? 'bg-brand-100 text-brand-800'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('italic');
              }}
              title="Italic (Ctrl+I)"
              className={`rounded p-1.5 transition ${
                activeItalic
                  ? 'bg-brand-100 text-brand-800'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('underline');
              }}
              title="Underline (Ctrl+U)"
              className={`rounded p-1.5 transition ${
                activeUnderline
                  ? 'bg-brand-100 text-brand-800'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>

            {listsEnabled && (
              <>
                <span className="mx-0.5 h-4 w-px bg-slate-300" />
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyList('bullet');
                  }}
                  title="Bullet list (or type - / * / • + Space)"
                  className={`rounded p-1.5 transition ${
                    activeListType === 'bullet'
                      ? 'bg-brand-100 text-brand-800'
                      : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyList('numbered');
                  }}
                  title="Numbered list (or type 1. / 1) + Space)"
                  className={`rounded p-1.5 transition ${
                    activeListType === 'numbered'
                      ? 'bg-brand-100 text-brand-800'
                      : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <span className="mx-0.5 h-4 w-px bg-slate-300" />

            <select
              aria-label="Text font size"
              defaultValue=""
              onChange={(e) => {
                applyFontSize(e.target.value);
                e.target.value = '';
              }}
              title="Apply font size (to selected text or whole block)"
              className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700"
            >
              <option value="" disabled>
                Size
              </option>
              <option value="clear">Default</option>
              {FONT_SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} pt
                </option>
              ))}
            </select>

            <div className="inline-flex items-center overflow-hidden rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyCaseTransform('upper');
                }}
                title="UPPERCASE (selection or block)"
                className="px-1.5 py-1 hover:bg-slate-100"
              >
                AA
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyCaseTransform('lower');
                }}
                title="lowercase (selection or block)"
                className="border-l border-slate-200 px-1.5 py-1 hover:bg-slate-100"
              >
                aa
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyCaseTransform('title');
                }}
                title="Title Case (selection or block)"
                className="border-l border-slate-200 px-1.5 py-1 hover:bg-slate-100"
              >
                Aa
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyCaseTransform('sentence');
                }}
                title="Sentence case (selection or block)"
                className="border-l border-slate-200 px-1.5 py-1 hover:bg-slate-100"
              >
                S.
              </button>
            </div>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                clearFormatting();
              }}
              title="Clear formatting"
              className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </button>
          </div>

          {!compact && (
            <span className="text-[10px] text-slate-400">
              {listsEnabled ? 'Tip: type - or 1. + Space for list' : 'Word styling'}
            </span>
          )}
        </div>

        <div className="relative">
          {isEmpty && (
            <span className="pointer-events-none absolute left-3 top-2.5 text-sm text-slate-400">
              {placeholder}
            </span>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={syncFromDom}
            onBlur={syncFromDom}
            onKeyDown={handleKeyDown}
            onKeyUp={refreshSelectionState}
            onMouseUp={refreshSelectionState}
            onPaste={handlePaste}
            style={
              blockFontSize
                ? { fontSize: `${Math.min(Math.max(blockFontSize, 10), 28)}px` }
                : undefined
            }
            className={`w-full px-3 py-2 text-sm text-slate-900 focus:outline-none [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-5 ${alignClass} ${
              compact ? 'min-h-[40px]' : 'min-h-[84px]'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
