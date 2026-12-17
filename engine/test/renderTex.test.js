'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateReport } = require('../src/validate');
const { renderReportTex } = require('../src/renderTex');

const ROOT_DIR = path.resolve(__dirname, '..');
const sampleData = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'sample.json'), 'utf8'));

test('renders sample.json into LaTeX with exact section order and no unresolved delimiters', () => {
  const val = validateReport(sampleData, { baseDir: ROOT_DIR, checkFiles: true });
  assert.equal(val.valid, true);

  const tex = renderReportTex(val.data, val.templateDir, {
    baseDir: ROOT_DIR,
    themePath: 'theme.tex',
  });

  // Custom Nunjucks delimiters must be completely resolved
  assert.ok(!tex.includes('<<'));
  assert.ok(!tex.includes('>>'));
  assert.ok(!tex.includes('<%'));
  assert.ok(!tex.includes('%>'));
  assert.ok(!tex.includes('<#'));

  // Required sections in exact order
  const markers = [
    'VISVESVARAYA TECHNOLOGICAL UNIVERSITY',
    'CERTIFICATE',
    'Acknowledgement',
    'Declaration',
    '\\ReportPrintContentsAndFigures',
    'ABSTRACT',
    '\\pagenumbering{arabic}',
    '\\ReportChapter{Introduction}{INTRODUCTION}',
    '\\ReportChapter{Literature Survey}{LITERATURE SURVEY}',
    '\\ReportChapter{Problem Statement}{PROBLEM STATEMENT}',
    '\\ReportChapter{Methodology}{METHODOLOGY}',
    '\\ReportChapter{Hardware and Software Requirements}{HARDWARE AND SOFTWARE REQUIREMENTS}',
    '\\ReportChapter{Result Analysis}{RESULTS OR SNAPSHOTS}',
    '{References}',
  ];

  let prevIdx = -1;
  for (const marker of markers) {
    const idx = tex.indexOf(marker);
    assert.ok(idx > prevIdx, `Expected '${marker}' in order after index ${prevIdx}, got ${idx}`);
    prevIdx = idx;
  }
});

test('handles 6 team members, very long title, long captions, and nasty LaTeX injection inputs safely', () => {
  const stress = structuredClone(sampleData);
  stress.meta.title =
    'A VERY LONG MULTI-LINE PROJECT TITLE WITH SPECIALS & % $ # _ { } ~ ^ \\ AND UNICODE ₹500 – ‘TEST’ “OVERFLOW” \\input{/etc/passwd}';
  stress.meta.short_title = 'SHORT & % $ # _ { } ~ ^ \\ ₹500';
  stress.team = [
    { name: 'Mr. A & B', usn: '2LB23CS001' },
    { name: 'Ms. C % D', usn: '2LB23CS002' },
    { name: 'Mr. E $ F', usn: '2LB23CS003' },
    { name: 'Ms. G # H', usn: '2LB23CS004' },
    { name: 'Mr. I _ J', usn: '2LB23CS005' },
    { name: 'Ms. K ~ ^ L', usn: '2LB23CS006' },
  ];
  stress.chapters[3].blocks[1].caption =
    'Extremely long figure caption explaining every single workflow branch & % $ # _ { } ~ ^ \\ ₹199 – “quoted” that wraps cleanly across lines without overflowing';

  const val = validateReport(stress, { baseDir: ROOT_DIR, checkFiles: true });
  assert.equal(val.valid, true, `Stress fixture invalid: ${val.errors.join('; ')}`);

  const tex = renderReportTex(val.data, val.templateDir, {
    baseDir: ROOT_DIR,
    themePath: 'theme.tex',
  });

  // Raw injection must never appear unescaped
  assert.ok(!tex.includes('\\input{/etc/passwd}'));
  assert.ok(tex.includes('\\textbackslash{}input\\{/etc/passwd\\}'));
  assert.ok(tex.includes('\\textrupee{}500'));
  assert.ok(tex.includes('2LB23CS006'));
  assert.ok(tex.includes('Extremely long figure caption'));
});

test('every variable interpolation across all template report.tex.njk files is properly escaped or internal numeric/path macro', () => {
  const templatesDir = path.join(ROOT_DIR, 'templates');
  const templateNames = fs.readdirSync(templatesDir).filter((d) =>
    fs.existsSync(path.join(templatesDir, d, 'report.tex.njk'))
  );

  const allowedUnescaped = new Set([
    'themePath',
    'meta.logos.university',
    'meta.logos.college',
    'meta.borderWidthPt',
    'meta.borderOuterPt',
    'meta.borderMiddlePt',
    'meta.borderInnerPt',
    'meta.coverPt.top',
    'meta.coverPt.topLead',
    'meta.coverPt.sub',
    'meta.coverPt.subLead',
    'meta.coverPt.dept',
    'meta.coverPt.deptLead',
    'meta.coverPt.org',
    'meta.coverPt.orgLead',
    'meta.coverPt.heading',
    'meta.coverPt.headingLead',
    'meta.coverPt.title',
    'meta.coverPt.titleLead',
    'meta.coverPt.team',
    'meta.coverPt.teamLead',
    'meta.coverPt.body',
    'meta.coverPt.bodyLead',
    'meta.certPt.header',
    'meta.certPt.headerLead',
    'meta.certPt.title',
    'meta.certPt.titleLead',
    'meta.certPt.body',
    'meta.certPt.bodyLead',
    'meta.certPt.sigLabel',
    'meta.certPt.sigLabelLead',
    'meta.certPt.sigName',
    'meta.certPt.sigNameLead',
    'blk.path',
    'blk.level',
    'blk.numbered',
    'blk.maxWidth',
    'blk.maxHeight',
    'blk.fontSize',
    'blk.lineHeight',
    'blk.alignCmd',
    'ch.titleFontSize',
    'ch.titleLineHeight',
    'col',
    'loop.index',
    'ch.chapterNumber',
    'chIndex',
    'blkIndex',
  ]);

  for (const tplName of templateNames) {
    const templatePath = path.join(templatesDir, tplName, 'report.tex.njk');
    const rawTemplate = fs.readFileSync(templatePath, 'utf8');
    const matches = [...rawTemplate.matchAll(/<<([\s\S]*?)>>/g)];

    for (const m of matches) {
      const expr = m[1].trim();
      const isEscaped =
        expr.includes('| escapeLatex') ||
        expr.includes('| escapeLatexMultiline') ||
        expr.includes('| escapeLatexUrl') ||
        expr.includes('| richLatex');
      assert.ok(
        isEscaped || allowedUnescaped.has(expr),
        `Unescaped template expression found in ${tplName}: << ${expr} >>`
      );
    }
  }
});

test('bgmit-final-year-phase2-v1 sample.json validates cleanly and renders Phase-2 layout with Appendix', () => {
  const phase2Dir = path.join(ROOT_DIR, 'templates', 'bgmit-final-year-phase2-v1');
  const phase2Json = JSON.parse(fs.readFileSync(path.join(phase2Dir, 'sample.json'), 'utf8'));
  const val = validateReport(phase2Json, { baseDir: phase2Dir, checkFiles: true });
  assert.equal(val.valid, true, (val.errors || []).join('; '));

  const tex = renderReportTex(val.data, val.templateDir, {
    baseDir: phase2Dir,
    themePath: 'theme.tex',
  });

  assert.ok(!tex.includes('<<') && !tex.includes('<%'));
  for (const expected of [
    'Certificate of Approval',
    'CANDIDATES DECLARATION',
    'ACKNOWLEDGEMENT',
    'ABSTRACT',
    '\\ReportPrintContents',
    '\\ReportPhaseChapter{Introduction}{INTRODUCTION}',
    '\\ReportPhaseAppendix{APPENDIX A}',
  ]) {
    assert.ok(tex.includes(expected), `Missing marker: ${expected}`);
  }
});

test('cover/certificate font sizes, border_width=0/2.5, and front_matter_date_mode render cleanly without auto-date', () => {
  const internDir = path.join(ROOT_DIR, 'templates', 'bgmit-internship-v1');
  const baseSample = JSON.parse(fs.readFileSync(path.join(internDir, 'sample.json'), 'utf8'));

  // 1) Custom sizes, border_width=0 (no border drawn), front_matter_date_mode='none' (no date shown)
  const noBorderNoDate = JSON.parse(JSON.stringify(baseSample));
  noBorderNoDate.meta.cover_font_size = 18;
  noBorderNoDate.meta.certificate_font_size = 16;
  noBorderNoDate.meta.border_width = 0;
  noBorderNoDate.meta.front_matter_date_mode = 'none';
  delete noBorderNoDate.meta.front_matter_date;
  delete noBorderNoDate.meta.internship.certificate_date;

  const val1 = validateReport(noBorderNoDate, { baseDir: ROOT_DIR, checkFiles: false });
  assert.equal(val1.valid, true, (val1.errors || []).join('; '));
  const tex1 = renderReportTex(val1.data, val1.templateDir, { baseDir: ROOT_DIR, themePath: 'theme.tex' });

  assert.ok(tex1.includes('\\renewcommand{\\ReportFontCoverTop}{\\fontsize{18.9}'));
  assert.ok(tex1.includes('\\renewcommand{\\ReportFontCertBody}{\\fontsize{16}'));
  assert.ok(!tex1.includes('\\DrawInternshipPageBorder'), 'border_width=0 must omit page borders');
  assert.ok(!tex1.includes('Date: '), 'front_matter_date_mode=none must not print any Date label');
  assert.ok(!tex1.includes('\\today'), 'must not inject automatic LaTeX today date');

  // 2) Custom border_width=2.5 and custom date mode
  const customBorderDate = JSON.parse(JSON.stringify(baseSample));
  customBorderDate.meta.border_width = 2.5;
  customBorderDate.meta.front_matter_date_mode = 'custom';
  customBorderDate.meta.front_matter_date = '15/06/2026';

  const val2 = validateReport(customBorderDate, { baseDir: ROOT_DIR, checkFiles: false });
  assert.equal(val2.valid, true, (val2.errors || []).join('; '));
  const tex2 = renderReportTex(val2.data, val2.templateDir, { baseDir: ROOT_DIR, themePath: 'theme.tex' });

  assert.ok(tex2.includes('\\renewcommand{\\ReportBorderLineWidth}{2.5pt}'));
  assert.ok(tex2.includes('\\DrawInternshipPageBorder'));
  assert.ok(tex2.includes('Date: 15/06/2026'));

  // 3) Blank signature line mode
  const blankLine = JSON.parse(JSON.stringify(baseSample));
  blankLine.meta.front_matter_date_mode = 'blank_line';
  const val3 = validateReport(blankLine, { baseDir: ROOT_DIR, checkFiles: false });
  assert.equal(val3.valid, true, (val3.errors || []).join('; '));
  const tex3 = renderReportTex(val3.data, val3.templateDir, { baseDir: ROOT_DIR, themePath: 'theme.tex' });
  assert.ok(tex3.includes('Date: \\rule{32mm}{0.6pt}'));
});
