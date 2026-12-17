'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  escapeLatex,
  escapeLatexUrl,
  normalizeParagraphs,
  parseReferenceParts,
  renderRichTextToLatex,
} = require('../src/escapeLatex');

test('escapeLatex escapes all 10 LaTeX special characters without double-escaping', () => {
  const input = 'A & B 100% $50 #1 _var {x} ~ ^ \\end';
  const out = escapeLatex(input);

  assert.equal(
    out,
    'A \\& B 100\\% \\$50 \\#1 \\_var \\{x\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{}end'
  );
  // Ensure backslashes created by escaping braces were NOT re-escaped into \textbackslash{}
  assert.ok(!out.includes('\\textbackslash{}\\{'));
});

test('escapeLatex escapes required Unicode symbols (₹, –, —, ‘, ’, “, ”)', () => {
  const input = 'Price: ₹150 – ₹200 — ‘best’ “deal”';
  const out = escapeLatex(input);

  assert.equal(
    out,
    'Price: \\textrupee{}150 \\textendash{} \\textrupee{}200 \\textemdash{} \\textquoteleft{}best\\textquoteright{} \\textquotedblleft{}deal\\textquotedblright{}'
  );
});

test('escapeLatex neutralizes LaTeX injection and nasty control characters', () => {
  const nasty = [
    '\\input{/etc/passwd}',
    '\\immediate\\write18{rm -rf /}',
    '$$E = mc^2$$',
    '% comment should not eat rest of line',
    'text\u0000\u0007\u001bwith\u200Bzwsp and non\u2011breaking',
    'angle <script>alert(1)</script>',
  ].join(' | ');

  const out = escapeLatex(nasty);

  assert.ok(!out.includes('\\input'));
  assert.ok(!out.includes('\\write18'));
  assert.ok(!out.includes('$$'));
  assert.ok(out.includes('\\textbackslash{}input\\{/etc/passwd\\}'));
  assert.ok(out.includes('\\textbackslash{}immediate\\textbackslash{}write18\\{rm -rf /\\}'));
  assert.ok(out.includes('\\$\\$E = mc\\textasciicircum{}2\\$\\$'));
  assert.ok(out.includes('\\% comment'));
  assert.ok(!out.includes('\u0000'));
  assert.ok(!out.includes('\u200B'));
  assert.ok(!out.includes('\u2011'));
  assert.ok(out.includes('non-breaking'));
  assert.ok(out.includes('\\textless{}script\\textgreater{}'));
});

test('escapeLatex handles newlines safely in inline vs multiline mode', () => {
  assert.equal(escapeLatex('line1\r\n\r\nline2'), 'line1 line2');
  assert.equal(
    escapeLatex('line1 & a\r\nline2 % b', { preserveLineBreaks: true }),
    'line1 \\& a\\\\\nline2 \\% b'
  );
});

test('escapeLatex handles null, undefined, numbers, and empty strings', () => {
  assert.equal(escapeLatex(null), '');
  assert.equal(escapeLatex(undefined), '');
  assert.equal(escapeLatex(''), '');
  assert.equal(escapeLatex(42), '42');
});

test('escapeLatexUrl escapes special characters in nasty URLs and allows breakable delimiters', () => {
  const nastyUrl = 'https://example.com/search?q=a&b=100%#top_1~{test}^\\';
  const out = escapeLatexUrl(nastyUrl);

  assert.ok(out.includes('\\hyphenpenalty=10000'));
  assert.ok(out.includes('https:/\\allowbreak{}/\\allowbreak{}example.com'));
  assert.ok(out.includes('\\&\\allowbreak{}b=\\allowbreak{}100\\%\\#top\\_1\\textasciitilde{}\\{test\\}\\textasciicircum{}\\textbackslash{}'));
});

test('normalizeParagraphs splits strings and cleans arrays', () => {
  assert.deepEqual(normalizeParagraphs('One\n\nTwo\r\n\r\n  '), ['One', 'Two']);
  assert.deepEqual(normalizeParagraphs(['  First ', '', 'Second']), ['First', 'Second']);
});

test('parseReferenceParts separates URLs and strips trailing punctuation', () => {
  const parsed = parseReferenceParts('Docs: https://supabase.com/docs.');
  assert.deepEqual(parsed.parts, [
    { type: 'text', value: 'Docs: ' },
    { type: 'url', value: 'https://supabase.com/docs' },
    { type: 'text', value: '.' },
  ]);
});

test('escapeLatex neutralizes split null bytes, nested backslashes, TeX hex tricks, and 100k strings safely', () => {
  const splitCmd = '\\in\u0000put{/etc/passwd} \\\\write18{calc} ^^^^0041';
  const out = escapeLatex(splitCmd);
  assert.ok(!out.includes('\u0000'));
  assert.ok(!out.includes('\\input'));
  assert.ok(!out.includes('\\write18'));
  assert.ok(!out.includes('^^^^'));
  assert.ok(out.includes('\\textbackslash{}input\\{/etc/passwd\\}'));
  assert.ok(out.includes('\\textbackslash{}\\textbackslash{}write18\\{calc\\}'));
  assert.ok(out.includes('\\textasciicircum{}\\textasciicircum{}'));

  const huge = 'Test & 50% \\write18 ₹99 – — ‘hi’ “yo” '.repeat(3000); // > 100k chars
  const start = Date.now();
  const hugeOut = escapeLatex(huge);
  const elapsed = Date.now() - start;
  assert.ok(hugeOut.length > huge.length);
  assert.ok(!hugeOut.includes('\\write18'));
  assert.ok(elapsed < 1000, `Expected linear-time escaping (<1s), took ${elapsed}ms`);
});

test('renderRichTextToLatex supports underline and bounded font_size safely', () => {
  const latex = renderRichTextToLatex([
    { text: 'Lead & ', bold: true, underline: true },
    { text: 'Scaled 16pt', italic: true, font_size: 16 },
  ]);
  assert.equal(
    latex,
    '\\uline{\\textbf{Lead \\& }}{\\fontsize{16}{21.6}\\selectfont \\textit{Scaled 16pt}}'
  );
});
