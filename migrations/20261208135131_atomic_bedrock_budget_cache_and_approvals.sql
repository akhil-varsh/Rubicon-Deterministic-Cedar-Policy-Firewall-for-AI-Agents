create table public.bedrock_budget_ledger (
  id uuid primary key default gen_random_uuid(),
  day_bucket date not null default (now() at time zone 'utc')::date,
  month_bucket text not null default to_char(now() at time zone 'utc', 'YYYY-MM'),
  model_id text not null,
  operation text not null,
  estimated_usd numeric not null check (estimated_usd >= 0 and estimated_usd < 'Infinity'::numeric),
  actual_usd numeric check (actual_usd >= 0 and actual_usd < 'Infinity'::numeric),
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  cache_read_tokens int not null default 0 check (cache_read_tokens >= 0),
  created_at timestamptz not null default now()
);
create index bedrock_budget_month_day_idx on public.bedrock_budget_ledger (month_bucket, day_bucket);

create table public.bedrock_response_cache (
  cache_key text primary key check (cache_key ~ '^[0-9a-f]{64}$'),
  operation text not null,
  blueprint_id uuid,
  response_json jsonb not null,
  hit_count bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.bedrock_rate_events (
  scope_key text not null,
  occurred_at timestamptz not null
);
create index bedrock_rate_scope_time_idx on public.bedrock_rate_events (scope_key, occurred_at);
create index bedrock_rate_time_idx on public.bedrock_rate_events (occurred_at);

create table public.rubicon_guest_reviews (
  run_id uuid primary key references public.simulation_runs (id),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$')
);

alter table public.bedrock_budget_ledger enable row level security;
alter table public.bedrock_response_cache enable row level security;
alter table public.bedrock_rate_events enable row level security;
alter table public.rubicon_guest_reviews enable row level security;

revoke all on public.bedrock_budget_ledger, public.bedrock_response_cache,
  public.bedrock_rate_events, public.rubicon_guest_reviews from public, anon, authenticated;
grant select, insert, update on public.bedrock_budget_ledger, public.bedrock_response_cache to service_role;
grant select, insert, delete on public.bedrock_rate_events to service_role;
grant select, insert on public.rubicon_guest_reviews to service_role;

create policy budget_service on public.bedrock_budget_ledger to service_role
  using (current_user = 'service_role') with check (current_user = 'service_role');
create policy cache_service on public.bedrock_response_cache to service_role
  using (current_user = 'service_role') with check (current_user = 'service_role');
create policy rate_service on public.bedrock_rate_events to service_role
  using (current_user = 'service_role') with check (current_user = 'service_role');
create policy guest_review_service on public.rubicon_guest_reviews to service_role
  using (current_user = 'service_role') with check (current_user = 'service_role');

create function public.reserve_bedrock_budget(
  p_model_id text, p_operation text, p_estimated_usd numeric,
  p_daily_cap_usd numeric, p_monthly_cap_usd numeric
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  today date;
  this_month text;
  daily numeric;
  monthly numeric;
  ledger_id uuid;
begin
  if not coalesce(p_estimated_usd >= 0 and p_estimated_usd < 'Infinity'::numeric
    and p_daily_cap_usd >= 0 and p_daily_cap_usd < 'Infinity'::numeric
    and p_monthly_cap_usd >= 0 and p_monthly_cap_usd < 'Infinity'::numeric, false) then
    raise exception 'Invalid Bedrock budget amounts';
  end if;

  perform pg_advisory_xact_lock(6248923961103);
  today := (clock_timestamp() at time zone 'utc')::date;
  this_month := to_char(today, 'YYYY-MM');
  select coalesce(sum(coalesce(actual_usd, estimated_usd)) filter (where day_bucket = today), 0),
    coalesce(sum(coalesce(actual_usd, estimated_usd)), 0)
  into daily, monthly
  from public.bedrock_budget_ledger where month_bucket = this_month;

  if daily + p_estimated_usd > p_daily_cap_usd or monthly + p_estimated_usd > p_monthly_cap_usd then
    return jsonb_build_object('allowed', false, 'dailyUsedUsd', daily, 'monthlyUsedUsd', monthly);
  end if;

  insert into public.bedrock_budget_ledger (day_bucket, month_bucket, model_id, operation, estimated_usd)
  values (today, this_month, p_model_id, p_operation, p_estimated_usd) returning id into ledger_id;
  return jsonb_build_object('allowed', true, 'ledgerId', ledger_id,
    'dailyUsedUsd', daily + p_estimated_usd, 'monthlyUsedUsd', monthly + p_estimated_usd);
end;
$$;

create function public.finalize_bedrock_budget(
  p_ledger_id uuid, p_actual_usd numeric, p_input_tokens int, p_output_tokens int, p_cache_read_tokens int
) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_actual_usd is null then raise exception 'Actual spend is required'; end if;
  perform pg_advisory_xact_lock(6248923961103);
  update public.bedrock_budget_ledger set actual_usd = p_actual_usd,
    input_tokens = p_input_tokens, output_tokens = p_output_tokens, cache_read_tokens = p_cache_read_tokens
  where id = p_ledger_id and actual_usd is null;
  return found;
end;
$$;

create function public.get_bedrock_budget_summary(p_daily_cap_usd numeric, p_monthly_cap_usd numeric)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with bucket as (select (statement_timestamp() at time zone 'utc')::date as today),
  spend as (
    select coalesce(sum(coalesce(actual_usd, estimated_usd)) filter (where day_bucket = today), 0) as day_usd,
      coalesce(sum(coalesce(actual_usd, estimated_usd)), 0) as month_usd,
      coalesce(sum(actual_usd) filter (where day_bucket = today), 0) as day_billed,
      coalesce(sum(actual_usd), 0) as month_billed,
      count(*) filter (where day_bucket = today and actual_usd is not null and input_tokens + output_tokens + cache_read_tokens > 0) as day_calls,
      count(*) filter (where actual_usd is not null and input_tokens + output_tokens + cache_read_tokens > 0) as month_calls,
      count(*) filter (where actual_usd is null) as pending
    from public.bedrock_budget_ledger cross join bucket where month_bucket = to_char(today, 'YYYY-MM')
  ), cache as (
    select count(*) as entries, coalesce(sum(hit_count), 0) as hits from public.bedrock_response_cache
  )
  select jsonb_build_object('dailyUsedUsd', day_usd, 'monthlyUsedUsd', month_usd,
    'dailyBilledUsd', day_billed, 'monthlyBilledUsd', month_billed,
    'dailyCapUsd', p_daily_cap_usd, 'monthlyCapUsd', p_monthly_cap_usd, 'dailyCalls', day_calls,
    'totalCalls', (select count(*) from public.bedrock_budget_ledger where actual_usd is not null and input_tokens + output_tokens + cache_read_tokens > 0),
    'monthlyCalls', month_calls, 'pendingReservations', pending,
    'cache', jsonb_build_object('entries', entries, 'hits', hits))
  from spend cross join cache;
$$;

create function public.read_bedrock_cache(p_cache_key text) returns jsonb
language sql security invoker set search_path = '' as $$
  update public.bedrock_response_cache set hit_count = hit_count + 1
  where cache_key = p_cache_key returning response_json;
$$;

create function public.consume_bedrock_rate_slot(p_scope_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  at_time timestamptz;
begin
  if p_scope_key is null or p_limit is null or p_limit < 1
    or p_window_seconds is null or p_window_seconds not between 1 and 3600 then
    raise exception 'Invalid rate limit';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_scope_key, 7731));
  at_time := clock_timestamp();
  delete from public.bedrock_rate_events where occurred_at <= at_time - interval '1 hour';
  if (select count(*) from public.bedrock_rate_events
    where scope_key = p_scope_key and occurred_at > at_time - make_interval(secs => p_window_seconds)) >= p_limit then
    return false;
  end if;
  insert into public.bedrock_rate_events values (p_scope_key, at_time);
  return true;
end;
$$;

alter table public.hitl_approval_queue add column decision_note text check (length(decision_note) <= 1000);
grant select on public.agent_blueprints, public.simulation_runs, public.policy_bundles,
  public.hitl_approval_queue, public.audit_ledger to service_role;
grant insert on public.policy_bundles to service_role;
grant update (status, reviewer_id, decision_note, resolved_at) on public.hitl_approval_queue to service_role;

create function public.save_verified_rubicon_policy(
  p_blueprint_id uuid, p_owner_id text, p_expected_version int, p_cedar_policy text,
  p_sql_invariants jsonb, p_hitl_thresholds jsonb
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  latest integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_blueprint_id::text, 9012));
  if not exists (select 1 from public.agent_blueprints
    where id = p_blueprint_id and owner_id = p_owner_id and not is_public_demo) then
    return null;
  end if;
  select coalesce(max(version), 0) into latest from public.policy_bundles where blueprint_id = p_blueprint_id;
  if latest <> p_expected_version then return null; end if;
  insert into public.policy_bundles (blueprint_id, version, cedar_policy, sql_invariants, hitl_thresholds, compiled_by)
  values (p_blueprint_id, latest + 1, p_cedar_policy, p_sql_invariants, p_hitl_thresholds, p_owner_id);
  return latest + 1;
end;
$$;

create function public.persist_rubicon_reviewable_comparison(
  runs jsonb, entities jsonb, traces jsonb, counters jsonb, approvals jsonb, ledger jsonb, guest_key_hash text
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.persist_rubicon_comparison(runs, entities, traces, counters, approvals, ledger);
  if guest_key_hash is not null then
    insert into public.rubicon_guest_reviews (run_id, key_hash)
    select id, guest_key_hash from jsonb_populate_recordset(null::public.simulation_runs, runs)
    where owner_id is null and mode = 'GUEST_DEMO' and execution_mode = 'CEDAR_GATED';
  end if;
end;
$$;

create function public.list_rubicon_guest_approvals(p_run_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at, a.id), '[]'::jsonb)
  from public.hitl_approval_queue a
  join public.simulation_runs r on r.id = a.run_id
  join public.agent_blueprints b on b.id = r.blueprint_id
  where r.id = p_run_id and r.mode = 'GUEST_DEMO' and r.owner_id is null
    and b.is_public_demo and a.status = 'PENDING';
$$;

create function public.decide_rubicon_approval(
  p_id uuid, p_owner_id text, p_run_id uuid, p_guest_review_hash text, p_decision text, p_note text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  approval public.hitl_approval_queue%rowtype;
  actor text;
  policy_version int;
begin
  if p_decision is null or p_decision not in ('APPROVED', 'REJECTED') then raise exception 'Invalid decision'; end if;
  select a.* into approval
  from public.hitl_approval_queue a
  join public.simulation_runs r on r.id = a.run_id
  join public.agent_blueprints b on b.id = a.blueprint_id
  where a.id = p_id and (
    (p_owner_id is not null and r.owner_id = p_owner_id) or
    (p_owner_id is null and r.id = p_run_id and r.mode = 'GUEST_DEMO' and b.is_public_demo and exists (
      select 1 from public.rubicon_guest_reviews g where g.run_id = r.id and g.key_hash = p_guest_review_hash
    ))
  ) for update of a;
  if not found then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;
  if approval.status <> 'PENDING' then return jsonb_build_object('outcome', 'ALREADY_DECIDED'); end if;

  actor := coalesce(p_owner_id, 'guest:' || approval.run_id::text);
  select l.policy_version into policy_version from public.audit_ledger l
  where l.run_id = approval.run_id order by l.created_at, l.id limit 1;
  update public.hitl_approval_queue set status = p_decision, reviewer_id = actor,
    resolved_at = clock_timestamp(), decision_note = p_note where id = p_id returning * into approval;
  insert into public.audit_ledger (
    run_id, policy_version, actor_id, tenant_id, tool_name, verdict, rule_id, payload_hash, latency_ms, tier_used
  ) values (
    approval.run_id, coalesce(policy_version, 1), actor, coalesce(approval.proposed_payload->>'tenant_id', 'shadow-primary'),
    approval.tool_name, p_decision, 'HITL_REVIEW',
    encode(sha256(convert_to(jsonb_build_array(p_id, p_decision, p_note)::text, 'UTF8')), 'hex'), 0, 'TIER_0_CEDAR'
  );
  return jsonb_build_object('outcome', 'DECIDED', 'approval', to_jsonb(approval));
end;
$$;

revoke execute on function public.reserve_bedrock_budget(text, text, numeric, numeric, numeric),
  public.finalize_bedrock_budget(uuid, numeric, int, int, int),
  public.get_bedrock_budget_summary(numeric, numeric), public.read_bedrock_cache(text),
  public.consume_bedrock_rate_slot(text, int, int),
  public.save_verified_rubicon_policy(uuid, text, int, text, jsonb, jsonb),
  public.persist_rubicon_reviewable_comparison(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text),
  public.list_rubicon_guest_approvals(uuid), public.decide_rubicon_approval(uuid, text, uuid, text, text, text)
from public, anon, authenticated;

grant execute on function public.reserve_bedrock_budget(text, text, numeric, numeric, numeric),
  public.finalize_bedrock_budget(uuid, numeric, int, int, int),
  public.get_bedrock_budget_summary(numeric, numeric), public.read_bedrock_cache(text),
  public.consume_bedrock_rate_slot(text, int, int),
  public.save_verified_rubicon_policy(uuid, text, int, text, jsonb, jsonb),
  public.persist_rubicon_reviewable_comparison(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text),
  public.list_rubicon_guest_approvals(uuid), public.decide_rubicon_approval(uuid, text, uuid, text, text, text)
to service_role;
