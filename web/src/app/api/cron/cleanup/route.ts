import crypto from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { runStorageAndDbCleanup } from '@/lib/cleanupService';
import { captureSafeException } from '@/lib/telemetry';

function verifyCronAuth(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const provided = String(request.headers.get('authorization') || '');
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleCleanup(request: NextRequest) {
  if (!verifyCronAuth(request)) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  try {
    const summary = await runStorageAndDbCleanup();
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    captureSafeException(err, { route: 'POST /api/cron/cleanup', errorCode: 'CLEANUP_ERROR' });
    return NextResponse.json(
      { error: 'CLEANUP_ERROR', message: err instanceof Error ? err.message : 'Cleanup failed' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleCleanup(request);
}

export async function POST(request: NextRequest) {
  return handleCleanup(request);
}
