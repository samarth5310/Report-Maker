import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUsageLimits } from '@/lib/limits';
import { checkIpRateLimit, extractClientIp } from '@/lib/ipRateLimit';
import { captureSafeException } from '@/lib/telemetry';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const limits = getUsageLimits();
  const ipCheck = checkIpRateLimit(
    request,
    'coupon-redeem',
    limits.couponAttemptsPerIpPerHour,
    limits.couponIpWindowMs
  );

  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        error: 'RATE_LIMITED',
        message: `Too many coupon attempts from your IP. Please try again after ${ipCheck.resetAt.toLocaleTimeString()}.`,
        resetAt: ipCheck.resetAt.toISOString(),
      },
      { status: 429, headers: { 'Retry-After': String(ipCheck.retryAfterSeconds) } }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Please sign in before redeeming a coupon.' },
      { status: 401 }
    );
  }

  let body: { code?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
  if (!rawCode || rawCode.length > 64) {
    return NextResponse.json(
      { error: 'INVALID_CODE', message: 'Please enter a valid coupon code.' },
      { status: 400 }
    );
  }

  try {
    await supabase.rpc('ensure_user_signup_bonus', {
      p_free_credits: limits.freeCredits,
    });

    const { data: rows, error: rpcErr } = await supabase.rpc('redeem_coupon', {
      p_code: rawCode,
      p_ip_address: extractClientIp(request),
      p_max_attempts_per_hour: limits.couponAttemptsPerUserPerHour,
    });

    if (rpcErr) {
      return NextResponse.json(
        { error: 'REDEEM_FAILED', message: rpcErr.message || 'Could not redeem coupon.' },
        { status: 400 }
      );
    }

    const result = Array.isArray(rows) ? rows[0] : rows;
    if (!result || !result.ok) {
      if (result?.error_code === 'RATE_LIMITED') {
        const resetDate = result.reset_at ? new Date(result.reset_at) : new Date(Date.now() + 3600_000);
        const retrySec = Math.max(10, Math.ceil((resetDate.getTime() - Date.now()) / 1000));
        return NextResponse.json(
          {
            error: 'RATE_LIMITED',
            message: result.message || 'Too many coupon redemption attempts. Please try again later.',
            resetAt: resetDate.toISOString(),
          },
          { status: 429, headers: { 'Retry-After': String(retrySec) } }
        );
      }

      return NextResponse.json(
        {
          error: result?.error_code || 'INVALID_CODE',
          message: result?.message || 'Invalid code',
          balanceAfter: Number(result?.balance_after ?? 0),
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      creditsAdded: Number(result.credits_added),
      balanceAfter: Number(result.balance_after),
      message: result.message || `${result.credits_added} credits added! You now have ${result.balance_after}`,
    });
  } catch (err) {
    captureSafeException(err, { route: 'POST /api/coupons/redeem' });
    return NextResponse.json(
      { error: 'REDEEM_FAILED', message: 'Failed to redeem coupon. Please try again.' },
      { status: 500 }
    );
  }
}
