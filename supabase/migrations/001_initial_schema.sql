-- VTU Report Generator — Phase 2 Database Schema, RLS Policies, Triggers, and Rate-Limit RPCs
-- Run via Supabase SQL Editor or `supabase db push`

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Core Reports Table (includes Phase-3-ready status & entitlements)
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled Mini-Project Report',
  template_id text not null default 'bgmit-vtu',
  status text not null default 'draft' check (status in ('draft', 'paid')),
  entitlements jsonb not null default '{
    "plan": "free",
    "can_export_unwatermarked": false,
    "max_renders_per_hour": 10,
    "paid_at": null,
    "payment_provider": null,
    "payment_reference": null
  }'::jsonb,
  wizard_state jsonb not null default '{}'::jsonb,
  report_json jsonb,
  last_rendered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reports_user_updated
  on public.reports (user_id, updated_at desc);

-- Automatically refresh updated_at on updates
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_reports_updated_at on public.reports;
create trigger trg_reports_updated_at
  before update on public.reports
  for each row
  execute function public.set_updated_at();

-- Prevent authenticated browser/client sessions from escalating status or entitlements
create or replace function public.protect_report_billing_fields()
returns trigger
language plpgsql
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if jwt_role <> 'service_role' and auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.user_id := auth.uid();
      new.status := 'draft';
      new.entitlements := '{
        "plan": "free",
        "can_export_unwatermarked": false,
        "max_renders_per_hour": 10,
        "paid_at": null,
        "payment_provider": null,
        "payment_reference": null
      }'::jsonb;
    elsif tg_op = 'UPDATE' then
      if new.user_id is distinct from old.user_id then
        raise exception 'Cannot change report owner';
      end if;
      if new.status is distinct from old.status then
        raise exception 'status can only be modified by server billing workflows';
      end if;
      if new.entitlements is distinct from old.entitlements then
        raise exception 'entitlements can only be modified by server billing workflows';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_report_billing_fields on public.reports;
create trigger trg_protect_report_billing_fields
  before insert or update on public.reports
  for each row
  execute function public.protect_report_billing_fields();

-- ---------------------------------------------------------------------------
-- 2. Uploaded Assets Metadata Table
-- ---------------------------------------------------------------------------
create table if not exists public.report_assets (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('university_logo', 'college_logo', 'figure')),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/png', 'image/jpeg')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  original_filename text,
  created_at timestamptz not null default now()
);

create index if not exists idx_report_assets_report
  on public.report_assets (report_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Render Jobs Audit & Sliding-Window Rate Limit Table
-- ---------------------------------------------------------------------------
create table if not exists public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  job_type text not null default 'preview' check (job_type in ('preview', 'export')),
  status text not null check (status in ('running', 'succeeded', 'failed')),
  watermarked boolean not null default true,
  duration_ms integer,
  error_code text,
  error_message text,
  error_details jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_render_jobs_rate_limit
  on public.render_jobs (user_id, job_type, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Row Level Security Policies
-- ---------------------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.report_assets enable row level security;
alter table public.render_jobs enable row level security;

-- reports policies
drop policy if exists "Users can read own reports" on public.reports;
create policy "Users can read own reports"
  on public.reports for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own reports" on public.reports;
create policy "Users can insert own reports"
  on public.reports for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own reports" on public.reports;
create policy "Users can update own reports"
  on public.reports for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own reports" on public.reports;
create policy "Users can delete own reports"
  on public.reports for delete
  to authenticated
  using (auth.uid() = user_id);

-- report_assets policies
drop policy if exists "Users can read own report assets" on public.report_assets;
create policy "Users can read own report assets"
  on public.report_assets for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own report assets" on public.report_assets;
create policy "Users can insert own report assets"
  on public.report_assets for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.reports r
      where r.id = report_id and r.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own report assets" on public.report_assets;
create policy "Users can delete own report assets"
  on public.report_assets for delete
  to authenticated
  using (auth.uid() = user_id);

-- render_jobs policies: read-only for authenticated users; writes go through SECURITY DEFINER RPCs
drop policy if exists "Users can read own render jobs" on public.render_jobs;
create policy "Users can read own render jobs"
  on public.render_jobs for select
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 5. Atomic Rate-Limited Preview Slot Claim & Completion RPCs
-- ---------------------------------------------------------------------------
create or replace function public.claim_render_job(
  p_report_id uuid,
  p_job_type text default 'preview',
  p_watermarked boolean default true
)
returns table (
  allowed boolean,
  job_id uuid,
  used_in_window integer,
  limit_per_hour integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report public.reports%rowtype;
  v_limit integer := 10;
  v_count integer := 0;
  v_oldest timestamptz;
  v_job_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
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

  if p_job_type = 'export' and (
    v_report.status <> 'paid'
    or coalesce((v_report.entitlements->>'can_export_unwatermarked')::boolean, false) = false
  ) then
    raise exception 'Report is not unlocked for unwatermarked export';
  end if;

  v_limit := greatest(
    1,
    coalesce((v_report.entitlements->>'max_renders_per_hour')::integer, 10)
  );

  -- Serialize per-user claims within transaction to avoid burst bypasses
  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  if p_job_type = 'preview' then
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
  end if;

  insert into public.render_jobs (
    report_id, user_id, job_type, status, watermarked
  ) values (
    p_report_id, v_uid, p_job_type, 'running', p_watermarked
  )
  returning id into v_job_id;

  return query select
    true,
    v_job_id,
    v_count + 1,
    v_limit,
    coalesce(v_oldest + interval '1 hour', now() + interval '1 hour');
end;
$$;

create or replace function public.finish_render_job(
  p_job_id uuid,
  p_status text,
  p_duration_ms integer default null,
  p_error_code text default null,
  p_error_message text default null,
  p_error_details jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_report_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_status not in ('succeeded', 'failed') then
    raise exception 'Invalid completion status';
  end if;

  update public.render_jobs
  set
    status = p_status,
    duration_ms = p_duration_ms,
    error_code = p_error_code,
    error_message = p_error_message,
    error_details = p_error_details,
    completed_at = now()
  where id = p_job_id and user_id = v_uid
  returning report_id into v_report_id;

  if v_report_id is not null and p_status = 'succeeded' then
    update public.reports
    set last_rendered_at = now()
    where id = v_report_id and user_id = v_uid;
  end if;
end;
$$;

grant execute on function public.claim_render_job(uuid, text, boolean) to authenticated;
grant execute on function public.finish_render_job(uuid, text, integer, text, text, jsonb) to authenticated;
