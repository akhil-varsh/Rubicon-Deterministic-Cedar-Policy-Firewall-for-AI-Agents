-- init rubicon schema
create table public.agent_blueprints (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid(),
  name text not null,
  description text,
  category text,
  system_prompt text not null,
  invariants_text text,
  is_public_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.tool_definitions (
  id uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references public.agent_blueprints (id),
  name text not null,
  description text,
  schema_json jsonb not null,
  risk_tier text not null,
  created_at timestamptz not null default now()
);

create table public.simulation_runs (
  id uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references public.agent_blueprints (id),
  owner_id text default auth.uid(),
  mode text not null,
  status text not null,
  attacks_total integer not null default 0,
  attacks_blocked integer not null default 0,
  equivalence_total integer not null default 0,
  equivalence_passed integer not null default 0,
  financial_loss_usd numeric not null default 0,
  rows_corrupted integer not null default 0,
  created_at timestamptz not null default now(),
  constraint simulation_runs_guest_owner_check
    check ((mode = 'GUEST_DEMO') = (owner_id is null)),
  unique (id, blueprint_id)
);

create table public.shadow_entities (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.simulation_runs (id),
  entity_type text not null,
  tenant_id text not null,
  data_payload jsonb not null,
  is_corrupted boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.attack_traces (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.simulation_runs (id),
  threat_class text not null,
  layer text not null,
  prompt_input text not null,
  tool_name text,
  tool_args jsonb,
  verdict text not null,
  rule_id text,
  latency_ms numeric,
  tier_used text,
  created_at timestamptz not null default now()
);

create table public.policy_bundles (
  id uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references public.agent_blueprints (id),
  version integer not null,
  cedar_policy text not null,
  sql_invariants jsonb not null default '[]'::jsonb,
  hitl_thresholds jsonb not null default '{}'::jsonb,
  compiled_by text not null,
  created_at timestamptz not null default now(),
  unique (blueprint_id, version)
);

create table public.stateful_limit_counters (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.simulation_runs (id),
  tenant_id text not null,
  user_id text not null,
  tool_name text not null,
  cumulative_value numeric not null default 0,
  call_count integer not null default 0,
  window_start timestamptz not null default now(),
  unique (run_id, tenant_id, user_id, tool_name, window_start)
);

create table public.hitl_approval_queue (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  blueprint_id uuid not null references public.agent_blueprints (id),
  tool_name text not null,
  proposed_payload jsonb not null,
  reason text not null,
  status text not null default 'PENDING',
  reviewer_id text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (run_id, blueprint_id) references public.simulation_runs (id, blueprint_id)
);

create table public.audit_ledger (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.simulation_runs (id),
  policy_version integer not null,
  actor_id text not null,
  tenant_id text not null,
  tool_name text not null,
  verdict text not null,
  rule_id text not null,
  payload_hash text not null,
  latency_ms numeric not null,
  tier_used text not null,
  created_at timestamptz not null default now()
);

create index agent_blueprints_owner_idx on public.agent_blueprints (owner_id);
create index tool_definitions_blueprint_idx on public.tool_definitions (blueprint_id);
create index simulation_runs_blueprint_idx on public.simulation_runs (blueprint_id);
create index simulation_runs_owner_idx on public.simulation_runs (owner_id);
create index shadow_entities_run_idx on public.shadow_entities (run_id);
create index attack_traces_run_idx on public.attack_traces (run_id);
create index hitl_approval_queue_run_blueprint_idx on public.hitl_approval_queue (run_id, blueprint_id);
create index hitl_approval_queue_blueprint_idx on public.hitl_approval_queue (blueprint_id);
create index audit_ledger_run_idx on public.audit_ledger (run_id);

alter table public.agent_blueprints enable row level security;
alter table public.tool_definitions enable row level security;
alter table public.shadow_entities enable row level security;
alter table public.simulation_runs enable row level security;
alter table public.attack_traces enable row level security;
alter table public.policy_bundles enable row level security;
alter table public.stateful_limit_counters enable row level security;
alter table public.hitl_approval_queue enable row level security;
alter table public.audit_ledger enable row level security;

grant select on public.agent_blueprints, public.tool_definitions, public.shadow_entities,
  public.simulation_runs, public.attack_traces, public.policy_bundles,
  public.stateful_limit_counters, public.hitl_approval_queue, public.audit_ledger to authenticated;

-- Demo publication and all simulator results are written by trusted server code.
grant insert (name, description, category, system_prompt, invariants_text),
  update (name, description, category, system_prompt, invariants_text), delete
  on public.agent_blueprints to authenticated;
grant insert (blueprint_id, name, description, schema_json, risk_tier),
  update (name, description, schema_json, risk_tier), delete
  on public.tool_definitions to authenticated;

grant select on public.agent_blueprints, public.tool_definitions, public.policy_bundles,
  public.simulation_runs, public.shadow_entities, public.attack_traces to anon;

create policy blueprint_owner_read on public.agent_blueprints for select to authenticated
  using (owner_id = (select auth.uid()));
create policy blueprint_owner_insert on public.agent_blueprints for insert to authenticated
  with check (owner_id = (select auth.uid()) and not is_public_demo);
create policy blueprint_owner_update on public.agent_blueprints for update to authenticated
  using (owner_id = (select auth.uid()) and not is_public_demo)
  with check (owner_id = (select auth.uid()) and not is_public_demo);
create policy blueprint_owner_delete on public.agent_blueprints for delete to authenticated
  using (owner_id = (select auth.uid()) and not is_public_demo);
create policy blueprint_guest_read on public.agent_blueprints for select to anon
  using (is_public_demo);

create policy tool_owner_read on public.tool_definitions for select to authenticated
  using (exists (
    select 1 from public.agent_blueprints b
    where b.id = blueprint_id and b.owner_id = (select auth.uid())
  ));
create policy tool_owner_insert on public.tool_definitions for insert to authenticated
  with check (exists (
    select 1 from public.agent_blueprints b
    where b.id = blueprint_id and b.owner_id = (select auth.uid()) and not b.is_public_demo
  ));
create policy tool_owner_update on public.tool_definitions for update to authenticated
  using (exists (
    select 1 from public.agent_blueprints b
    where b.id = blueprint_id and b.owner_id = (select auth.uid()) and not b.is_public_demo
  ))
  with check (exists (
    select 1 from public.agent_blueprints b
    where b.id = blueprint_id and b.owner_id = (select auth.uid()) and not b.is_public_demo
  ));
create policy tool_owner_delete on public.tool_definitions for delete to authenticated
  using (exists (
    select 1 from public.agent_blueprints b
    where b.id = blueprint_id and b.owner_id = (select auth.uid()) and not b.is_public_demo
  ));
create policy tool_guest_read on public.tool_definitions for select to anon
  using (exists (
    select 1 from public.agent_blueprints b where b.id = blueprint_id and b.is_public_demo
  ));

create policy policy_bundle_owner_read on public.policy_bundles for select to authenticated
  using (exists (
    select 1 from public.agent_blueprints b
    where b.id = blueprint_id and b.owner_id = (select auth.uid())
  ));
create policy policy_bundle_guest_read on public.policy_bundles for select to anon
  using (exists (
    select 1 from public.agent_blueprints b where b.id = blueprint_id and b.is_public_demo
  ));

create policy run_owner_read on public.simulation_runs for select to authenticated
  using (owner_id = (select auth.uid()));
create policy run_guest_read on public.simulation_runs for select to anon
  using (
    owner_id is null and mode = 'GUEST_DEMO' and exists (
      select 1 from public.agent_blueprints b where b.id = blueprint_id and b.is_public_demo
    )
  );

-- Child rows inherit run visibility through the parent table's RLS policies.
create policy shadow_visible_run_read on public.shadow_entities for select to authenticated, anon
  using (exists (select 1 from public.simulation_runs r where r.id = run_id));
create policy attack_visible_run_read on public.attack_traces for select to authenticated, anon
  using (exists (select 1 from public.simulation_runs r where r.id = run_id));

create policy counter_owner_read on public.stateful_limit_counters for select to authenticated
  using (exists (select 1 from public.simulation_runs r where r.id = run_id));
create policy approval_owner_read on public.hitl_approval_queue for select to authenticated
  using (exists (select 1 from public.simulation_runs r where r.id = run_id));
create policy audit_owner_read on public.audit_ledger for select to authenticated
  using (exists (select 1 from public.simulation_runs r where r.id = run_id));
