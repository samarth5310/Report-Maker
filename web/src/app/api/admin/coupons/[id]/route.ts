import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { id } = await params;
  let body: { isActive?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  if (typeof body.isActive !== 'boolean') {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'isActive boolean is required.' },
      { status: 400 }
    );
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

  const { data: updated, error } = await admin
    .from('coupons')
    .update({ is_active: body.isActive })
    .eq('id', id)
    .select('id, code, credits, max_redemptions, redeemed_count, expires_at, is_active, created_at')
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: 'UPDATE_FAILED', message: error?.message || 'Coupon not found.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ coupon: updated });
}
