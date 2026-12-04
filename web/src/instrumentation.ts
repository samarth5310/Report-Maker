import * as Sentry from '@sentry/nextjs';
import { scrubSentryEvent } from '@/lib/telemetry';

export async function register() {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;

  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: Number(process.env.SENTRY_TRACES_RATE || 0.1),
      beforeSend(event) {
        return scrubSentryEvent(
          event as unknown as Parameters<typeof scrubSentryEvent>[0]
        ) as unknown as typeof event;
      },
    });
  }
}
