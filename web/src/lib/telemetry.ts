import * as Sentry from '@sentry/nextjs';

const SENSITIVE_KEY_PATTERN = /(report|wizard|email|token|password|secret|signedurl|cookie|authorization|content)/i;

function scrubRecord(obj: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = scrubRecord(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function scrubSentryEvent<T extends { request?: Record<string, unknown>; extra?: Record<string, unknown>; user?: Record<string, unknown> }>(
  event: T
): T {
  if (event.user) {
    event.user = { id: event.user.id };
  }
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    if (event.request.headers && typeof event.request.headers === 'object') {
      const hdrs = { ...(event.request.headers as Record<string, unknown>) };
      delete hdrs.authorization;
      delete hdrs.cookie;
      event.request.headers = hdrs;
    }
  }
  if (event.extra) {
    event.extra = scrubRecord(event.extra);
  }
  return event;
}

/**
 * Reports operational errors to Sentry without ever logging report content or PII.
 */
export function captureSafeException(
  err: unknown,
  meta: {
    route?: string;
    reportId?: string;
    templateId?: string;
    errorCode?: string;
  } = {}
) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN && !process.env.SENTRY_DSN) {
    return;
  }

  Sentry.withScope((scope) => {
    scope.setTags({
      route: meta.route || 'unknown',
      errorCode: meta.errorCode || 'INTERNAL_ERROR',
      templateId: meta.templateId || 'unknown',
    });
    if (meta.reportId) {
      scope.setTag('reportId', meta.reportId);
    }
    Sentry.captureException(err);
  });
}
