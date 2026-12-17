'use strict';

/**
 * Escapes arbitrary user-supplied text for safe inclusion in XeLaTeX documents.
 *
 * Covers all 10 LaTeX special characters (& % $ # _ { } ~ ^ \), angle brackets (< >),
 * Unicode punctuation/currency required by the spec (₹, –, —, ‘, ’, “, ”),
 * non-breaking spaces/hyphens, zero-width characters, and ASCII control characters.
 *
 * Uses a single-pass regex replacement so generated LaTeX commands (such as
 * `\textbackslash{}`) are never double-escaped.
 */
const LATEX_REPLACEMENTS = {
  '\\': '\\textbackslash{}',
  '&': '\\&',
  '%': '\\%',
  '$': '\\$',
  '#': '\\#',
  '_': '\\_',
  '{': '\\{',
  '}': '\\}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
  '₹': '\\textrupee{}',
  '–': '\\textendash{}',
  '—': '\\textemdash{}',
  '‘': '\\textquoteleft{}',
  '’': '\\textquoteright{}',
  '“': '\\textquotedblleft{}',
  '”': '\\textquotedblright{}',
  '\u2011': '-', // non-breaking hyphen -> standard hyphen (safe across fonts)
  '\u00A0': '~', // non-breaking space
  '\u200B': '',  // zero-width space
  '\uFEFF': '',  // BOM / zero-width no-break space
  '×': '\\texttimes{}',
  '…': '\\textellipsis{}',
  '°': '\\textdegree{}',
  '•': '\\textbullet{}',
};

const SPECIAL_CHAR_REGEX = /[\\&%$#_{}~^<>₹–—‘’“”\u2011\u00A0\u200B\uFEFF×…°•]/g;
const CONTROL_CHAR_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

/**
 * Escapes text for inline or single-paragraph LaTeX contexts.
 * Newlines are normalized to spaces so stray blank lines cannot break
 * LaTeX command arguments such as \textbf{...} or \caption{...}.
 *
 * @param {unknown} input
 * @param {{ preserveLineBreaks?: boolean }} [options]
 * @returns {string}
 */
function escapeLatex(input, options = {}) {
  if (input === null || input === undefined) {
    return '';
  }

  let str = String(input)
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHAR_REGEX, '');

  if (options.preserveLineBreaks) {
    str = str.replace(/\n+/g, '\n');
    const lines = str.split('\n').map((line) =>
      line.replace(SPECIAL_CHAR_REGEX, (ch) => LATEX_REPLACEMENTS[ch])
    );
    return lines.join('\\\\\n');
  }

  str = str.replace(/[\n\t]+/g, ' ');
  return str.replace(SPECIAL_CHAR_REGEX, (ch) => LATEX_REPLACEMENTS[ch]);
}

/**
 * Renders either a plain string OR structured inline runs (`{ text, bold?, italic? }[]`)
 * into safe LaTeX. Every leaf text string goes through `escapeLatex()`, so raw user
 * LaTeX is never emitted.
 *
 * @param {string | Array<{ text: string, bold?: boolean, italic?: boolean }>} value
 * @returns {string}
 */
function renderRichTextToLatex(value) {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return escapeLatex(value);
  }
  if (!Array.isArray(value)) {
    return escapeLatex(String(value));
  }

  return value
    .map((run) => {
      if (!run || typeof run !== 'object') {
        return escapeLatex(run);
      }
      const escaped = escapeLatex(run.text || '');
      if (!escaped) return '';
      let out = escaped;
      if (run.bold && run.italic) {
        out = `\\textbf{\\textit{${out}}}`;
      } else if (run.bold) {
        out = `\\textbf{${out}}`;
      } else if (run.italic) {
        out = `\\textit{${out}}`;
      }
      if (run.underline) {
        out = `\\uline{${out}}`;
      }
      if (
        typeof run.font_size === 'number' &&
        Number.isFinite(run.font_size) &&
        run.font_size >= 8 &&
        run.font_size <= 36
      ) {
        const sz = Math.round(run.font_size * 10) / 10;
        const lead = Math.round(sz * 1.35 * 10) / 10;
        out = `{\\fontsize{${sz}}{${lead}}\\selectfont ${out}}`;
      }
      return out;
    })
    .join('');
}

/**
 * Extracts plain text from either a string or an array of inline runs.
 *
 * @param {string | Array<{ text: string }>} value
 * @returns {string}
 */
function richTextToPlainString(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((r) => (r && typeof r === 'object' ? String(r.text || '') : String(r || '')))
      .join('');
  }
  return value === null || value === undefined ? '' : String(value);
}

/**
 * Escapes a URL safely for colored visible URL text in XeLaTeX.
 *
 * @param {unknown} url
 * @returns {string}
 */
function escapeLatexUrl(url) {
  if (url === null || url === undefined) {
    return '';
  }
  const clean = String(url)
    .replace(/[\r\n\t]/g, '')
    .replace(CONTROL_CHAR_REGEX, '')
    .trim();

  const escaped = escapeLatex(clean).replace(/([/?&=])/g, '$1\\allowbreak{}');
  return `{\\hyphenpenalty=10000\\exhyphenpenalty=10000 ${escaped}}`;
}

/**
 * Splits a string or string array into clean non-empty plain paragraphs.
 *
 * @param {string | string[]} value
 * @returns {string[]}
 */
function normalizeParagraphs(value) {
  if (Array.isArray(value)) {
    return value
      .map((p) => String(p).trim())
      .filter((p) => p.length > 0);
  }
  if (typeof value === 'string') {
    return value
      .replace(/\r\n?/g, '\n')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
  }
  return [];
}

/**
 * Normalizes a string, InlineRun[], or array of (string | InlineRun[]) paragraphs
 * into an array of rich-text paragraphs ready for `renderRichTextToLatex`.
 *
 * @param {unknown} value
 * @returns {Array<string | Array<{ text: string, bold?: boolean, italic?: boolean }>>}
 */
function normalizeRichParagraphs(value) {
  if (typeof value === 'string') {
    return normalizeParagraphs(value);
  }
  if (!Array.isArray(value) || value.length === 0) {
    return [];
  }
  // Single paragraph represented directly as InlineRun[]
  if (value.every((el) => el && typeof el === 'object' && !Array.isArray(el) && 'text' in el)) {
    const plain = richTextToPlainString(value).trim();
    return plain.length > 0 ? [value] : [];
  }
  // Array of paragraphs (each element is string or InlineRun[])
  return value.filter((p) => richTextToPlainString(p).trim().length > 0);
}

/**
 * Splits a reference entry into text + optional URL segments without ever
 * emitting unescaped raw LaTeX.
 *
 * @param {string | { text: string, url?: string }} ref
 * @returns {{ parts: Array<{ type: 'text' | 'url', value: string }> }}
 */
function parseReferenceParts(ref) {
  if (ref && typeof ref === 'object') {
    const parts = [];
    if (ref.text) {
      parts.push({ type: 'text', value: String(ref.text) });
    }
    if (ref.url) {
      parts.push({ type: 'url', value: String(ref.url) });
    }
    return { parts };
  }

  const raw = String(ref || '');
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = urlRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: raw.slice(lastIndex, match.index) });
    }
    let urlVal = match[1];
    let trailing = '';
    while (urlVal.length > 0 && /[.,;)]$/.test(urlVal)) {
      trailing = urlVal.slice(-1) + trailing;
      urlVal = urlVal.slice(0, -1);
    }
    parts.push({ type: 'url', value: urlVal });
    if (trailing) {
      parts.push({ type: 'text', value: trailing });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    parts.push({ type: 'text', value: raw.slice(lastIndex) });
  }

  return { parts };
}

module.exports = {
  escapeLatex,
  renderRichTextToLatex,
  richTextToPlainString,
  escapeLatexUrl,
  normalizeParagraphs,
  normalizeRichParagraphs,
  parseReferenceParts,
  LATEX_REPLACEMENTS,
};
