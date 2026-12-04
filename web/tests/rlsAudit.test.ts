import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const MIGRATIONS_DIR = path.resolve(__dirname, '..', '..', 'supabase', 'migrations');

test('SQL migrations enable RLS on every table and keep storage buckets private', () => {
  const sqlAll = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'))
    .join('\n');

  for (const tbl of [
    'public.reports',
    'public.report_assets',
    'public.render_jobs',
    'public.user_profiles',
    'public.generated_pdfs',
    'public.downloads',
    'public.feedback',
    'public.credit_ledger',
    'public.coupons',
    'public.coupon_redemptions',
    'public.coupon_attempts',
  ]) {
    assert.ok(
      sqlAll.includes(`alter table ${tbl} enable row level security`),
      `Missing RLS enablement for ${tbl}`
    );
  }

  // Private storage buckets enforced
  assert.ok(sqlAll.includes("'report-assets'"));
  assert.ok(sqlAll.includes("'generated-pdfs'"));
  assert.ok(sqlAll.includes("(storage.foldername(name))[1] = auth.uid()::text"));
  // Admin role and download_credits cannot be escalated from browser
  assert.ok(sqlAll.includes('protect_profile_privileged_fields'));
  assert.ok(!sqlAll.includes('on public.coupons for select'));
});

test('Live cross-user RLS audit: User A cannot read, update, or delete User B reports, PDFs, or storage assets', async (t) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey || url.includes('example.supabase.co')) {
    t.skip('Skipping live cross-user RLS test (set NEXT_PUBLIC_SUPABASE_URL, ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY to execute)');
    return;
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const suffix = Date.now();
  const emailA = `rls-user-a-${suffix}@example.com`;
  const emailB = `rls-user-b-${suffix}@example.com`;
  const password = `RlsAudit!${suffix}`;

  const { data: userA } = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
  const { data: userB } = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
  assert.ok(userA.user && userB.user);

  try {
    const clientA = createClient(url, anonKey, { auth: { persistSession: false } });
    const clientB = createClient(url, anonKey, { auth: { persistSession: false } });
    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    // User B creates a private report & uploads a private PDF
    const { data: bReport, error: bCreateErr } = await clientB
      .from('reports')
      .insert({ user_id: userB.user.id, title: 'Confidential B Report', wizard_state: {} })
      .select('*')
      .single();
    assert.equal(bCreateErr, null);

    const bPdfPath = `${userB.user.id}/${bReport.id}/secret.pdf`;
    await clientB.storage
      .from('generated-pdfs')
      .upload(bPdfPath, Buffer.from('%PDF-1.4\n'), { contentType: 'application/pdf' });

    // User A attempts to read, modify, and delete User B's report
    const { data: aReadsB } = await clientA.from('reports').select('*').eq('id', bReport.id);
    assert.equal(aReadsB?.length || 0, 0, 'User A must never see User B reports');

    const { data: aUpdatesB } = await clientA
      .from('reports')
      .update({ title: 'Hacked' })
      .eq('id', bReport.id)
      .select('*');
    assert.equal(aUpdatesB?.length || 0, 0, 'User A must never update User B reports');

    await clientA.from('reports').delete().eq('id', bReport.id);
    const { data: bStillExists } = await admin.from('reports').select('id').eq('id', bReport.id).single();
    assert.equal(bStillExists?.id, bReport.id, 'User A must never delete User B reports');

    // User A attempts to download User B's PDF from generated-pdfs bucket
    const { error: storageErr } = await clientA.storage.from('generated-pdfs').download(bPdfPath);
    assert.ok(storageErr, 'User A must be denied downloading User B generated PDF');

    // Cleanup B's test storage
    await admin.storage.from('generated-pdfs').remove([bPdfPath]);
  } finally {
    await admin.auth.admin.deleteUser(userA.user.id);
    await admin.auth.admin.deleteUser(userB.user.id);
  }
});
