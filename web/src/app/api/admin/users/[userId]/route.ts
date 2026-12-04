import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { userId } = await context.params;
  if (userId === ctx.user.id) {
    return NextResponse.json(
      { error: 'CANNOT_DISABLE_SELF', message: 'You cannot disable your own active admin account.' },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    disabled?: boolean;
    disabled_reason?: string;
  };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('user_profiles')
    .update({
      disabled: Boolean(body.disabled),
      disabled_reason: body.disabled ? String(body.disabled_reason || 'Disabled by administrator').slice(0, 240) : null,
    })
    .eq('user_id', userId)
    .select('user_id, email, role, disabled, disabled_reason')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ user: data });
}
