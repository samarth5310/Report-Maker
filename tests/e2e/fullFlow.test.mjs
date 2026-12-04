import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT_DIR = path.resolve(import.meta.dirname, '..', '..');
const SAMPLE_FIG = path.join(ROOT_DIR, 'engine', 'assets', 'sample', 'fig-login.png');

test('E2E Full Flow: sign up/in -> create report -> upload PNG -> preview -> clean PDF export + cache reuse -> verify PDF pages', async (t) => {
  const baseUrl = (process.env.E2E_BASE_URL || '').replace(/\/$/, '');
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!baseUrl || !supabaseUrl || !anonKey) {
    t.skip('Set E2E_BASE_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (and SUPABASE_SERVICE_ROLE_KEY or E2E_TEST_EMAIL/E2E_TEST_PASSWORD) to run live E2E');
    return;
  }

  const { createClient } = require(path.join(ROOT_DIR, 'web', 'node_modules', '@supabase/supabase-js'));
  const mupdf = await import(path.join(ROOT_DIR, 'engine', 'node_modules', 'mupdf', 'dist', 'mupdf.js'));

  const suffix = Date.now();
  const email = process.env.E2E_TEST_EMAIL || `e2e-${suffix}@example.com`;
  const password = process.env.E2E_TEST_PASSWORD || `E2ePass!${suffix}`;
  let createdTempUserId = null;
  let admin = null;

  if (!process.env.E2E_TEST_EMAIL && serviceKey) {
    admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const { data: uData, error: uErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(uErr, null);
    createdTempUserId = uData.user.id;
  }

  const sb = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const { data: loginData, error: loginErr } = await sb.auth.signInWithPassword({ email, password });
  assert.equal(loginErr, null, `E2E sign-in failed: ${loginErr?.message}`);
  assert.ok(loginData.session);

  // Format @supabase/ssr cookie name (`sb-<projectRef>-auth-token`)
  const ref = new URL(supabaseUrl).hostname.split('.')[0];
  const cookieVal = encodeURIComponent(
    JSON.stringify([
      loginData.session.access_token,
      loginData.session.refresh_token,
      null,
      null,
      null,
    ])
  );
  const authCookie = `sb-${ref}-auth-token=${cookieVal}`;

  let createdReportId = null;

  try {
    // 1. Create report
    const createResp = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: authCookie },
      body: JSON.stringify({ kind: 'sample', templateId: 'bgmit-mini-project-v1' }),
    });
    assert.equal(createResp.status, 201);
    const { report } = await createResp.json();
    createdReportId = report.id;

    // 2. Upload PNG image
    const pngBlob = new Blob([fs.readFileSync(SAMPLE_FIG)], { type: 'image/png' });
    const fd = new FormData();
    fd.append('file', pngBlob, 'fig-login.png');
    fd.append('reportId', createdReportId);
    fd.append('kind', 'figure');

    const upResp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: fd,
    });
    assert.equal(upResp.status, 200);
    const upJson = await upResp.json();
    assert.ok(upJson.assetRef.startsWith('asset://'));

    // Attach uploaded figure cleanly into report draft
    const wizard = report.wizard_state;
    wizard.meta.short_title = 'E2E VERIFIED';
    wizard.chapters[0].blocks.push({
      id: 'fig_e2e',
      type: 'figure',
      path: upJson.assetRef,
      caption: 'E2E Uploaded Figure',
    });

    await sb
      .from('reports')
      .update({ wizard_state: wizard })
      .eq('id', createdReportId);

    // 3. Watermarked Preview
    const prevResp = await fetch(`${baseUrl}/api/reports/${createdReportId}/preview`, {
      method: 'POST',
      headers: { Cookie: authCookie },
    });
    assert.equal(prevResp.status, 200);
    assert.equal(prevResp.headers.get('x-watermarked'), 'true');
    const prevBytes = Buffer.from(await prevResp.arrayBuffer());
    assert.equal(prevBytes.subarray(0, 5).toString('ascii'), '%PDF-');

    // 4. Clean PDF Export -> 5-minute signed URL
    const expResp1 = await fetch(`${baseUrl}/api/reports/${createdReportId}/export`, {
      method: 'POST',
      headers: { Cookie: authCookie },
    });
    assert.equal(expResp1.status, 200);
    const exp1 = await expResp1.json();
    assert.equal(exp1.status, 'ready');
    assert.equal(exp1.cached, false);
    assert.match(exp1.fileName, /^E2E_VERIFIED_Report_\d{4}-\d{2}-\d{2}\.pdf$/);

    // 5. Download clean PDF & verify valid pages with MuPDF
    const pdfDownload = await fetch(exp1.signedUrl);
    assert.equal(pdfDownload.status, 200);
    const cleanPdfBuf = Buffer.from(await pdfDownload.arrayBuffer());
    assert.equal(cleanPdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    const doc = mupdf.Document.openDocument(cleanPdfBuf, 'application/pdf');
    const pageCount = doc.countPages();
    doc.destroy();
    assert.ok(pageCount >= 8, `Expected at least 8 PDF pages, got ${pageCount}`);

    // 6. Second Clean Export should hit revision cache cleanly
    const expResp2 = await fetch(`${baseUrl}/api/reports/${createdReportId}/export`, {
      method: 'POST',
      headers: { Cookie: authCookie },
    });
    assert.equal(expResp2.status, 200);
    const exp2 = await expResp2.json();
    assert.equal(exp2.cached, true);
    assert.equal(exp2.revisionHash, exp1.revisionHash);
  } finally {
    if (createdReportId) {
      await sb.from('reports').delete().eq('id', createdReportId);
    }
    if (createdTempUserId && admin) {
      await admin.auth.admin.deleteUser(createdTempUserId);
    }
  }
});
