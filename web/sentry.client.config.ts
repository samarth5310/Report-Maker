import * as Sentry from '@sentry/nextjs';
import { scrubSentryEvent } from '@/lib/telemetry';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_RATE || 0.1),
    beforeSend(event) {
      return scrubSentryEvent(
        event as unknown as Parameters<typeof scrubSentryEvent>[0]
      ) as unknown as typeof event;
    },
  });
}
