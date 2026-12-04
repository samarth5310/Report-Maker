'use client';

import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { Bold, Italic } from 'lucide-react';
import { normalizeRuns } from '@/lib/reportBuilder';
import type { InlineRun, RichText } from '@/types/report';

interface RichTextEditorProps {
  value: RichText;
  onChange: (next: RichText) => void;
  placeholder?: string;
  compact?: boolean;
  externalVersion?: number;
  label?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function runsToHtml(runs: RichText): string {
  if (!Array.isArray(runs) || runs.length === 0) return '';
  return runs
    .map((run) => {
      if (!run || !run.text) return '';
      let html = escapeHtml(run.text).replace(/\n/g, '<br>');
      if (run.italic) html = `<em>${html}</em>`;
      if (run.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join('');
}

function domToRuns(root: HTMLElement): InlineRun[] {
  const out: InlineRun[] = [];

  const walk = (node: Node, bold: boolean, italic: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (txt.length > 0) {
        const chunk: InlineRun = { text: txt };
        if (bold) chunk.bold = true;
        if (italic) chunk.italic = true;
        out.push(chunk);
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'BR') {
      // Ignore Chrome's synthetic trailing <br> inside contentEditable blocks
      if (el.nextSibling !== null) {
        out.push({ text: '\n', ...(bold ? { bold: true } : {}), ...(italic ? { italic: true } : {}) });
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

    const isBlock = tag === 'DIV' || tag === 'P';
    if (isBlock && out.length > 0) {
      out.push({ text: '\n' });
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], nextBold, nextItalic);
    }
  };

  for (let i = 0; i < root.childNodes.length; i++) {
    walk(root.childNodes[i], false, false);
  }

  const cleaned = normalizeRuns(out);
  return cleaned.length > 0 ? cleaned : [{ text: '' }];
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = 'Enter formatted text (bold / italic supported)...',
  compact = false,
  externalVersion = 0,
  label,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSerializedRef = useRef<string>('');
  const [activeBold, setActiveBold] = useState(false);
  const [activeItalic, setActiveItalic] = useState(false);

  const serializedValue = JSON.stringify(normalizeRuns(value));

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const isFocused = document.activeElement === el;
    if (!isFocused && serializedValue !== lastSerializedRef.current) {
      el.innerHTML = runsToHtml(value);
      lastSerializedRef.current = serializedValue;
    }
  }, [serializedValue, value, externalVersion]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = runsToHtml(value);
    lastSerializedRef.current = JSON.stringify(normalizeRuns(value));
    // Re-sync explicitly on externalVersion resets (e.g. "Reset to auto-generated")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalVersion]);

  function refreshSelectionState() {
    try {
      setActiveBold(document.queryCommandState('bold'));
      setActiveItalic(document.queryCommandState('italic'));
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

  function applyFormat(cmd: 'bold' | 'italic') {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false);
    syncFromDom();
  }

  function handlePaste(e: ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    const clean = compact ? plain.replace(/\r?\n+/g, ' ') : plain;
    document.execCommand('insertText', false, clean);
    syncFromDom();
  }

  const isEmpty = value.every((r) => !r.text);

  return (
    <div>
      {label && (
        <label className="mb-1 block text-xs font-medium text-slate-700">{label}</label>
      )}
      <div className="overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2 py-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('bold');
              }}
              title="Bold (Ctrl+B)"
              className={`rounded p-1 transition ${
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
              className={`rounded p-1 transition ${
                activeItalic
                  ? 'bg-brand-100 text-brand-800'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            Plain text + Bold/Italic only
          </span>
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
            onKeyUp={refreshSelectionState}
            onMouseUp={refreshSelectionState}
            onPaste={handlePaste}
            className={`w-full px-3 py-2 text-sm text-slate-900 focus:outline-none ${
              compact ? 'min-h-[40px]' : 'min-h-[84px]'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
