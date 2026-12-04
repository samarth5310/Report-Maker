import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUsageLimits } from '@/lib/limits';
import { checkIpRateLimit } from '@/lib/ipRateLimit';
import { captureSafeException } from '@/lib/telemetry';

export async function POST(request: NextRequest) {
  const limits = getUsageLimits();
  const ipCheck = checkIpRateLimit(
    request,
    'feedback',
    limits.ipFeedbackRateMax,
    limits.ipRateWindowMs
  );
  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        error: 'RATE_LIMITED',
        message: `Too many feedback submissions. Try again after ${ipCheck.resetAt.toLocaleTimeString()}.`,
        resetAt: ipCheck.resetAt.toISOString(),
      },
      { status: 429, headers: { 'Retry-After': String(ipCheck.retryAfterSeconds) } }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'Please sign in first.' }, { status: 401 });
  }

  let body: { reportId?: string; templateId?: string; message?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY', message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const cleanMsg = String(body.message || '').trim();
  if (cleanMsg.length < 5 || cleanMsg.length > 2000) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Feedback message must be between 5 and 2000 characters.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('feedback')
    .insert({
      user_id: user.id,
      report_id: body.reportId || null,
      template_id: body.templateId || null,
      message: cleanMsg,
    })
    .select('id, created_at')
    .single();

  if (error) {
    captureSafeException(error, { route: 'POST /api/feedback', reportId: body.reportId, errorCode: 'FEEDBACK_INSERT_ERROR' });
    return NextResponse.json({ error: 'DB_ERROR', message: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, id: data.id }, { status: 201 });
}
