import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getUsageLimits } from '@/lib/limits';
import { captureSafeException } from '@/lib/telemetry';

export const dynamic = 'force-dynamic';

function detectSignInMethod(user: {
  app_metadata?: Record<string, unknown>;
  identities?: Array<{ provider?: string }>;
}): { method: 'google' | 'email'; hasPassword: boolean } {
  const providers = Array.isArray(user.app_metadata?.providers)
    ? (user.app_metadata.providers as string[])
    : [];
  const primary = typeof user.app_metadata?.provider === 'string' ? user.app_metadata.provider : '';
  const identityProviders = (user.identities || []).map((i) => i.provider || '');
  const all = new Set([primary, ...providers, ...identityProviders].filter(Boolean));

  const hasGoogle = all.has('google');
  const hasPassword = all.has('email') || (!hasGoogle && all.size === 0);
  return {
    method: hasGoogle && !all.has('email') ? 'google' : hasGoogle && primary === 'google' ? 'google' : 'email',
    hasPassword,
  };
}

async function listAllObjectPaths(
  admin: ReturnType<typeof createAdminClient>,
  bucket: string,
  prefix: string
): Promise<string[]> {
  const results: string[] = [];
  const queue = [prefix];

  while (queue.length > 0) {
    const current = queue.shift()!;
    let offset = 0;
    const limit = 100;

    while (true) {
      const { data: items, error } = await admin.storage.from(bucket).list(current, {
        limit,
        offset,
      });
      if (error || !items || items.length === 0) break;

      for (const item of items) {
        const fullPath = current ? `${current}/${item.name}` : item.name;
        if (item.id === null) {
          queue.push(fullPath);
        } else {
          results.push(fullPath);
        }
      }

      if (items.length < limit) break;
      offset += limit;
    }
  }

  return results;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Please sign in first.' },
      { status: 401 }
    );
  }

  const limits = getUsageLimits();
  await supabase.rpc('ensure_user_signup_bonus', {
    p_free_credits: limits.freeCredits,
  });

  const [
    { data: profile, error: profileErr },
    { count: reportCount },
    { data: redemptions },
    { data: downloads },
    { data: ledgerRows },
  ] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('user_id, email, full_name, college, department, usn, role, download_credits, disabled, created_at, updated_at')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('reports')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id),
    supabase
      .from('coupon_redemptions')
      .select('id, coupon_id, credits_granted, code_snapshot, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('downloads')
      .select('id, report_id, revision_hash, file_name, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('credit_ledger')
      .select('id, change, reason, note, balance_after, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  if (profileErr) {
    return NextResponse.json(
      { error: 'PROFILE_ERROR', message: profileErr.message },
      { status: 500 }
    );
  }

  const downloadList = downloads || [];
  const reportIds = Array.from(new Set(downloadList.map((d) => d.report_id).filter(Boolean)));
  const reportTitleMap = new Map<string, string>();
  if (reportIds.length > 0) {
    const { data: reportRows } = await supabase
      .from('reports')
      .select('id, title')
      .in('id', reportIds);
    for (const r of reportRows || []) {
      reportTitleMap.set(r.id, r.title);
    }
  }

  const recentDownloads = downloadList.map((d) => ({
    ...d,
    report_title: reportTitleMap.get(d.report_id) || 'Deleted or Untitled Report',
  }));

  const lifetimeCreditsUsed = (ledgerRows || []).reduce((acc, row) => {
    if ((row.reason === 'download' || row.reason === 'clean_download') && Number(row.change) < 0) {
      return acc + Math.abs(Number(row.change));
    }
    return acc;
  }, 0);

  const authInfo = detectSignInMethod(user);

  return NextResponse.json({
    profile: profile || {
      user_id: user.id,
      email: user.email || null,
      full_name: '',
      college: '',
      department: '',
      usn: '',
      role: 'user',
      download_credits: limits.freeCredits,
      disabled: false,
      created_at: user.created_at,
      updated_at: user.created_at,
    },
    signInMethod: authInfo.method,
    hasPassword: authInfo.hasPassword,
    reportCount: reportCount ?? 0,
    maxReports: limits.maxReportsPerUser,
    lifetimeCreditsUsed,
    redemptions: redemptions || [],
    recentDownloads,
    ledger: (ledgerRows || []).slice(0, 50),
  });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Please sign in first.' },
      { status: 401 }
    );
  }

  let body: {
    full_name?: unknown;
    college?: unknown;
    department?: unknown;
    usn?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const college = typeof body.college === 'string' ? body.college.trim() : '';
  const department = typeof body.department === 'string' ? body.department.trim() : '';
  const usn = typeof body.usn === 'string' ? body.usn.trim().toUpperCase() : '';

  if (fullName.length < 2 || fullName.length > 100) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', field: 'full_name', message: 'Full name must be between 2 and 100 characters.' },
      { status: 400 }
    );
  }
  if (college.length < 2 || college.length > 150) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', field: 'college', message: 'College name must be between 2 and 150 characters.' },
      { status: 400 }
    );
  }
  if (department.length < 2 || department.length > 120) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', field: 'department', message: 'Department must be between 2 and 120 characters.' },
      { status: 400 }
    );
  }
  if (usn && !/^[A-Z0-9-]{4,20}$/.test(usn)) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        field: 'usn',
        message: 'USN must be 4–20 alphanumeric characters (e.g., 2LB22CS028).',
      },
      { status: 400 }
    );
  }

  const limits = getUsageLimits();
  await supabase.rpc('ensure_user_signup_bonus', {
    p_free_credits: limits.freeCredits,
  });

  const { data: updated, error: updateErr } = await supabase
    .from('user_profiles')
    .update({
      full_name: fullName,
      college,
      department,
      usn,
    })
    .eq('user_id', user.id)
    .select('user_id, email, full_name, college, department, usn, role, download_credits, disabled, created_at, updated_at')
    .single();

  if (updateErr) {
    return NextResponse.json(
      { error: 'UPDATE_FAILED', message: updateErr.message || 'Could not update profile.' },
      { status: 400 }
    );
  }

  return NextResponse.json({ profile: updated });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Please sign in first.' },
      { status: 401 }
    );
  }

  let body: { confirmation?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  if (body.confirmation !== 'DELETE') {
    return NextResponse.json(
      { error: 'CONFIRMATION_REQUIRED', message: 'Type DELETE to confirm account deletion.' },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();

    for (const bucket of ['report-assets', 'generated-pdfs']) {
      const paths = await listAllObjectPaths(admin, bucket, user.id);
      for (let i = 0; i < paths.length; i += 100) {
        await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      }
    }

    await admin.from('reports').delete().eq('user_id', user.id);

    const { error: deleteUserErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteUserErr) {
      throw new Error(deleteUserErr.message);
    }

    await supabase.auth.signOut().catch(() => {});

    return NextResponse.json({ deleted: true });
  } catch (err) {
    captureSafeException(err, { route: 'DELETE /api/profile' });
    return NextResponse.json(
      {
        error: 'DELETE_FAILED',
        message:
          err instanceof Error
            ? err.message
            : 'Could not delete account. Please ensure admin service credentials are configured.',
      },
      { status: 500 }
    );
  }
}
