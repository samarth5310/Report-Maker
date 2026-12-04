import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { status?: string };
  if (body.status !== 'open' && body.status !== 'resolved') {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('feedback')
    .update({ status: body.status })
    .eq('id', id)
    .select('id, status')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ feedback: data });
}
