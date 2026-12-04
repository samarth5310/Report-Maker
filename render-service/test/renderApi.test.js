'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const sharp = require('sharp');

const { createApp } = require('../src/app');
const { RenderQueue } = require('../src/queue');
const { sniffImageBuffer, sanitizeAndReencodeImage } = require('../src/imageFetcher');

const ENGINE_DIR = path.resolve(__dirname, '..', '..', 'engine');
const SAMPLE_PNG_PATH = path.join(ENGINE_DIR, 'assets', 'sample', 'fig-login.png');

function buildMinimalReport({ figPath = 'bundled://fig-login.png' } = {}) {
  return {
    meta: {
      title: 'Test Report Engine Verification',
      short_title: 'TEST REPORT',
      degree: 'Bachelor of Engineering',
      department: 'Computer Science and Engineering',
      academic_year: '2025-2026',
      college: {
        society: "B.V.V. Sangha's",
        name: 'Biluru Gurubasava Mahaswamiji Institute of Technology',
        short_name: 'BGMIT, Mudhol',
        location: 'MUDHOL - 587313',
      },
      university: {
        name: 'Visvesvaraya Technological University',
        location: 'BELAGAVI',
        pincode: '590014',
      },
      semester: 'V',
      report_type: 'Mini-Project',
      logos: {
        university: 'bundled://vtu-logo.jpg',
        college: 'bundled://bgmit-logo.jpg',
      },
    },
    team: [{ name: 'Mr. TEST STUDENT', usn: '2LB23CS001' }],
    guide: { name: 'Prof. GUIDE NAME', designation: 'Assist. Professor' },
    hod: { name: 'Prof. HOD NAME', designation: 'Head of the Department' },
    principal: { name: 'Dr. PRINCIPAL NAME', designation: 'Principal' },
    abstract: [[{ text: 'Abstract paragraph with ' }, { text: 'bold text', bold: true }]],
    chapters: [
      {
        title: 'Introduction',
        blocks: [
          { type: 'paragraph', text: [{ text: 'Hello ' }, { text: 'World', italic: true }] },
          { type: 'figure', path: figPath, caption: 'Login snapshot' },
        ],
      },
    ],
    references: [{ text: 'Example Ref', url: 'https://example.com' }],
  };
}

async function withHttpServer(handlerOrApp, fn) {
  const server = http.createServer(handlerOrApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('sniffImageBuffer accepts valid PNG/JPEG headers and rejects spoofed files', () => {
  const pngBytes = fs.readFileSync(SAMPLE_PNG_PATH);
  assert.deepEqual(sniffImageBuffer(pngBytes).ext, '.png');

  const fakeText = Buffer.from('#!/bin/sh\necho spoofed png', 'utf8');
  const res = sniffImageBuffer(fakeText);
  assert.equal(res.ok, false);
  assert.ok(res.reason.includes('PNG and JPEG'));
});

test('GET /health returns active/queued stats and enforces optional bearer auth on POST /render', async () => {
  const app = createApp({ serviceToken: 'secret-token-123' });

  await withHttpServer(app, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.queue.maxConcurrency, 2);

    const unauth = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportJson: buildMinimalReport(), imageUrls: {} }),
    });
    assert.equal(unauth.status, 401);
    const unauthBody = await unauth.json();
    assert.equal(unauthBody.error, 'UNAUTHORIZED');
  });
});

test('POST /render returns mapped 400 VALIDATION_ERROR on invalid reportJson', async () => {
  const app = createApp({ serviceToken: '' });
  const invalid = buildMinimalReport();
  delete invalid.meta.short_title;

  await withHttpServer(app, async (baseUrl) => {
    const resp = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportJson: invalid, imageUrls: {} }),
    });
    assert.equal(resp.status, 400);
    const body = await resp.json();
    assert.equal(body.error, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(body.details) && body.details.length >= 1);
    assert.equal(body.details[0].step, 1);
    assert.ok(body.details[0].reason.includes('short_title'));
  });
});

test('POST /render rejects spoofed non-PNG/JPEG HTTP image via magic-byte sniffing', async () => {
  const app = createApp({ serviceToken: '' });

  await withHttpServer((_req, res) => {
    res.setHeader('Content-Type', 'image/png');
    res.end('<html>not actually a png</html>');
  }, async (assetUrl) => {
    await withHttpServer(app, async (renderUrl) => {
      const reportJson = buildMinimalReport({ figPath: 'asset://user/report/bad.png' });
      const resp = await fetch(`${renderUrl}/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportJson,
          imageUrls: { 'asset://user/report/bad.png': `${assetUrl}/bad.png` },
        }),
      });
      assert.equal(resp.status, 400);
      const body = await resp.json();
      assert.equal(body.error, 'IMAGE_ERROR');
      assert.equal(body.details[0].field, 'chapters[0].blocks[1].path');
      assert.equal(body.details[0].step, 6);
    });
  });
});

test('RenderQueue enforces concurrency cap, maxQueue backpressure, and compile errors', async () => {
  let activePeak = 0;
  let running = 0;

  const queue = new RenderQueue({ concurrency: 1, maxQueue: 2, defaultTimeoutMs: 5000 });
  const fakeCompile = async (_data, _tpl, outPdfPath) => {
    running += 1;
    activePeak = Math.max(activePeak, running);
    await new Promise((r) => setTimeout(r, 80));
    running -= 1;
    fs.writeFileSync(outPdfPath, '%PDF-1.4\n%fake\n');
    return { outPdfPath, passes: 2 };
  };

  const app = createApp({ queue, compileReportToPdf: fakeCompile, serviceToken: '' });

  await withHttpServer(app, async (baseUrl) => {
    const payload = JSON.stringify({ reportJson: buildMinimalReport(), imageUrls: {} });
    const reqOpts = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    };

    // Fire 4 concurrent requests with concurrency=1, maxQueue=2 => 1 running + 2 queued = 3 OK, 4th gets 503
    const responses = await Promise.all([
      fetch(`${baseUrl}/render`, reqOpts),
      fetch(`${baseUrl}/render`, reqOpts),
      fetch(`${baseUrl}/render`, reqOpts),
      fetch(`${baseUrl}/render`, reqOpts),
    ]);

    const statuses = responses.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 200, 200, 503]);
    assert.equal(activePeak, 1);
  });
});

test('POST /render forwards field-mapped COMPILE_ERROR (422) from engine', async () => {
  const errCompile = async () => {
    const err = new Error('Compile failed near chapters[0].blocks[0]');
    err.code = 'COMPILE_ERROR';
    err.details = [{ field: 'chapters[0].blocks[0]', step: 6, line: 120, reason: 'Bad image bounding box' }];
    throw err;
  };

  const app = createApp({ compileReportToPdf: errCompile, serviceToken: '' });
  await withHttpServer(app, async (baseUrl) => {
    const resp = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportJson: buildMinimalReport(), imageUrls: {} }),
    });
    assert.equal(resp.status, 422);
    const body = await resp.json();
    assert.equal(body.error, 'COMPILE_ERROR');
    assert.equal(body.details[0].field, 'chapters[0].blocks[0]');
    assert.equal(body.details[0].step, 6);
  });
});

test('POST /render compiles a real watermarked PDF via XeLaTeX with HTTP-fetched PNG image', async (t) => {
  const app = createApp({ serviceToken: 'internal-key' });
  const samplePng = fs.readFileSync(SAMPLE_PNG_PATH);

  await withHttpServer((_req, res) => {
    res.setHeader('Content-Type', 'image/png');
    res.end(samplePng);
  }, async (assetUrl) => {
    await withHttpServer(app, async (renderUrl) => {
      const reportJson = buildMinimalReport({ figPath: 'asset://user1/rep1/fig.png' });
      const resp = await fetch(`${renderUrl}/render`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer internal-key',
        },
        body: JSON.stringify({
          reportJson,
          imageUrls: { 'asset://user1/rep1/fig.png': `${assetUrl}/fig.png` },
          watermark: true,
        }),
      });

      assert.equal(resp.status, 200, `Unexpected status ${resp.status}`);
      assert.equal(resp.headers.get('content-type'), 'application/pdf');
      assert.equal(resp.headers.get('x-watermarked'), 'true');
      const pdfBytes = Buffer.from(await resp.arrayBuffer());
      assert.ok(pdfBytes.subarray(0, 5).toString('ascii') === '%PDF-');
      assert.ok(pdfBytes.length > 20000);
    });
  });
});

test('sanitizeAndReencodeImage strips EXIF metadata and rejects oversized pixel dimensions', async () => {
  const withExif = await sharp({
    create: { width: 120, height: 80, channels: 3, background: { r: 240, g: 240, b: 240 } },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { ImageDescription: 'SENSITIVE_GPS_TAG' } } })
    .toBuffer();

  assert.ok(withExif.includes(Buffer.from('SENSITIVE_GPS_TAG')));

  const clean = await sanitizeAndReencodeImage(withExif, 'chapters[0].blocks[0].path', 6);
  assert.equal(clean.ext, '.jpg');
  assert.ok(!clean.buffer.includes(Buffer.from('SENSITIVE_GPS_TAG')));

  const tooWide = await sharp({
    create: { width: 6500, height: 10, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .png()
    .toBuffer();

  await assert.rejects(
    () => sanitizeAndReencodeImage(tooWide, 'chapters[0].blocks[0].path', 6),
    (err) => err.code === 'IMAGE_ERROR' && err.details[0].reason.includes('exceed max')
  );
});

test('POST /render supports air-gapped inlineImages base64, auto-retries transient infra failure once, and enforces CORS + IP rate limit', async () => {
  const samplePngBase64 = fs.readFileSync(SAMPLE_PNG_PATH).toString('base64');
  let callCount = 0;

  const flakyCompile = async (_data, _tpl, outPdfPath) => {
    callCount += 1;
    if (callCount === 1) {
      throw new Error('Transient spawn EIO failure');
    }
    fs.writeFileSync(outPdfPath, '%PDF-1.4\n%clean-pdf\n');
    return { outPdfPath, passes: 2 };
  };

  const app = createApp({
    compileReportToPdf: flakyCompile,
    serviceToken: '',
    allowedOrigins: 'https://app.example.com',
    ipRateMax: 2,
    ipRateWindowMs: 60000,
  });

  await withHttpServer(app, async (baseUrl) => {
    // Disallowed browser Origin is rejected with 403
    const badCors = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.net' },
      body: JSON.stringify({ reportJson: buildMinimalReport(), imageUrls: {} }),
    });
    assert.equal(badCors.status, 403);
    assert.equal(badCors.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(badCors.headers.get('x-frame-options'), 'DENY');

    // Allowed request #1 using base64 inlineImages triggers infra retry once and succeeds
    const okResp = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.example.com' },
      body: JSON.stringify({
        reportJson: buildMinimalReport({ figPath: 'asset://user1/rep1/fig.png' }),
        inlineImages: { 'asset://user1/rep1/fig.png': samplePngBase64 },
        watermark: false,
      }),
    });
    assert.equal(okResp.status, 200);
    assert.equal(okResp.headers.get('x-render-attempts'), '2');
    assert.equal(okResp.headers.get('x-watermarked'), 'false');
    assert.equal(callCount, 2);

    // Next request consumes IP limit (max=2), third returns 429 with resetAt
    const secondOk = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportJson: buildMinimalReport(), imageUrls: {} }),
    });
    assert.equal(secondOk.status, 200);

    const rateLimited = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportJson: buildMinimalReport(), imageUrls: {} }),
    });
    assert.equal(rateLimited.status, 429);
    const limitBody = await rateLimited.json();
    assert.equal(limitBody.error, 'RATE_LIMITED');
    assert.ok(limitBody.resetAt);
  });
});
