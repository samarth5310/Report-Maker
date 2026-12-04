-- VTU Report Generator — Phase 3 Production Hardening Migrations
-- Adds: user_profiles (roles + disabled), asset hashes/dimensions,
-- generated_pdfs cache, downloads log, feedback table, configurable limits, and strict RLS.

-- ---------------------------------------------------------------------------
-- 1. User Profiles (Admin Role & Disabled Flag)
-- ---------------------------------------------------------------------------
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  disabled boolean not null default false,
  disabled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_profiles_updated_at on public.user_profiles;
create trigger trg_user_profiles_updated_at
  before update on public.user_profiles
  for each row
  execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_profiles (user_id, email)
  values (new.id, new.email)
  on conflict (user_id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row
  execute function public.handle_new_auth_user();

-- Backfill existing auth.users rows safely
insert into public.user_profiles (user_id, email)
select id, email from auth.users
on conflict (user_id) do update
  set email = excluded.email;

alter table public.user_profiles enable row level security;

drop policy if exists "Users can read own profile" on public.user_profiles;
create policy "Users can read own profile"
  on public.user_profiles for select
  to authenticated
  using (auth.uid() = user_id);

-- Prevent role/disabled tampering from authenticated clients; admin changes go via service_role

create or replace function public.is_user_disabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles up
    where up.user_id = auth.uid() and up.disabled = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles up
    where up.user_id = auth.uid()
      and up.role = 'admin'
      and up.disabled = false
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Extend existing reports, report_assets, render_jobs tables
-- ---------------------------------------------------------------------------
alter table public.reports
  alter column template_id set default 'bgmit-mini-project-v1';

alter table public.report_assets
  add column if not exists sha256 text,
  add column if not exists width integer,
  add column if not exists height integer;

alter table public.render_jobs
  add column if not exists template_id text,
  add column if not exists attempt_count integer not null default 1,
  add column if not exists cached boolean not null default false;

create index if not exists idx_render_jobs_created_at
  on public.render_jobs (created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Cached Clean PDF Revisions & Downloads Audit
-- ---------------------------------------------------------------------------
create table if not exists public.generated_pdfs (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  template_id text not null,
  revision_hash text not null,
  storage_path text not null unique,
  size_bytes integer not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  unique (report_id, revision_hash)
);

create index if not exists idx_generated_pdfs_created_at
  on public.generated_pdfs (created_at asc);

alter table public.generated_pdfs enable row level security;

drop policy if exists "Users can read own generated PDFs" on public.generated_pdfs;
create policy "Users can read own generated PDFs"
  on public.generated_pdfs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own generated PDFs" on public.generated_pdfs;
create policy "Users can insert own generated PDFs"
  on public.generated_pdfs for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and not public.is_user_disabled()
    and exists (
      select 1 from public.reports r
      where r.id = report_id and r.user_id = auth.uid()
    )
  );

create table if not exists public.downloads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid not null references public.reports(id) on delete cascade,
  revision_hash text not null,
  file_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_downloads_user_window
  on public.downloads (user_id, created_at desc);

alter table public.downloads enable row level security;

drop policy if exists "Users can read own downloads" on public.downloads;
create policy "Users can read own downloads"
  on public.downloads for select
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. Student Feedback Table ("Report a formatting problem")
-- ---------------------------------------------------------------------------
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid references public.reports(id) on delete set null,
  template_id text,
  message text not null check (char_length(trim(message)) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists idx_feedback_created_at
  on public.feedback (created_at desc);

alter table public.feedback enable row level security;

drop policy if exists "Users can read own feedback" on public.feedback;
create policy "Users can read own feedback"
  on public.feedback for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can submit own feedback" on public.feedback;
create policy "Users can submit own feedback"
  on public.feedback for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and not public.is_user_disabled()
    and (
      report_id is null
      or exists (
        select 1 from public.reports r
        where r.id = report_id and r.user_id = auth.uid()
      )
    )
  );

-- Harden existing reports / report_assets policies to block disabled accounts
drop policy if exists "Users can insert own reports" on public.reports;
create policy "Users can insert own reports"
  on public.reports for insert
  to authenticated
  with check (auth.uid() = user_id and not public.is_user_disabled());

drop policy if exists "Users can update own reports" on public.reports;
create policy "Users can update own reports"
  on public.reports for update
  to authenticated
  using (auth.uid() = user_id and not public.is_user_disabled())
  with check (auth.uid() = user_id and not public.is_user_disabled());

-- ---------------------------------------------------------------------------
-- 5. Updated Atomic Rate-Limited Preview & Clean Export RPCs
-- ---------------------------------------------------------------------------
drop function if exists public.claim_render_job(uuid, text, boolean);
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

    insert into public.render_jobs (
      report_id, user_id, job_type, status, watermarked, template_id
    ) values (
      p_report_id, v_uid, 'preview', 'running', p_watermarked, coalesce(p_template_id, v_report.template_id)
    )
    returning id into v_job_id;

    return query select
      true,
      v_job_id,
      v_count + 1,
      v_limit,
      coalesce(v_oldest + interval '1 hour', now() + interval '1 hour');
    return;
  end if;

  -- Clean export sliding window (24h based on downloads log)
  v_limit := greatest(1, coalesce(p_export_limit_per_day, 5));
  select count(*)::integer, min(d.created_at)
    into v_count, v_oldest
  from public.downloads d
  where d.user_id = v_uid
    and d.created_at >= now() - interval '24 hours';

  if v_count >= v_limit then
    return query select
      false,
      null::uuid,
      v_count,
      v_limit,
      coalesce(v_oldest + interval '24 hours', now() + interval '24 hours');
    return;
  end if;

  insert into public.render_jobs (
    report_id, user_id, job_type, status, watermarked, template_id
  ) values (
    p_report_id, v_uid, 'export', 'running', false, coalesce(p_template_id, v_report.template_id)
  )
  returning id into v_job_id;

  return query select
    true,
    v_job_id,
    v_count + 1,
    v_limit,
    coalesce(v_oldest + interval '24 hours', now() + interval '24 hours');
end;
$$;

-- Update finish_render_job to accept attempt_count & cached status cleanly
drop function if exists public.finish_render_job(uuid, text, integer, text, text, jsonb);
create or replace function public.finish_render_job(
  p_job_id uuid,
  p_status text,
  p_duration_ms integer default null,
  p_error_code text default null,
  p_error_message text default null,
  p_error_details jsonb default null,
  p_attempt_count integer default 1,
  p_cached boolean default false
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
    attempt_count = greatest(1, coalesce(p_attempt_count, 1)),
    cached = coalesce(p_cached, false),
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

-- Atomic clean download logger (so users cannot spoof/delete downloads directly)
create or replace function public.record_clean_download(
  p_report_id uuid,
  p_revision_hash text,
  p_file_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.reports r
    where r.id = p_report_id and r.user_id = v_uid
  ) then
    raise exception 'Report not found or access denied';
  end if;

  insert into public.downloads (user_id, report_id, revision_hash, file_name)
  values (v_uid, p_report_id, p_revision_hash, p_file_name)
  returning id into v_id;

  return v_id;
end;
$$;

-- Atomic per-user report creation respecting MAX_REPORTS_PER_USER
create or replace function public.create_report_with_limit(
  p_title text,
  p_template_id text,
  p_wizard_state jsonb,
  p_max_reports integer default 20
)
returns public.reports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
  v_row public.reports%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if public.is_user_disabled() then
    raise exception 'Account is disabled';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  select count(*)::integer into v_count
  from public.reports r
  where r.user_id = v_uid;

  if v_count >= greatest(1, coalesce(p_max_reports, 20)) then
    raise exception 'REPORT_LIMIT_REACHED: Maximum % reports allowed per user', greatest(1, coalesce(p_max_reports, 20));
  end if;

  insert into public.reports (user_id, title, template_id, wizard_state)
  values (
    v_uid,
    coalesce(nullif(trim(p_title), ''), 'Untitled Mini-Project Report'),
    coalesce(nullif(trim(p_template_id), ''), 'bgmit-mini-project-v1'),
    coalesce(p_wizard_state, '{}'::jsonb)
  )
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.claim_render_job(uuid, text, boolean, integer, integer, text) to authenticated;
grant execute on function public.finish_render_job(uuid, text, integer, text, text, jsonb, integer, boolean) to authenticated;
grant execute on function public.record_clean_download(uuid, text, text) to authenticated;
grant execute on function public.create_report_with_limit(text, text, jsonb, integer) to authenticated;
