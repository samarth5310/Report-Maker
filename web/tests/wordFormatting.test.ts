import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReportJson,
  createBlankWizardState,
  normalizeRuns,
  splitRichParagraphRunsIntoSegments,
  transformRichTextCase,
  transformTextCase,
  validateWizardState,
} from '../src/lib/reportBuilder';
import { buildReportDocx } from '../src/lib/docxBuilder';

test('splitRichParagraphRunsIntoSegments auto-detects bullet (-, *, •) and numbered (1., 2)) lines cleanly', () => {
  const mixed = [
    { text: 'Intro real-world overview sentence.\n- ', bold: false },
    { text: 'First bullet', bold: true },
    { text: '\n* Second bullet\n• Third bullet\n1. Step one\n2) Step two\nClosing note.' },
  ];

  const segments = splitRichParagraphRunsIntoSegments(mixed);
  assert.equal(segments.length, 4);

  assert.equal(segments[0].kind, 'paragraph');
  if (segments[0].kind === 'paragraph') {
    assert.equal(segments[0].text[0].text, 'Intro real-world overview sentence.');
  }

  assert.equal(segments[1].kind, 'list');
  if (segments[1].kind === 'list') {
    assert.equal(segments[1].style, 'bullet');
    assert.equal(segments[1].items.length, 3);
    assert.equal(segments[1].items[0][0].text, 'First bullet');
    assert.equal(segments[1].items[0][0].bold, true);
    assert.equal(segments[1].items[1][0].text, 'Second bullet');
    assert.equal(segments[1].items[2][0].text, 'Third bullet');
  }

  assert.equal(segments[2].kind, 'list');
  if (segments[2].kind === 'list') {
    assert.equal(segments[2].style, 'numbered');
    assert.equal(segments[2].items.length, 2);
    assert.equal(segments[2].items[0][0].text, 'Step one');
    assert.equal(segments[2].items[1][0].text, 'Step two');
  }

  assert.equal(segments[3].kind, 'paragraph');
  if (segments[3].kind === 'paragraph') {
    assert.equal(segments[3].text[0].text, 'Closing note.');
  }
});

test('transformTextCase & transformRichTextCase support upper, lower, title, and sentence while preserving styles', () => {
  assert.equal(transformTextCase('study of ai in healthcare', 'upper'), 'STUDY OF AI IN HEALTHCARE');
  assert.equal(transformTextCase('STUDY OF AI', 'lower'), 'study of ai');
  assert.equal(transformTextCase('study of ai in healthcare', 'title'), 'Study of Ai in Healthcare');
  assert.equal(transformTextCase('hello WORLD. next LINE!', 'sentence'), 'Hello world. Next line!');

  const styled = [
    { text: 'hello ', bold: true, underline: true, font_size: 14 },
    { text: 'world', italic: true },
  ];
  const upperRuns = transformRichTextCase(styled, 'upper');
  assert.equal(upperRuns[0].text, 'HELLO ');
  assert.equal(upperRuns[0].bold, true);
  assert.equal(upperRuns[0].underline, true);
  assert.equal(upperRuns[0].font_size, 14);
  assert.equal(upperRuns[1].text, 'WORLD');
  assert.equal(upperRuns[1].italic, true);
});

test('Word formatting (font_size, underline, heading align/italic, auto-lists) builds valid reportJson & exports .docx', async () => {
  const state = createBlankWizardState('Word Formatting Verification');
  state.chapters[0].title_font_size = 18;
  state.chapters[0].blocks = [
    {
      id: 'blk-h1',
      type: 'heading',
      level: 1,
      text: 'Custom Styled Heading',
      numbered: true,
      font_size: 16,
      align: 'center',
      italic: true,
      underline: true,
    },
    {
      id: 'blk-p1',
      type: 'paragraph',
      font_size: 13,
      align: 'left',
      text: normalizeRuns([
        { text: 'Styled text with ' },
        { text: 'underline and custom size', underline: true, font_size: 14 },
        { text: '\n- Bullet A\n- Bullet B' },
      ]),
    },
  ];

  const wizardCheck = validateWizardState(state);
  assert.equal(wizardCheck.valid, true, JSON.stringify(wizardCheck.errors));

  const reportJson = buildReportJson(state) as {
    chapters: Array<{ title_font_size?: number; blocks: Array<Record<string, unknown>> }>;
  };
  assert.equal(reportJson.chapters[0].title_font_size, 18);
  assert.equal(reportJson.chapters[0].blocks.length, 3);
  assert.equal(reportJson.chapters[0].blocks[0].font_size, 16);
  assert.equal(reportJson.chapters[0].blocks[0].align, 'center');
  assert.equal(reportJson.chapters[0].blocks[0].italic, true);
  assert.equal(reportJson.chapters[0].blocks[0].underline, true);
  assert.equal(reportJson.chapters[0].blocks[1].type, 'paragraph');
  assert.equal(reportJson.chapters[0].blocks[2].type, 'list');
  assert.equal(reportJson.chapters[0].blocks[2].style, 'bullet');

  const docxBuf = await buildReportDocx(state);
  assert.ok(Buffer.isBuffer(docxBuf) && docxBuf.byteLength > 2000);
});

test('cover_font_size, certificate_font_size, border_width, and front_matter_date_mode serialize and export to DOCX', async () => {
  const state = createBlankWizardState('Front Matter Styling Test');
  state.meta.template = 'bgmit-internship-v1';
  state.meta.report_type = 'Internship';
  state.meta.department = 'Computer Science & Engineering';
  state.meta.academic_year = '2025-2026';
  state.meta.internship = {
    organization: 'Acme Tech',
    industry_supervisor: 'Jane Doe',
    industry_supervisor_role: 'Engineering Lead',
    internship_coordinator: 'Prof. Coordinator',
    certificate_date: '',
    university_address: 'Jnana Sangama, Belagavi 590018',
  };
  state.meta.cover_font_size = 18;
  state.meta.certificate_font_size = 16;
  state.meta.border_width = 0;
  state.meta.front_matter_date_mode = 'none';
  state.meta.front_matter_date = '';

  const check1 = validateWizardState(state);
  assert.equal(check1.valid, true, JSON.stringify(check1.errors));

  const jsonNoDate = buildReportJson(state) as { meta: Record<string, unknown> };
  assert.equal(jsonNoDate.meta.cover_font_size, 18);
  assert.equal(jsonNoDate.meta.certificate_font_size, 16);
  assert.equal(jsonNoDate.meta.border_width, 0);
  assert.equal(jsonNoDate.meta.front_matter_date_mode, 'none');
  assert.equal(jsonNoDate.meta.front_matter_date, undefined);

  const docxNoBorder = await buildReportDocx(state);
  assert.ok(Buffer.isBuffer(docxNoBorder) && docxNoBorder.byteLength > 2000);

  state.meta.border_width = 2.5;
  state.meta.front_matter_date_mode = 'custom';
  state.meta.front_matter_date = '15/06/2026';

  const check2 = validateWizardState(state);
  assert.equal(check2.valid, true, JSON.stringify(check2.errors));

  const jsonWithDate = buildReportJson(state) as { meta: Record<string, unknown> };
  assert.equal(jsonWithDate.meta.border_width, 2.5);
  assert.equal(jsonWithDate.meta.front_matter_date_mode, 'custom');
  assert.equal(jsonWithDate.meta.front_matter_date, '15/06/2026');

  const docxWithBorder = await buildReportDocx(state);
  assert.ok(Buffer.isBuffer(docxWithBorder) && docxWithBorder.byteLength > 2000);
});
