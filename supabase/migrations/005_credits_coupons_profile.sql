-- VTU Report Generator — Phase 4: Profile Metadata, Download Credits, Credit Ledger & Coupons
-- Keep engine untouched. All credit & coupon state transitions run inside atomic SECURITY DEFINER transactions.

-- ---------------------------------------------------------------------------
-- 1. Extend user_profiles with editable fields, download_credits, and trigger protection
-- ---------------------------------------------------------------------------
alter table public.user_profiles
  add column if not exists full_name text,
  add column if not exists college text,
  add column if not exists department text,
  add column if not exists usn text,
  add column if not exists download_credits integer not null default 1 check (download_credits >= 0);

-- Prevent non-service_role clients from mutating role, disabled state, or download_credits directly
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if jwt_role <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    if tg_op = 'UPDATE' then
      if new.user_id is distinct from old.user_id then
        raise exception 'Cannot change user_id';
      end if;
      if new.role is distinct from old.role then
        raise exception 'role can only be modified by server admin workflows';
      end if;
      if new.disabled is distinct from old.disabled or new.disabled_reason is distinct from old.disabled_reason then
        raise exception 'disabled status can only be modified by admin workflows';
      end if;
      if new.download_credits is distinct from old.download_credits then
        raise exception 'download_credits cannot be modified directly';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.user_profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.user_profiles
  for each row
  execute function public.protect_profile_privileged_fields();

-- Allow authenticated users to update ONLY their editable profile fields
-- (role, disabled, download_credits are blocked by trigger above and absent from update_own_profile RPC)
drop policy if exists "Users can update own editable profile" on public.user_profiles;
create policy "Users can update own editable profile"
  on public.user_profiles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2. Immutable Credit Ledger Audit Trail
-- ---------------------------------------------------------------------------
create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  change integer not null check (change <> 0),
  reason text not null check (
    reason in ('signup_bonus', 'coupon', 'download', 'admin_adjustment', 'refund')
  ),
  reference_id text,
  note text,
  balance_after integer not null check (balance_after >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_credit_ledger_user_created
  on public.credit_ledger (user_id, created_at desc);

alter table public.credit_ledger enable row level security;

drop policy if exists "Users can read own credit ledger" on public.credit_ledger;
create policy "Users can read own credit ledger"
  on public.credit_ledger for select
  to authenticated
  using (auth.uid() = user_id);

-- Backfill signup_bonus ledger rows cleanly for existing users so download_credits = SUM(ledger.change)
insert into public.credit_ledger (user_id, change, reason, reference_id, note, balance_after)
select
  up.user_id,
  greatest(1, up.download_credits),
  'signup_bonus',
  up.user_id::text,
  'Initial free download credit',
  greatest(1, up.download_credits)
from public.user_profiles up
where not exists (
  select 1 from public.credit_ledger cl where cl.user_id = up.user_id
);

-- Ensure signup trigger populates both user_profiles AND credit_ledger atomically
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bonus integer := 1;
begin
  begin
    v_bonus := greatest(0, coalesce(nullif(current_setting('app.free_credits', true), '')::integer, 1));
  exception when others then
    v_bonus := 1;
  end;

  insert into public.user_profiles (user_id, email, download_credits)
  values (new.id, new.email, v_bonus)
  on conflict (user_id) do update
    set email = excluded.email;

  if v_bonus > 0 then
    insert into public.credit_ledger (user_id, change, reason, reference_id, note, balance_after)
    values (new.id, v_bonus, 'signup_bonus', new.id::text, 'Welcome free download credit', v_bonus);
  end if;

  return new;
end;
$$;

-- Helper called on profile load to reconcile FREE_CREDITS env if user signed up cleanly via non-DB-config path
create or replace function public.ensure_user_signup_bonus(p_free_credits integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_bonus integer := greatest(0, coalesce(p_free_credits, 1));
  v_bal integer;
  v_has_ledger boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_profiles (user_id, download_credits)
  values (v_uid, 0)
  on conflict (user_id) do nothing;

  select download_credits into v_bal
  from public.user_profiles
  where user_id = v_uid
  for update;

  select exists(select 1 from public.credit_ledger where user_id = v_uid) into v_has_ledger;

  if not v_has_ledger and v_bonus > 0 then
    v_bal := v_bal + v_bonus;
    update public.user_profiles
    set download_credits = v_bal
    where user_id = v_uid;

    insert into public.credit_ledger (user_id, change, reason, reference_id, note, balance_after)
    values (v_uid, v_bonus, 'signup_bonus', v_uid::text, 'Initial free download credit', v_bal);
  end if;

  return v_bal;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Coupons, Coupon Redemptions & Attempt Rate-Limit Tracking
-- ---------------------------------------------------------------------------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(trim(code)) and char_length(code) >= 4),
  credits integer not null default 5 check (credits > 0),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redeemed_count integer not null default 0 check (redeemed_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  credits_granted integer not null check (credits_granted > 0),
  code_snapshot text not null,
  created_at timestamptz not null default now(),
  unique (coupon_id, user_id)
);

create index if not exists idx_coupon_redemptions_user
  on public.coupon_redemptions (user_id, created_at desc);

create table if not exists public.coupon_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ip_address text,
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_coupon_attempts_user_window
  on public.coupon_attempts (user_id, created_at desc);

-- Strict RLS: users can NEVER read `coupons` or `coupon_attempts`, only own `coupon_redemptions`
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.coupon_attempts enable row level security;

drop policy if exists "Users can read own coupon redemptions" on public.coupon_redemptions;
create policy "Users can read own coupon redemptions"
  on public.coupon_redemptions for select
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. Remove 5/day export cap from claim_render_job (keep hourly preview cap & job log)
-- ---------------------------------------------------------------------------
drop function if exists public.claim_render_job(uuid, text, boolean, integer, integer, text);
create or replace function public.claim_render_job(
  p_report_id uuid,
  p_job_type text default 'preview',
  p_watermarked boolean default true,
  p_preview_limit_per_hour integer default 10,
  p_export_limit_per_day integer default 5,
  p_template_id text default null
)
returns table (
  allowed boolean,
  job_id uuid,
  used_in_window integer,
  limit_value integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.reports%rowtype;
  v_limit integer;
  v_count integer := 0;
  v_oldest timestamptz;
  v_job_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if public.is_user_disabled() then
    raise exception 'Account is disabled';
  end if;

  if p_job_type not in ('preview', 'export') then
    raise exception 'Invalid job_type';
  end if;

  select * into v_report
  from public.reports r
  where r.id = p_report_id and r.user_id = v_uid;

  if not found then
    raise exception 'Report not found or access denied';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  if p_job_type = 'preview' then
    v_limit := greatest(1, coalesce(p_preview_limit_per_hour, 10));
    select count(*)::integer, min(rj.created_at)
      into v_count, v_oldest
    from public.render_jobs rj
    where rj.user_id = v_uid
      and rj.job_type = 'preview'
      and rj.created_at >= now() - interval '1 hour';

    if v_count >= v_limit then
      return query select
        false,
        null::uuid,
        v_count,
        v_limit,
        coalesce(v_oldest + interval '1 hour', now() + interval '1 hour');
      return;
    end if;
  else
    -- Clean exports are gated by download_credits rather than a daily cap
    v_limit := greatest(1, coalesce(p_export_limit_per_day, 999999));
    v_count := 0;
  end if;

  insert into public.render_jobs (
    report_id, user_id, job_type, status, watermarked, template_id
  ) values (
    p_report_id, v_uid, p_job_type, 'running', p_watermarked, coalesce(p_template_id, v_report.template_id)
  )
  returning id into v_job_id;

  return query select
    true,
    v_job_id,
    case when p_job_type = 'preview' then v_count + 1 else 0 end,
    v_limit,
    coalesce(v_oldest + interval '1 hour', now() + interval '1 hour');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Atomic Download Credit Consumption RPC (only after clean PDF succeeds)
-- ---------------------------------------------------------------------------
create or replace function public.consume_download_credit(
  p_report_id uuid,
  p_revision_hash text,
  p_file_name text
)
returns table (
  ok boolean,
  error_code text,
  message text,
  credit_consumed boolean,
  balance_after integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_credits integer;
  v_disabled boolean;
  v_already boolean := false;
  v_download_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.reports r
    where r.id = p_report_id and r.user_id = v_uid
  ) then
    return query select false, 'NOT_FOUND', 'Report not found or access denied.', false, 0;
    return;
  end if;

  -- Serialize all credit operations for this user row
  select up.download_credits, up.disabled
    into v_credits, v_disabled
  from public.user_profiles up
  where up.user_id = v_uid
  for update;

  if not found then
    return query select false, 'PROFILE_MISSING', 'User profile not found.', false, 0;
    return;
  end if;

  if v_disabled then
    return query select false, 'ACCOUNT_DISABLED', 'Account is disabled.', false, v_credits;
    return;
  end if;

  -- Check if this exact revision_hash was already downloaded by this user -> FREE re-download
  select exists (
    select 1 from public.downloads d
    where d.user_id = v_uid
      and d.report_id = p_report_id
      and d.revision_hash = p_revision_hash
  ) into v_already;

  if v_already then
    insert into public.downloads (user_id, report_id, revision_hash, file_name)
    values (v_uid, p_report_id, p_revision_hash, p_file_name);

    return query select true, null::text, 'Re-downloading unchanged report (no credit charged).', false, v_credits;
    return;
  end if;

  if v_credits <= 0 then
    return query select false, 'NO_CREDITS', 'No downloads left: redeem a coupon', false, 0;
    return;
  end if;

  v_credits := v_credits - 1;

  update public.user_profiles
  set download_credits = v_credits
  where user_id = v_uid;

  insert into public.downloads (user_id, report_id, revision_hash, file_name)
  values (v_uid, p_report_id, p_revision_hash, p_file_name)
  returning id into v_download_id;

  insert into public.credit_ledger (
    user_id, change, reason, reference_id, note, balance_after
  ) values (
    v_uid,
    -1,
    'download',
    v_download_id::text,
    'Clean PDF export: ' || p_file_name,
    v_credits
  );

  return query select true, null::text, 'Downloaded clean PDF (1 credit used).', true, v_credits;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Atomic Coupon Redemption RPC (SECURITY DEFINER)
-- ---------------------------------------------------------------------------
create or replace function public.redeem_coupon(
  p_code text,
  p_ip_address text default null,
  p_max_attempts_per_hour integer default 10
)
returns table (
  ok boolean,
  error_code text,
  message text,
  credits_added integer,
  balance_after integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_coupon public.coupons%rowtype;
  v_attempt_count integer := 0;
  v_oldest timestamptz;
  v_credits integer;
  v_disabled boolean;
  v_masked text;
  v_limit integer := greatest(1, coalesce(p_max_attempts_per_hour, 10));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Lock profile first to serialize redemption attempts per user and fetch current credits
  select up.download_credits, up.disabled
    into v_credits, v_disabled
  from public.user_profiles up
  where up.user_id = v_uid
  for update;

  if v_disabled then
    return query select false, 'ACCOUNT_DISABLED', 'Account is disabled.', 0, coalesce(v_credits, 0), null::timestamptz;
    return;
  end if;

  -- Per-user brute-force rate limit (default 10 attempts / hour)
  select count(*)::integer, min(ca.created_at)
    into v_attempt_count, v_oldest
  from public.coupon_attempts ca
  where ca.user_id = v_uid
    and ca.created_at >= now() - interval '1 hour';

  if v_attempt_count >= v_limit then
    return query select
      false,
      'RATE_LIMITED',
      'Too many coupon attempts. Try again later.',
      0,
      v_credits,
      coalesce(v_oldest + interval '1 hour', now() + interval '1 hour');
    return;
  end if;

  if v_code = '' then
    insert into public.coupon_attempts (user_id, ip_address, succeeded) values (v_uid, p_ip_address, false);
    return query select false, 'INVALID_CODE', 'Invalid code', 0, v_credits, null::timestamptz;
    return;
  end if;

  select * into v_coupon
  from public.coupons c
  where c.code = v_code
  for update;

  if not found or not v_coupon.is_active then
    insert into public.coupon_attempts (user_id, ip_address, succeeded) values (v_uid, p_ip_address, false);
    return query select false, 'INVALID_CODE', 'Invalid code', 0, v_credits, null::timestamptz;
    return;
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    insert into public.coupon_attempts (user_id, ip_address, succeeded) values (v_uid, p_ip_address, false);
    return query select false, 'COUPON_EXPIRED', 'Coupon expired', 0, v_credits, null::timestamptz;
    return;
  end if;

  if v_coupon.max_redemptions is not null and v_coupon.redeemed_count >= v_coupon.max_redemptions then
    insert into public.coupon_attempts (user_id, ip_address, succeeded) values (v_uid, p_ip_address, false);
    return query select false, 'COUPON_LIMIT_REACHED', 'Coupon limit reached', 0, v_credits, null::timestamptz;
    return;
  end if;

  if exists (
    select 1 from public.coupon_redemptions cr
    where cr.coupon_id = v_coupon.id and cr.user_id = v_uid
  ) then
    insert into public.coupon_attempts (user_id, ip_address, succeeded) values (v_uid, p_ip_address, false);
    return query select false, 'ALREADY_REDEEMED', 'You already used this coupon', 0, v_credits, null::timestamptz;
    return;
  end if;

  v_masked := case
    when char_length(v_coupon.code) <= 4 then repeat('*', char_length(v_coupon.code))
    else left(v_coupon.code, 2) || repeat('*', char_length(v_coupon.code) - 4) || right(v_coupon.code, 2)
  end;

  insert into public.coupon_redemptions (coupon_id, user_id, credits_granted, code_snapshot)
  values (v_coupon.id, v_uid, v_coupon.credits, v_masked);

  update public.coupons
  set redeemed_count = redeemed_count + 1
  where id = v_coupon.id;

  v_credits := v_credits + v_coupon.credits;

  update public.user_profiles
  set download_credits = v_credits
  where user_id = v_uid;

  insert into public.credit_ledger (
    user_id, change, reason, reference_id, note, balance_after
  ) values (
    v_uid,
    v_coupon.credits,
    'coupon',
    v_coupon.id::text,
    'Redeemed coupon ' || v_masked,
    v_credits
  );

  insert into public.coupon_attempts (user_id, ip_address, succeeded)
  values (v_uid, p_ip_address, true);

  return query select
    true,
    null::text,
    format('%s credits added! You now have %s', v_coupon.credits, v_credits),
    v_coupon.credits,
    v_credits,
    null::timestamptz;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Admin Credit Adjustment RPC (atomic update + credit_ledger entry)
-- ---------------------------------------------------------------------------
create or replace function public.admin_adjust_user_credits(
  p_target_user_id uuid,
  p_delta integer,
  p_reason text default 'admin_adjustment',
  p_note text default null,
  p_reference_id text default null
)
returns table (
  ok boolean,
  balance_after integer,
  error_message text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur integer;
  v_next integer;
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if v_jwt_role <> 'service_role' and not public.is_admin() and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Admin privileges required';
  end if;

  if p_delta = 0 then
    return query select false, 0, 'Credit change must be non-zero.';
    return;
  end if;

  if p_reason not in ('admin_adjustment', 'refund', 'signup_bonus') then
    return query select false, 0, 'Invalid adjustment reason.';
    return;
  end if;

  select download_credits into v_cur
  from public.user_profiles
  where user_id = p_target_user_id
  for update;

  if not found then
    return query select false, 0, 'Target user profile not found.';
    return;
  end if;

  v_next := v_cur + p_delta;
  if v_next < 0 then
    return query select false, v_cur, format('Cannot revoke %s credits when user only has %s.', abs(p_delta), v_cur);
    return;
  end if;

  update public.user_profiles
  set download_credits = v_next
  where user_id = p_target_user_id;

  insert into public.credit_ledger (
    user_id, change, reason, reference_id, note, balance_after
  ) values (
    p_target_user_id,
    p_delta,
    p_reason,
    coalesce(p_reference_id, auth.uid()::text),
    coalesce(nullif(trim(p_note), ''), 'Admin credit adjustment'),
    v_next
  );

  return query select true, v_next, null::text;
end;
$$;

grant execute on function public.ensure_user_signup_bonus(integer) to authenticated;
grant execute on function public.claim_render_job(uuid, text, boolean, integer, integer, text) to authenticated;
grant execute on function public.consume_download_credit(uuid, text, text) to authenticated;
grant execute on function public.redeem_coupon(text, text, integer) to authenticated;
grant execute on function public.admin_adjust_user_credits(uuid, integer, text, text, text) to service_role, authenticated;
