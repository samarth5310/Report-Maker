import { type NextRequest } from 'next/server';
import { handleReportRender } from '@/lib/renderProxy';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleReportRender(request, id, 'preview');
}
