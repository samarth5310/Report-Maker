'use strict';

let initialized = false;
let Sentry = null;

function initTelemetry() {
  if (initialized) return;
  initialized = true;

  const dsn = process.env.RENDER_SENTRY_DSN || process.env.SENTRY_DSN;
  if (!dsn) return;

  try {
    // eslint-disable-next-line global-require
    Sentry = require('@sentry/node');
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: Number(process.env.SENTRY_TRACES_RATE || 0.1),
      sendDefaultPii: false,
      beforeSend(event) {
        if (event.request) {
          delete event.request.data;
          delete event.request.cookies;
          if (event.request.headers) {
            delete event.request.headers.authorization;
            delete event.request.headers.cookie;
          }
        }
        return event;
      },
    });
  } catch {
    Sentry = null;
  }
}

/**
 * Logs only non-PII operational metadata to Sentry (never report text or student info).
 */
function captureRenderError(err, metadata = {}) {
  initTelemetry();
  if (!Sentry) return;

  Sentry.withScope((scope) => {
    scope.setTags({
      service: 'vtu-render-service',
      errorCode: String(err?.code || 'INTERNAL_ERROR'),
    });
    scope.setContext('render_meta', {
      templateId: metadata.templateId || 'unknown',
      watermarked: Boolean(metadata.watermarked),
      durationMs: metadata.durationMs ?? null,
      attempts: metadata.attempts ?? 1,
    });
    Sentry.captureException(err);
  });
}

module.exports = {
  initTelemetry,
  captureRenderError,
};
