import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';
import { generateCouponCode, normalizeCouponCode } from '@/lib/couponUtils';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: 'ADMIN_CONFIG_MISSING', message: 'SUPABASE_SERVICE_ROLE_KEY is required.' },
      { status: 503 }
    );
  }

  const [{ data: coupons, error: cErr }, { data: redemptions }, { data: profiles }] =
    await Promise.all([
      admin
        .from('coupons')
        .select('id, code, credits, max_redemptions, redeemed_count, expires_at, is_active, created_by, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      admin
        .from('coupon_redemptions')
        .select('id, coupon_id, user_id, credits_granted, code_snapshot, created_at')
        .order('created_at', { ascending: false })
        .limit(300),
      admin
        .from('user_profiles')
        .select('user_id, email, full_name')
        .limit(500),
    ]);

  if (cErr) {
    return NextResponse.json({ error: cErr.message }, { status: 500 });
  }

  const userMap = new Map<string, { email: string | null; full_name: string }>();
  for (const p of profiles || []) {
    userMap.set(p.user_id, { email: p.email, full_name: p.full_name || '' });
  }

  const enrichedRedemptions = (redemptions || []).map((r) => ({
    ...r,
    user_email: userMap.get(r.user_id)?.email || r.user_id,
    user_name: userMap.get(r.user_id)?.full_name || '',
  }));

  return NextResponse.json({
    coupons: coupons || [],
    redemptions: enrichedRedemptions,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  let body: {
    code?: unknown;
    credits?: unknown;
    maxRedemptions?: unknown;
    expiresAt?: unknown;
    isActive?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const rawCode = typeof body.code === 'string' && body.code.trim() ? normalizeCouponCode(body.code) : generateCouponCode(12);
  if (!/^[A-Z0-9_-]{4,32}$/.test(rawCode)) {
    return NextResponse.json(
      { error: 'INVALID_CODE', message: 'Code must be 4–32 uppercase alphanumeric, hyphen, or underscore characters.' },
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

  let maxRedemptions: number | null = null;
  if (body.maxRedemptions !== null && body.maxRedemptions !== undefined && body.maxRedemptions !== '') {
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

  const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: 'ADMIN_CONFIG_MISSING', message: 'SUPABASE_SERVICE_ROLE_KEY is required.' },
      { status: 503 }
    );
  }

  const { data: inserted, error: insertErr } = await admin
    .from('coupons')
    .insert({
      code: rawCode,
      credits,
      max_redemptions: maxRedemptions,
      expires_at: expiresAt,
      is_active: isActive,
      created_by: ctx.user.id,
    })
    .select('id, code, credits, max_redemptions, redeemed_count, expires_at, is_active, created_by, created_at')
    .single();

  if (insertErr) {
    const status = insertErr.code === '23505' ? 409 : 400;
    return NextResponse.json(
      {
        error: insertErr.code === '23505' ? 'DUPLICATE_CODE' : 'CREATE_FAILED',
        message: insertErr.code === '23505' ? `Coupon "${rawCode}" already exists.` : insertErr.message,
      },
      { status }
    );
  }

  return NextResponse.json({ coupon: inserted }, { status: 201 });
}
