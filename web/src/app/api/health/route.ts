import { NextResponse } from 'next/server';
import { resolveRenderServiceBaseUrl } from '@/lib/limits';

export const dynamic = 'force-dynamic';

export async function GET() {
  const renderBaseUrl = resolveRenderServiceBaseUrl();

  try {
    const resp = await fetch(`${renderBaseUrl}/health`, {
      signal: AbortSignal.timeout(3000),
      cache: 'no-store',
    });
    if (!resp.ok) {
      return NextResponse.json({
        ok: true,
        renderServiceOk: false,
        message: 'PDF render service is currently unreachable. Please try again shortly.',
      });
    }
    const data = await resp.json();
    return NextResponse.json({
      ok: true,
      renderServiceOk: Boolean(data?.ok),
      queue: data?.queue || null,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      renderServiceOk: false,
      message: 'PDF render service is offline or starting up. Please try again later.',
    });
  }
}
