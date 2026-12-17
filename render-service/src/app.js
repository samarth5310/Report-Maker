'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const { RenderQueue } = require('./queue');
const { stageReportImages } = require('./imageFetcher');
const { mapValidationMessage } = require('./errorMapper');
const { captureRenderError, initTelemetry } = require('./telemetry');
const engine = require('./engineBridge');

function resolveWatermarkOption(rawWatermark) {
  if (rawWatermark === true) {
    return 'DRAFT PREVIEW';
  }
  if (typeof rawWatermark === 'string' && rawWatermark.trim().length > 0) {
    return rawWatermark.trim().slice(0, 48);
  }
  return undefined;
}

function getClientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xff || req.ip || req.socket?.remoteAddress || 'unknown';
}

function createIpRateLimiter({ maxRequests, windowMs }) {
  const buckets = new Map();
  return (ip) => {
    const now = Date.now();
    const cur = buckets.get(ip);
    if (!cur || now - cur.windowStart >= windowMs) {
      const fresh = { windowStart: now, count: 1 };
      buckets.set(ip, fresh);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt: new Date(now + windowMs),
      };
    }
    if (cur.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(cur.windowStart + windowMs),
      };
    }
    cur.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - cur.count),
      resetAt: new Date(cur.windowStart + windowMs),
    };
  };
}

/**
 * Creates the Express application without binding a port so tests and
 * production server share identical middleware and error formatting.
 *
 * @param {object} [opts]
 */
function createApp(opts = {}) {
  initTelemetry();

  const app = express();
  const queue =
    opts.queue ||
    new RenderQueue({
      concurrency: Number(process.env.RENDER_CONCURRENCY || 2),
      maxQueue: Number(process.env.RENDER_MAX_QUEUE || 20),
      defaultTimeoutMs: Number(process.env.RENDER_TIMEOUT_MS || 85000),
    });

  const validateReportFn = opts.validateReport || engine.validateReport;
  const compileFn = opts.compileReportToPdf || engine.compileReportToPdf;
  const engineDir = opts.engineDir || engine.ENGINE_DIR;
  const serviceToken =
    opts.serviceToken !== undefined
      ? opts.serviceToken
      : process.env.RENDER_SERVICE_TOKEN || '';

  const allowedOrigins = (
    opts.allowedOrigins ||
    process.env.ALLOWED_ORIGINS ||
    process.env.APP_ORIGIN ||
    'http://localhost:3000'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const checkIpLimit = createIpRateLimiter({
    maxRequests: Number(opts.ipRateMax ?? process.env.RENDER_IP_RATE_MAX ?? 60),
    windowMs: Number(opts.ipRateWindowMs ?? process.env.RENDER_IP_RATE_WINDOW_MS ?? 60000),
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers & strict origin allowlist
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');

    const origin = req.headers.origin;
    if (origin) {
      if (!allowedOrigins.includes(origin)) {
        return res.status(403).json({
          error: 'FORBIDDEN_ORIGIN',
          message: 'Origin not permitted by CORS policy.',
          details: [],
        });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  app.use(express.json({ limit: process.env.RENDER_JSON_LIMIT || '25mb' }));

  app.get('/', (_req, res) => {
    res.json({
      ok: true,
      service: 'vtu-render-service',
      status: 'running',
      health: '/health',
    });
  });

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'vtu-render-service',
      queue: queue.stats(),
    });
  });

  app.post('/render', async (req, res) => {
    const startedAt = Date.now();
    const ipCheck = checkIpLimit(getClientIp(req));
    if (!ipCheck.allowed) {
      const retrySec = Math.max(1, Math.ceil((ipCheck.resetAt.getTime() - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: 'RATE_LIMITED',
        message: `Too many render requests from your IP. Try again at ${ipCheck.resetAt.toISOString()}.`,
        resetAt: ipCheck.resetAt.toISOString(),
        details: [],
      });
    }

    if (serviceToken) {
      const authHeader = String(req.headers.authorization || '');
      const expected = `Bearer ${serviceToken}`;
      const a = Buffer.from(authHeader);
      const b = Buffer.from(expected);
      const match = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!match) {
        return res.status(401).json({
          error: 'UNAUTHORIZED',
          message: 'Invalid or missing render service authorization token.',
          details: [],
        });
      }
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Request body must be a JSON object with { reportJson, imageUrls }.',
        details: [{ field: 'meta.title', step: 1, reason: 'Invalid JSON request payload.' }],
      });
    }

    const { reportJson, imageUrls = {}, inlineImages = {}, watermark } = body;
    if (!reportJson || typeof reportJson !== 'object' || Array.isArray(reportJson)) {
      return res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'reportJson is required and must be a JSON object.',
        details: [{ field: 'meta.title', step: 1, reason: 'Missing reportJson payload.' }],
      });
    }

    // 1. Validate schema & structural rules before downloading remote images
    const validation = validateReportFn(reportJson, { checkFiles: false });
    if (!validation.valid) {
      const details = validation.errors.map(mapValidationMessage);
      return res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: details[0]?.reason || 'Report validation failed.',
        details,
      });
    }

    const watermarkText = resolveWatermarkOption(watermark);
    const compileTimeoutMs = Number(process.env.XELATEX_TIMEOUT_MS || 40000);
    const queueTimeoutMs = Math.max(
      Number(process.env.RENDER_TIMEOUT_MS || 85000),
      compileTimeoutMs * 2 + 5000
    );
    const jobDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtu-render-job-'));

    try {
      // 2. Validate magic bytes & pixel limits, strip metadata via Sharp, stage locally
      const stagedReport = await stageReportImages(
        validation.data,
        { imageUrls, inlineImages },
        jobDir,
        engineDir
      );

      // 3. Run XeLaTeX inside bounded concurrency queue with single retry on infra error
      const outPdfPath = path.join(jobDir, 'output.pdf');
      const queuedResult = await queue.enqueue(
        async (ctx) => {
          if (ctx.timedOut) {
            throw new Error('Job aborted due to queue wait timeout');
          }
          return compileFn(stagedReport, validation.templateDir, outPdfPath, {
            baseDir: jobDir,
            timeoutMs: compileTimeoutMs,
            watermark: watermarkText,
          });
        },
        queueTimeoutMs,
        { retryOnceOnInfraFailure: true }
      );

      const pdfBuffer = fs.readFileSync(queuedResult.value.outPdfPath);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="report.pdf"');
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.setHeader('X-Render-Passes', String(queuedResult.value.passes || 2));
      res.setHeader('X-Render-Attempts', String(queuedResult.attempts || 1));
      res.setHeader('X-Watermarked', watermarkText ? 'true' : 'false');
      return res.status(200).send(pdfBuffer);
    } catch (err) {
      captureRenderError(err, {
        templateId: reportJson.meta?.template,
        watermarked: Boolean(watermarkText),
        durationMs: Date.now() - startedAt,
        attempts: err?.attempts || 1,
      });

      if (err.code === 'IMAGE_ERROR') {
        return res.status(400).json({
          error: 'IMAGE_ERROR',
          message: err.message,
          details: err.details || [],
        });
      }
      if (err.code === 'QUEUE_FULL') {
        return res.status(503).json({
          error: 'QUEUE_FULL',
          message: err.message,
          details: [],
        });
      }
      if (err.code === 'COMPILE_TIMEOUT') {
        return res.status(504).json({
          error: 'COMPILE_TIMEOUT',
          message: err.message,
          details: err.details || [
            { field: 'chapters[0]', step: 6, reason: 'PDF compilation timed out.' },
          ],
        });
      }
      if (err.code === 'COMPILE_ERROR') {
        return res.status(422).json({
          error: 'COMPILE_ERROR',
          message: err.message,
          details: err.details || [],
        });
      }
      return res.status(500).json({
        error: 'RENDER_INTERNAL_ERROR',
        message: err.message || 'Unexpected error during PDF generation.',
        details: [{ field: 'meta.title', step: 8, reason: err.message || 'Render error' }],
      });
    } finally {
      fs.rmSync(jobDir, { recursive: true, force: true });
    }
  });

  // Catch oversized or malformed JSON payloads cleanly
  app.use((err, _req, res, _next) => {
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Render request exceeds maximum allowed size.',
        details: [],
      });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Malformed JSON body.',
        details: [{ field: 'meta.title', step: 1, reason: 'Malformed JSON payload.' }],
      });
    }
    return res.status(500).json({
      error: 'RENDER_INTERNAL_ERROR',
      message: err?.message || 'Unexpected server error.',
      details: [],
    });
  });

  return app;
}

module.exports = {
  createApp,
  resolveWatermarkOption,
};
