-- =============================================================================
-- Migration 006: Per-Template Download Credit Cost (2 credits for Final Year Phase-2)
-- =============================================================================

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
  v_template_id text;
  v_cost integer := 1;
  v_credits integer;
  v_disabled boolean;
  v_already boolean := false;
  v_download_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select r.template_id into v_template_id
  from public.reports r
  where r.id = p_report_id and r.user_id = v_uid;

  if not found then
    return query select false, 'NOT_FOUND', 'Report not found or access denied.', false, 0;
    return;
  end if;

  -- Enforce 2 credits for the Final Year Project Phase-2 template server-side
  v_cost := case
    when v_template_id = 'bgmit-final-year-phase2-v1' then 2
    else 1
  end;

  -- Lock user profile row to serialize concurrent exports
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

  -- Unchanged revision_hash re-downloads remain free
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

  if v_credits < v_cost then
    return query select
      false,
      'NO_CREDITS',
      case
        when v_credits = 0 then 'No downloads left: redeem a coupon'
        else format('Need %s credits for this template (you have %s): redeem a coupon', v_cost, v_credits)
      end,
      false,
      v_credits;
    return;
  end if;

  v_credits := v_credits - v_cost;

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
    -v_cost,
    'download',
    v_download_id::text,
    format('Clean export (%s %s): %s', v_cost, case when v_cost = 1 then 'credit' else 'credits' end, p_file_name),
    v_credits
  );

  return query select
    true,
    null::text,
    format('Downloaded cleanly (%s %s used).', v_cost, case when v_cost = 1 then 'credit' else 'credits' end),
    true,
    v_credits;
end;
$$;
