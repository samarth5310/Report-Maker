import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { canDownloadClean, getExportCreditCost } from '../src/lib/entitlements';
import {
  formatCouponsCsv,
  generateCouponCode,
  maskCouponCode,
  normalizeCouponCode,
} from '../src/lib/couponUtils';
import { buildReportDocx } from '../src/lib/docxBuilder';
import { sanitizeWordExportFilename } from '../src/lib/exportUtils';
import { buildReportJson, createBlankWizardState } from '../src/lib/reportBuilder';
import { createFinalYearPhase2State } from '../src/lib/sampleSeed';

const ROOT = path.resolve(__dirname, '..');

test('canDownloadClean enforces credits >= requiredCredits (2 for Final Year Phase-2) or unchanged revision_hash', () => {
  assert.equal(getExportCreditCost('bgmit-mini-project-v1'), 1);
  assert.equal(getExportCreditCost('bgmit-final-year-phase2-v1'), 2);
  assert.equal(canDownloadClean(null, { id: 'r1' }, { credits: 5 }), false);
  assert.equal(canDownloadClean({ id: 'u1' }, null, { credits: 5 }), false);
  assert.equal(canDownloadClean({ id: 'u1' }, { id: 'r1' }, { credits: 0 }), false);
  assert.equal(
    canDownloadClean(
      { id: 'u1' },
      { id: 'r1', template_id: 'bgmit-final-year-phase2-v1' },
      { credits: 1 }
    ),
    false
  );
  assert.equal(
    canDownloadClean(
      { id: 'u1' },
      { id: 'r1', template_id: 'bgmit-final-year-phase2-v1' },
      { credits: 2 }
    ),
    true
  );
  assert.equal(
    canDownloadClean(
      { id: 'u1' },
      { id: 'r1', template_id: 'bgmit-final-year-phase2-v1' },
      { credits: 0, alreadyDownloadedRevision: true }
    ),
    true
  );
  assert.equal(canDownloadClean({ id: 'u1' }, { id: 'r1' }, { credits: 1 }), true);
});

test('createFinalYearPhase2State builds valid BGMIT Final Year Phase-2 report & exports .docx', async () => {
  const phase2 = createFinalYearPhase2State();
  assert.equal(phase2.meta.template, 'bgmit-final-year-phase2-v1');
  assert.ok(phase2.meta.college.name.includes('Biluru Gurubasava'));
  const json = buildReportJson(phase2);
  assert.ok(Array.isArray(json.chapters) && (json.chapters as unknown[]).length === 11);
  const docxBuf = await buildReportDocx(phase2);
  assert.ok(Buffer.isBuffer(docxBuf) && docxBuf.byteLength > 5000);
});

test('coupon code generator creates 10+ char uppercase codes and masks history entries', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 100; i += 1) {
    const code = generateCouponCode(12, 'VTU-');
    assert.ok(code.length >= 12);
    assert.match(code, /^[A-Z0-9-]+$/);
    seen.add(code);
  }
  assert.equal(seen.size, 100);
  assert.equal(normalizeCouponCode('  ab12cd34ef56  '), 'AB12CD34EF56');
  assert.equal(maskCouponCode('AB12CD34EF56'), 'AB12****EF56');
});

test('formatCouponsCsv formats coupons and neutralizes spreadsheet formula prefixes', () => {
  const csv = formatCouponsCsv([
    {
      code: '=MALICIOUSCODE',
      credits: 5,
      max_redemptions: 1,
      expires_at: null,
      is_active: true,
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'code,credits,max_redemptions,expires_at,is_active');
  assert.ok(lines[1].startsWith("'=MALICIOUSCODE,5,1,,true"));
});

test('renderProxy checks credits pre-render and deducts via consume_download_credit ONLY after PDF succeeds', () => {
  const proxySrc = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'renderProxy.ts'), 'utf8');
  const handlerStart = proxySrc.indexOf('export async function handleReportRender');
  const handlerSrc = proxySrc.slice(handlerStart);
  const entitlementIdx = handlerSrc.indexOf('canDownloadClean(user, report');
  const renderFetchIdx = handlerSrc.indexOf('fetchRenderServiceWithRetry(');
  const uploadPdfIdx = handlerSrc.indexOf("from('generated-pdfs')");
  const firstConsumeIdx = handlerSrc.indexOf("rpc('consume_download_credit'");
  const secondConsumeIdx = handlerSrc.lastIndexOf("rpc('consume_download_credit'");
  const catchIdx = handlerSrc.lastIndexOf('} catch (err) {');

  assert.ok(handlerStart >= 0);
  assert.ok(entitlementIdx > 0 && entitlementIdx < renderFetchIdx, 'Credits checked before render');
  assert.ok(firstConsumeIdx > entitlementIdx, 'Cache hit consumes after signed cache URL check');
  assert.ok(secondConsumeIdx > uploadPdfIdx, 'Fresh render consumes only after PDF upload');
  assert.ok(secondConsumeIdx < catchIdx, 'Error catch path must never deduct credits');
});

test('buildReportDocx produces valid OOXML .docx buffer with editable sections and sanitizeWordExportFilename', async () => {
  const fixedDate = new Date('2026-12-04T10:00:00Z');
  assert.equal(sanitizeWordExportFilename('Smart Report', fixedDate), 'Smart_Report_Report_2026-12-04.docx');

  const state = createBlankWizardState('AI Traffic Controller');
  state.chapters[0].blocks.push({
    id: 'fig-test-1',
    type: 'figure',
    path: 'bundled://vtu-logo.jpg',
    caption: 'System Overview',
  });

  const buf = await buildReportDocx(state);
  assert.ok(Buffer.isBuffer(buf) && buf.byteLength > 2000);
  // ZIP magic bytes PK\x03\x04
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  assert.ok(buf.includes('word/document.xml'));
});

test('Migration 005 locks profile rows FOR UPDATE and records immutable credit_ledger', () => {
  const sql = fs.readFileSync(
    path.resolve(ROOT, '..', 'supabase', 'migrations', '005_credits_coupons_profile.sql'),
    'utf8'
  );
  assert.ok(sql.includes('download_credits integer not null default 1 check (download_credits >= 0)'));
  assert.ok(sql.includes('create table if not exists public.credit_ledger'));
  assert.ok(sql.includes('create or replace function public.consume_download_credit'));
  assert.ok(sql.includes('create or replace function public.redeem_coupon'));
  assert.ok(sql.includes('for update'));
});

test('Live Supabase: concurrency, coupon edge cases, free re-download & RLS isolation', async (t) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey || url.includes('example.supabase.co')) {
    t.skip('Skipping live Supabase credit/coupon suite (requires NEXT_PUBLIC_SUPABASE_URL, ANON_KEY, SUPABASE_SERVICE_ROLE_KEY)');
    return;
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const suffix = Date.now();
  const password = `CredTest!${suffix}`;
  const users: Array<{ id: string }> = [];

  async function createSignedInUser(tag: string) {
    const email = `cred-${tag}-${suffix}@example.com`;
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.ok(created?.user && !createErr, createErr?.message);
    const client = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const { error: signErr } = await client.auth.signInWithPassword({ email, password });
    assert.ifError(signErr);
    users.push({ id: created.user.id });
    return { id: created.user.id, email, client };
  }

  try {
    const u1 = await createSignedInUser('race');
    const u2 = await createSignedInUser('other');

    // Initialize u1 report
    const { data: reportRow, error: repErr } = await u1.client
      .from('reports')
      .insert({
        user_id: u1.id,
        title: 'Concurrency Credit Test Report',
        wizard_state: {},
        report_json: {},
      })
      .select('id')
      .single();
    assert.ok(reportRow && !repErr, repErr?.message);

    // 1. Concurrency test: 10 simultaneous new-hash consume calls with 1 credit -> exactly 1 succeeds, balance = 0
    const concurrentResults = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        u1.client.rpc('consume_download_credit', {
          p_report_id: reportRow.id,
          p_revision_hash: `hash-concurrent-${idx}`,
          p_file_name: `report-${idx}.pdf`,
        })
      )
    );

    const rows = concurrentResults.map((r) => (Array.isArray(r.data) ? r.data[0] : r.data));
    const successes = rows.filter((r) => r?.ok === true && r?.credit_consumed === true);
    assert.equal(successes.length, 1, `Expected exactly 1 credit consumed, got ${successes.length}`);

    const { data: u1ProfAfterRace } = await u1.client
      .from('user_profiles')
      .select('download_credits')
      .eq('user_id', u1.id)
      .single();
    assert.equal(u1ProfAfterRace?.download_credits, 0);

    // 2. Free re-download test: with 0 credits, repeating an already-downloaded hash succeeds with credit_consumed = false
    const downloadedHash = rows.findIndex((r) => r?.ok === true);
    const { data: redlRows } = await u1.client.rpc('consume_download_credit', {
      p_report_id: reportRow.id,
      p_revision_hash: `hash-concurrent-${downloadedHash}`,
      p_file_name: `report-${downloadedHash}.pdf`,
    });
    const redl = Array.isArray(redlRows) ? redlRows[0] : redlRows;
    assert.equal(redl?.ok, true);
    assert.equal(redl?.credit_consumed, false);
    assert.equal(redl?.balance_after, 0);

    // 3. Coupon edge cases: invalid, expired, inactive, limit reached, double redemption, case + whitespace
    const expiredCode = generateCouponCode(12, 'EXP-');
    const inactiveCode = generateCouponCode(12, 'OFF-');
    const validCode = generateCouponCode(12, 'OK-');
    const limitedCode = generateCouponCode(12, 'LIM-');

    await admin.from('coupons').insert([
      {
        code: expiredCode,
        credits: 5,
        is_active: true,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      },
      { code: inactiveCode, credits: 5, is_active: false },
      { code: validCode, credits: 5, max_redemptions: 5, is_active: true },
      { code: limitedCode, credits: 3, max_redemptions: 1, is_active: true },
    ]);

    const { data: invRes } = await u1.client.rpc('redeem_coupon', { p_code: 'DOESNOTEXIST999' });
    assert.equal((Array.isArray(invRes) ? invRes[0] : invRes)?.message, 'Invalid code');

    const { data: offRes } = await u1.client.rpc('redeem_coupon', { p_code: inactiveCode });
    assert.equal((Array.isArray(offRes) ? offRes[0] : offRes)?.message, 'Invalid code');

    const { data: expRes } = await u1.client.rpc('redeem_coupon', { p_code: expiredCode });
    assert.equal((Array.isArray(expRes) ? expRes[0] : expRes)?.message, 'Coupon expired');

    // Wrong case + whitespace should succeed
    const { data: okRes } = await u1.client.rpc('redeem_coupon', {
      p_code: `  ${validCode.toLowerCase()}  `,
    });
    const okRow = Array.isArray(okRes) ? okRes[0] : okRes;
    assert.equal(okRow?.ok, true);
    assert.equal(okRow?.balance_after, 5);

    // Double redemption by same user
    const { data: dupRes } = await u1.client.rpc('redeem_coupon', { p_code: validCode });
    assert.equal((Array.isArray(dupRes) ? dupRes[0] : dupRes)?.message, 'You already used this coupon');

    // Concurrent last redemption race on max_redemptions=1 across 2 users -> 1 ok, 1 limit reached
    const [raceA, raceB] = await Promise.all([
      u1.client.rpc('redeem_coupon', { p_code: limitedCode }),
      u2.client.rpc('redeem_coupon', { p_code: limitedCode }),
    ]);
    const rA = Array.isArray(raceA.data) ? raceA.data[0] : raceA.data;
    const rB = Array.isArray(raceB.data) ? raceB.data[0] : raceB.data;
    const limitedWinners = [rA, rB].filter((r) => r?.ok === true);
    const limitedLosers = [rA, rB].filter((r) => r?.message === 'Coupon limit reached');
    assert.equal(limitedWinners.length, 1);
    assert.equal(limitedLosers.length, 1);

    // 4. RLS checks: users cannot read coupons table, cannot update credits, cannot read other user's ledger/redemptions
    const { data: leakedCoupons } = await u1.client.from('coupons').select('*');
    assert.equal(leakedCoupons?.length ?? 0, 0);

    const { error: selfCheatErr } = await u1.client
      .from('user_profiles')
      .update({ download_credits: 999 })
      .eq('user_id', u1.id);
    assert.ok(selfCheatErr, 'Trigger must reject direct download_credits mutation');

    const { data: otherLedger } = await u2.client
      .from('credit_ledger')
      .select('*')
      .eq('user_id', u1.id);
    assert.equal(otherLedger?.length ?? 0, 0);
  } finally {
    await Promise.all(users.map((u) => admin.auth.admin.deleteUser(u.id).catch(() => {})));
  }
});
