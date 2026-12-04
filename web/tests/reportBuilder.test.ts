import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  BUNDLED_COLLEGE_LOGO,
  BUNDLED_UNIVERSITY_LOGO,
  buildAutoAcknowledgement,
  buildAutoDeclaration,
  buildReportJson,
  computeFigureNumbers,
  createBlankWizardState,
  hydrateWizardState,
  validateWizardState,
} from '../src/lib/reportBuilder';

const require = createRequire(import.meta.url);
const { validateReport } = require(path.resolve(
  __dirname,
  '..',
  '..',
  'engine',
  'src',
  'validate.js'
));

test('createBlankWizardState produces schema-valid reportJson with bundled logos', () => {
  const state = createBlankWizardState('Dish-Centric Price Comparison Platform');
  const reportJson = buildReportJson(state);

  assert.equal((reportJson.meta as Record<string, unknown>).short_title, 'DISH-CENTRIC PRICE COMPARISON PLATFORM');
  assert.deepEqual((reportJson.meta as { logos: unknown }).logos, {
    university: BUNDLED_UNIVERSITY_LOGO,
    college: BUNDLED_COLLEGE_LOGO,
  });

  const engineResult = validateReport(reportJson, { checkFiles: false });
  assert.equal(engineResult.valid, true, engineResult.errors.join('; '));
});

test('buildReportJson handles rich bold/italic runs, custom ack/declaration, tables, figures, and empty optional URLs cleanly', () => {
  const state = createBlankWizardState('Multi-Restaurant Food Discovery & Ordering');
  state.team = [
    { id: 'm1', name: 'Mr. Samarth Kulkarni', usn: '2lb23cs074' },
    { id: 'm2', name: 'Ms. Veena Petkar', usn: '2lb24cs409' },
  ];
  state.acknowledgement_custom_mode = true;
  state.acknowledgement_paragraphs = [
    [{ text: 'We thank ' }, { text: 'Prof. Ramesh', bold: true }, { text: ' & HOD.' }],
  ];
  state.declaration_custom_mode = true;
  state.declaration_text = [{ text: 'Original work by ' }, { text: 'team', italic: true }];

  state.chapters = [
    {
      id: 'c1',
      title: 'Methodology & Results',
      blocks: [
        { id: 'h1', type: 'heading', level: 1, text: 'Workflow', numbered: true },
        {
          id: 'p1',
          type: 'paragraph',
          text: [
            { text: 'Normal text ' },
            { text: 'bold \\raw', bold: true },
            { text: ' ', bold: true },
            { text: 'more bold', bold: true },
          ],
        },
        {
          id: 'l1',
          type: 'list',
          style: 'bullet',
          items: [[{ text: 'First ' }, { text: 'italic', italic: true }]],
        },
        {
          id: 't1',
          type: 'table',
          caption: '',
          headers: ['Paper', 'Year'],
          rows: [[[{ text: 'Paper A', bold: true }], [{ text: '2024' }]]],
        },
        {
          id: 'f1',
          type: 'figure',
          path: 'asset://u1/r1/login.png',
          caption: 'Login Screen',
        },
        {
          id: 's1',
          type: 'summary',
          text: [[{ text: 'Summary paragraph.' }]],
        },
      ],
    },
  ];
  state.references = [
    { id: 'r1', text: 'IEEE Paper 2024', url: '' },
    { id: 'r2', text: 'Supabase Docs', url: 'https://supabase.com/docs' },
  ];

  const wizardValidation = validateWizardState(state);
  assert.equal(wizardValidation.valid, true, wizardValidation.errors.map((e) => e.reason).join('; '));

  const built = buildReportJson(state);
  // USNs normalized to uppercase
  assert.equal((built.team as Array<{ usn: string }>)[0].usn, '2LB23CS074');
  // Adjacent identical bold runs coalesced
  const pBlock = ((built.chapters as Array<{ blocks: Array<{ text: unknown }> }>)[0].blocks[1].text) as Array<{
    text: string;
    bold?: boolean;
  }>;
  assert.equal(pBlock[1].text, 'bold \\raw more bold');
  assert.equal(pBlock[1].bold, true);
  // Reference with empty url omits the optional url field rather than breaking schema minLength:1
  const refs = built.references as Array<{ text: string; url?: string }>;
  assert.equal('url' in refs[0], false);
  assert.equal(refs[1].url, 'https://supabase.com/docs');

  const engineValidation = validateReport(built, { checkFiles: false });
  assert.equal(engineValidation.valid, true, engineValidation.errors.join('; '));
});

test('computeFigureNumbers resets numbering per chapter (Fig 1.1, Fig 2.1, Fig 2.2)', () => {
  const map = computeFigureNumbers([
    {
      id: 'c1',
      title: 'Ch 1',
      blocks: [{ id: 'figA', type: 'figure', path: 'a.png', caption: 'A' }],
    },
    {
      id: 'c2',
      title: 'Ch 2',
      blocks: [
        { id: 'p', type: 'paragraph', text: [{ text: 'text' }] },
        { id: 'figB', type: 'figure', path: 'b.png', caption: 'B' },
        { id: 'figC', type: 'figure', path: 'c.png', caption: 'C' },
      ],
    },
  ]);

  assert.equal(map.get('figA'), 'Fig 1.1');
  assert.equal(map.get('figB'), 'Fig 2.1');
  assert.equal(map.get('figC'), 'Fig 2.2');
});

test('validateWizardState emits live overflow warnings and hard errors accurately', () => {
  const state = createBlankWizardState('A'.repeat(150));
  state.meta.short_title = 'B'.repeat(60);
  state.team = Array.from({ length: 6 }, (_, i) => ({
    id: `m${i}`,
    name: `Student ${i + 1}`,
    usn: `2LB23CS00${i + 1}`,
  }));
  state.chapters[0].blocks.push({
    id: 'fig1',
    type: 'figure',
    path: 'bundled://fig-login.png',
    caption: 'C'.repeat(135),
  });

  const res = validateWizardState(state);
  assert.equal(res.valid, true);
  assert.ok(res.warnings.some((w) => w.field === 'meta.title' && w.step === 1));
  assert.ok(res.warnings.some((w) => w.field === 'meta.short_title' && w.step === 1));
  assert.ok(res.warnings.some((w) => w.field === 'team' && w.step === 2));
  assert.ok(res.warnings.some((w) => w.field === 'chapters[0].blocks[1].caption' && w.step === 6));

  // Hard error when guide name or figure image is missing
  state.guide.name = '   ';
  state.chapters[0].blocks[1] = {
    id: 'fig1',
    type: 'figure',
    path: '',
    caption: '',
  };
  const errRes = validateWizardState(state);
  assert.equal(errRes.valid, false);
  assert.ok(errRes.errors.some((e) => e.field === 'guide.name' && e.step === 2));
  assert.ok(errRes.errors.some((e) => e.field === 'chapters[0].blocks[1].path' && e.step === 6));
  assert.ok(errRes.errors.some((e) => e.field === 'chapters[0].blocks[1].caption' && e.step === 6));
});

test('buildAutoAcknowledgement, buildAutoDeclaration, and hydrateWizardState keep defaults consistent', () => {
  const hydrated = hydrateWizardState({ guide: { name: 'Prof. Custom', designation: 'Professor' } }, 'Demo');
  const ack = buildAutoAcknowledgement(hydrated);
  const decl = buildAutoDeclaration(hydrated);

  assert.ok(ack.some((p) => p.some((run) => run.text.includes('Prof. Custom'))));
  assert.ok(decl.some((run) => run.text.includes('Demo')));
});
