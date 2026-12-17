import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { canDownloadClean } from '../src/lib/entitlements';
import {
  canonicalJsonStringify,
  computeReportRevisionHash,
  sanitizeExportFilename,
} from '../src/lib/exportUtils';
import { checkIpRateLimit, clearIpRateLimitForTest } from '../src/lib/ipRateLimit';
import { scrubSentryEvent } from '../src/lib/telemetry';
import {
  AVAILABLE_TEMPLATES,
  DEFAULT_TEMPLATE_ID,
  buildReportJson,
  normalizeTemplateId,
  validateWizardState,
} from '../src/lib/reportBuilder';
import { createInternshipStructureState } from '../src/lib/sampleSeed';

const require = createRequire(import.meta.url);
const { validateReport } = require(path.resolve(
  __dirname,
  '..',
  '..',
  'engine',
  'src',
  'validate.js'
));

test('canDownloadClean checks credits or alreadyDownloadedRevision cleanly', () => {
  assert.equal(canDownloadClean(null, null), false);
  assert.equal(canDownloadClean({ id: 'u1' }, { id: 'r1', status: 'draft' }, { credits: 0 }), false);
  assert.equal(canDownloadClean({ id: 'u1' }, { id: 'r1', status: 'draft' }, { credits: 1 }), true);
  assert.equal(
    canDownloadClean({ id: 'u1' }, { id: 'r1', status: 'draft' }, { credits: 0, alreadyDownloadedRevision: true }),
    true
  );
});

test('sanitizeExportFilename produces sanitized <ShortTitle>_Report_<YYYY-MM-DD>.pdf', () => {
  const fixedDate = new Date('2026-11-29T10:00:00Z');
  assert.equal(
    sanitizeExportFilename('Dish-Centric Price / Comparison\\..\x00Platform!', fixedDate),
    'Dish-Centric_Price_Comparison_Platform_Report_2026-11-29.pdf'
  );
  assert.equal(sanitizeExportFilename('   ???   ', fixedDate), 'VTU_Report_2026-11-29.pdf');
});

test('computeReportRevisionHash is deterministic regardless of key order and invalidates on report/image/template change', () => {
  const hashA = computeReportRevisionHash({
    templateId: 'bgmit-mini-project-v1',
    reportJson: { b: 2, a: { y: 1, x: 2 } },
    imageHashes: { img2: 'h2', img1: 'h1' },
  });
  const hashB = computeReportRevisionHash({
    templateId: 'bgmit-mini-project-v1',
    reportJson: { a: { x: 2, y: 1 }, b: 2 },
    imageHashes: { img1: 'h1', img2: 'h2' },
  });
  assert.equal(hashA, hashB);
  assert.equal(canonicalJsonStringify({ b: 1, a: 2 }), '{"a":2,"b":1}');

  const changedTemplate = computeReportRevisionHash({
    templateId: 'vtu-major-project-v1',
    reportJson: { a: { x: 2, y: 1 }, b: 2 },
    imageHashes: { img1: 'h1', img2: 'h2' },
  });
  assert.notEqual(hashA, changedTemplate);

  const changedImg = computeReportRevisionHash({
    templateId: 'bgmit-mini-project-v1',
    reportJson: { a: { x: 2, y: 1 }, b: 2 },
    imageHashes: { img1: 'DIFFERENT', img2: 'h2' },
  });
  assert.notEqual(hashA, changedImg);
});

test('checkIpRateLimit enforces sliding limit and resets cleanly', async () => {
  clearIpRateLimitForTest();
  const fakeReq = new Request('http://localhost/api/upload', {
    headers: { 'x-forwarded-for': '203.0.113.10' },
  });

  assert.equal(checkIpRateLimit(fakeReq, 'test-scope', 2, 100).allowed, true);
  assert.equal(checkIpRateLimit(fakeReq, 'test-scope', 2, 100).allowed, true);
  const blocked = checkIpRateLimit(fakeReq, 'test-scope', 2, 100);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  await new Promise((r) => setTimeout(r, 120));
  assert.equal(checkIpRateLimit(fakeReq, 'test-scope', 2, 100).allowed, true);
});

test('scrubSentryEvent redacts report text, student data, tokens, and signed URLs', () => {
  const dirtyEvent = {
    user: { id: 'u1', email: 'student@bgmit.edu' },
    request: {
      data: { reportJson: { meta: { title: 'Secret' } } },
      cookies: 'sb-token=secret',
      headers: { authorization: 'Bearer topsecret', cookie: 'a=b', 'user-agent': 'Brave' },
    },
    extra: {
      signedUrl: 'https://supabase.co/storage/sign/abc?token=xyz',
      wizardState: { chapters: [] },
      errorCode: 'COMPILE_ERROR',
    },
  };

  const clean = scrubSentryEvent(dirtyEvent);
  assert.equal('email' in (clean.user || {}), false);
  assert.equal(clean.request?.data, undefined);
  assert.equal(clean.request?.cookies, undefined);
  assert.equal((clean.request?.headers as Record<string, unknown>)?.authorization, undefined);
  assert.equal(clean.extra?.signedUrl, '[REDACTED]');
  assert.equal(clean.extra?.wizardState, '[REDACTED]');
  assert.equal(clean.extra?.errorCode, 'COMPILE_ERROR');
});

test('template registry defaults to bgmit-mini-project-v1 and supports bgmit-internship-v1 structure-only draft', () => {
  assert.equal(DEFAULT_TEMPLATE_ID, 'bgmit-mini-project-v1');
  assert.equal(normalizeTemplateId('bgmit-vtu'), 'bgmit-mini-project-v1');
  assert.equal(normalizeTemplateId('vtu-major-project-v1'), 'vtu-major-project-v1');
  assert.ok(AVAILABLE_TEMPLATES.some((t) => t.id === 'bgmit-mini-project-v1'));
  assert.ok(AVAILABLE_TEMPLATES.some((t) => t.id === 'vtu-major-project-v1'));
  assert.ok(AVAILABLE_TEMPLATES.some((t) => t.id === 'bgmit-internship-v1'));

  const internship = createInternshipStructureState();
  assert.equal(internship.chapters.length, 9);
  assert.equal(internship.abstract.length, 0);
  assert.equal(internship.references.length, 0);
  assert.equal(internship.meta.academic_year, '2026-2027');
  assert.equal(internship.meta.semester, 'VII');
  assert.equal(internship.meta.cover_font_size, 15);
  assert.equal(internship.meta.certificate_font_size, 15);
  assert.equal(internship.meta.border_width, 2.5);
  assert.equal(internship.meta.front_matter_date_mode, 'blank_line');
  assert.equal(internship.hod.name, 'Dr. Varun P. Sarvade');
  assert.equal(internship.guide.name, 'Prof. Ramesh B Kumbar');

  const validation = validateWizardState(internship);
  assert.equal(validation.valid, true, validation.errors.map((e) => e.reason).join('; '));
  assert.ok(validation.warnings.length > 0);

  const built = buildReportJson(internship);
  const engineRes = validateReport(built, { checkFiles: false });
  assert.equal(engineRes.valid, true, engineRes.errors.join('; '));
});
