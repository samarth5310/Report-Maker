import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, requireAdminUser } from '@/lib/supabase/admin';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireAdminUser();
  if (!ctx) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { id } = await context.params;
  const admin = createAdminClient();

  const [{ data: assets }, { data: pdfs }] = await Promise.all([
    admin.from('report_assets').select('storage_path').eq('report_id', id),
    admin.from('generated_pdfs').select('storage_path').eq('report_id', id),
  ]);

  if (assets && assets.length > 0) {
    await admin.storage.from('report-assets').remove(assets.map((a) => a.storage_path));
  }
  if (pdfs && pdfs.length > 0) {
    await admin.storage.from('generated-pdfs').remove(pdfs.map((p) => p.storage_path));
  }

  const { error } = await admin.from('reports').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
