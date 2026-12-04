import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { userId } = await params;
  let body: { delta?: unknown; reason?: unknown; note?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const delta = Number(body.delta);
  if (!Number.isInteger(delta) || delta === 0 || delta < -1000 || delta > 1000) {
    return NextResponse.json(
      { error: 'INVALID_DELTA', message: 'Credit adjustment must be a non-zero integer between -1000 and 1000.' },
      { status: 400 }
    );
  }

  const reason = body.reason === 'refund' ? 'refund' : 'admin_adjustment';
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : 'Admin credit adjustment';

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: 'ADMIN_CONFIG_MISSING', message: 'SUPABASE_SERVICE_ROLE_KEY is required.' },
      { status: 503 }
    );
  }

  const { data: rows, error: rpcErr } = await admin.rpc('admin_adjust_user_credits', {
    p_target_user_id: userId,
    p_delta: delta,
    p_reason: reason,
    p_note: note,
    p_reference_id: ctx.user.id,
  });

  if (rpcErr) {
    return NextResponse.json(
      { error: 'ADJUST_FAILED', message: rpcErr.message },
      { status: 400 }
    );
  }

  const result = Array.isArray(rows) ? rows[0] : rows;
  if (!result || !result.ok) {
    return NextResponse.json(
      { error: 'ADJUST_REJECTED', message: result?.error_message || 'Could not adjust credits.' },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    userId,
    balanceAfter: Number(result.balance_after),
  });
}
