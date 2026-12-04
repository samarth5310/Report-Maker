import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';
import { formatCouponsCsv, generateCouponCode } from '@/lib/couponUtils';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  let body: {
    count?: unknown;
    credits?: unknown;
    maxRedemptions?: unknown;
    expiresAt?: unknown;
    prefix?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const count = Number(body.count ?? 10);
  if (!Number.isInteger(count) || count < 1 || count > 500) {
    return NextResponse.json(
      { error: 'INVALID_COUNT', message: 'Count must be between 1 and 500.' },
      { status: 400 }
    );
  }

  const credits = Number(body.credits ?? 5);
  if (!Number.isInteger(credits) || credits < 1 || credits > 1000) {
    return NextResponse.json(
      { error: 'INVALID_CREDITS', message: 'Credits must be an integer between 1 and 1000.' },
      { status: 400 }
    );
  }

  let maxRedemptions: number | null = 1;
  if (body.maxRedemptions === null || body.maxRedemptions === '') {
    maxRedemptions = null;
  } else if (body.maxRedemptions !== undefined) {
    const parsedMax = Number(body.maxRedemptions);
    if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 100_000) {
      return NextResponse.json(
        { error: 'INVALID_MAX_REDEMPTIONS', message: 'Max redemptions must be a positive integer or empty for unlimited.' },
        { status: 400 }
      );
    }
    maxRedemptions = parsedMax;
  }

  let expiresAt: string | null = null;
  if (typeof body.expiresAt === 'string' && body.expiresAt.trim()) {
    const dt = new Date(body.expiresAt.trim());
    if (Number.isNaN(dt.getTime())) {
      return NextResponse.json(
        { error: 'INVALID_EXPIRY', message: 'Invalid expiration date.' },
        { status: 400 }
      );
    }
    expiresAt = dt.toISOString();
  }

  const prefix = typeof body.prefix === 'string' ? body.prefix.slice(0, 8) : '';

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: 'ADMIN_CONFIG_MISSING', message: 'SUPABASE_SERVICE_ROLE_KEY is required.' },
      { status: 503 }
    );
  }

  const seen = new Set<string>();
  while (seen.size < count) {
    seen.add(generateCouponCode(12, prefix));
  }

  const payload = Array.from(seen).map((code) => ({
    code,
    credits,
    max_redemptions: maxRedemptions,
    expires_at: expiresAt,
    is_active: true,
    created_by: ctx.user.id,
  }));

  const { data: inserted, error: insertErr } = await admin
    .from('coupons')
    .insert(payload)
    .select('id, code, credits, max_redemptions, redeemed_count, expires_at, is_active, created_at');

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: 'BULK_CREATE_FAILED', message: insertErr?.message || 'Failed creating batch.' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      coupons: inserted,
      csv: formatCouponsCsv(inserted),
    },
    { status: 201 }
  );
}
