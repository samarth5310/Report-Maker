'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  renderRichTextToLatex,
  richTextToPlainString,
} = require('../src/escapeLatex');
const { renderReportTex } = require('../src/renderTex');
const { validateReport } = require('../src/validate');
const { parseCompileError } = require('../src/compilePdf');

const ROOT_DIR = path.resolve(__dirname, '..');
const SAMPLE_JSON_PATH = path.join(ROOT_DIR, 'sample.json');
const TEMPLATE_DIR = path.join(ROOT_DIR, 'templates', 'bgmit-mini-project-v1');

test('renderRichTextToLatex renders plain text and bold/italic inline runs safely', () => {
  const plain = renderRichTextToLatex('Plain 100% & ₹50 \\raw');
  assert.equal(plain, 'Plain 100\\% \\& \\textrupee{}50 \\textbackslash{}raw');

  const rich = renderRichTextToLatex([
    { text: 'Normal ' },
    { text: 'Bold & 50%', bold: true },
    { text: ' and ' },
    { text: 'Italic $x$', italic: true },
    { text: ' + ' },
    { text: 'Both \\cmd', bold: true, italic: true },
  ]);

  assert.equal(
    rich,
    'Normal \\textbf{Bold \\& 50\\%} and \\textit{Italic \\$x\\$} + \\textbf{\\textit{Both \\textbackslash{}cmd}}'
  );

  assert.equal(
    richTextToPlainString([
      { text: 'Hello ' },
      { text: 'World', bold: true },
    ]),
    'Hello World'
  );
});

test('Phase 2 structured rich text, editable ack/declaration, and watermark render cleanly', () => {
  const base = JSON.parse(fs.readFileSync(SAMPLE_JSON_PATH, 'utf8'));
  base.acknowledgement_paragraphs = [
    [{ text: 'Custom ack with ' }, { text: 'bold gratitude', bold: true }, { text: ' & 100%.' }],
  ];
  base.declaration_text = [
    { text: 'We hereby declare ' },
    { text: 'original work', italic: true },
    { text: ' for academic year 2025-26.' },
  ];
  base.abstract = [
    [{ text: 'Structured abstract with ' }, { text: 'TypeScript', bold: true }],
  ];
  base.chapters[0].blocks = [
    {
      type: 'paragraph',
      text: [{ text: 'First paragraph ' }, { text: 'bold \\inject', bold: true }],
    },
    {
      type: 'list',
      style: 'bullet',
      items: [[{ text: 'Bullet ' }, { text: 'italic item', italic: true }]],
    },
    {
      type: 'summary',
      text: [[{ text: 'Summary ' }, { text: 'takeaway ₹200', bold: true }]],
    },
  ];

  const validation = validateReport(base, { baseDir: ROOT_DIR, checkFiles: true });
  assert.equal(validation.valid, true, validation.errors.join('; '));

  const tex = renderReportTex(validation.data, TEMPLATE_DIR, {
    watermark: 'DRAFT & PREVIEW',
  });
  assert.ok(tex.includes('\\DrawReportWatermark{DRAFT \\& PREVIEW}'));
  assert.ok(tex.includes('\\textbf{bold gratitude} \\& 100\\%'));
  assert.ok(tex.includes('\\textit{original work}'));
  assert.ok(tex.includes('\\textbf{TypeScript}'));
  assert.ok(tex.includes('\\textbf{bold \\textbackslash{}inject}'));
  assert.ok(tex.includes('\\textit{italic item}'));
  assert.ok(tex.includes('\\textbf{takeaway \\textrupee{}200}'));
});

test('parseCompileError maps LaTeX line errors back to the nearest @FIELD marker', () => {
  const sampleTex = [
    '\\begin{document}',
    '% @FIELD:meta.title|STEP:1',
    '\\textbf{My Report}',
    '% @FIELD:chapters[2].blocks[1]|STEP:6',
    '\\includegraphics{missing.png}',
    '\\end{document}',
  ].join('\n');

  const sampleLog = [
    '! LaTeX Error: File `missing.png\' not found.',
    'See the LaTeX manual or LaTeX Companion for explanation.',
    'l.5 \\includegraphics{missing.png}',
    'Here is how much of TeX\'s memory you used:',
  ].join('\n');

  const mapped = parseCompileError(sampleTex, sampleLog);
  assert.ok(mapped && Array.isArray(mapped.details) && mapped.details.length >= 1);
  assert.equal(mapped.details[0].field, 'chapters[2].blocks[1]');
  assert.equal(mapped.details[0].step, 6);
  assert.ok(mapped.details[0].reason.includes('missing.png'));
});
