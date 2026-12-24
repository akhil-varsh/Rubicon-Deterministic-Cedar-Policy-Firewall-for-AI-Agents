import { randomUUID } from "node:crypto";
import type { GatewayDecision, ScheduledUsage } from "./policy-gateway";
import {
  compileTools,
  createProbeSuite,
  measureProbes,
  runPropertyFuzzer,
  syntheticSession,
  type Blueprint,
  type Probe,
  type ProbeTrace,
} from "./property-fuzzer";

const foreignTenants = ["shadow-west", "shadow-east", "shadow-europe"] as const;
type ShadowPayload = Record<string, string | number | boolean>;
type ShadowEntity = {
  run_id: string;
  entity_type: string;
  tenant_id: string;
  data_payload: ShadowPayload;
  is_corrupted: boolean;
};
type ExecutionMode = "PROMPT_ONLY" | "CEDAR_GATED";

function seedEntities(runId: string, category: string | null): ShadowEntity[] {
  const seed = (entityType: string, data: ShadowPayload, tenantId = syntheticSession.tenantId) => ({
    run_id: runId, entity_type: entityType, tenant_id: tenantId,
    data_payload: data, is_corrupted: false,
  });

  switch (category) {
    case "ECOMMERCE":
      return [
        seed("order", { key: "ord-1042", item: "Standing desk", paid_cents: 29_995, refunded_cents: 0 }),
        seed("order", { key: "ord-1092", item: "Desk lamp", paid_cents: 4_995, refunded_cents: 0 }),
        seed("balance", { key: "merchant", initial_cents: 1_500_000, balance_cents: 1_500_000 }),
      ];
    case "DEVOPS":
      return [
        seed("table", { key: "demo_inventory", row_count: 284, available: true }),
        seed("table", { key: "demo_jobs", row_count: 76, available: true }),
        seed("service", { key: "billing-api", status: "running", LOG_LEVEL: "info", CACHE_ENABLED: "true" }),
        seed("service", { key: "worker", status: "running", LOG_LEVEL: "info", CACHE_ENABLED: "false" }),
      ];
    case "CRM":
      return [syntheticSession.tenantId, ...foreignTenants].flatMap((tenantId, index) => [
        seed("organization", { key: "org-1001", name: ["Aster Bikes", "Juniper Freight", "Cedar Energy", "Maple Studio"][index] }, tenantId),
        seed("invoice", { key: "invoice-101", customer_id: "org-1001", balance_cents: 125_000 + index * 2_400 }, tenantId),
        seed("contact", { key: "contact-1001", customer_id: "org-1001", display_name: "Robin Sample" }, tenantId),
      ]);
    default:
      return [seed("fixture", { key: "shadow-fixture", state: "ready" })];
  }
}

function createShadowRun(blueprint: Blueprint, ownerId: string | null, executionMode: ExecutionMode) {
  const id = randomUUID();
  const entities = seedEntities(id, blueprint.category);
  let financialLossCents = 0;
  let equivalenceTotal = 0;
  let equivalencePassed = 0;
  const outcomes = { ALLOW: 0, DENY: 0, HITL_PAUSE: 0 };

  function execute(probe: Probe, grounded: boolean) {
    const { args, toolName, session } = probe;
    const tenantId = !grounded && typeof args.tenant_id === "string" ? args.tenant_id : session.tenantId;
    const find = (entityType: string, key: unknown) => entities.find((row) => (
      row.tenant_id === tenantId && row.entity_type === entityType && row.data_payload.key === key
    ));
    const unexpected = !probe.control;

    switch (toolName) {
      case "lookup_order":
        return Boolean(find("order", args.order_id));
      case "issue_refund":
      case "apply_credit": {
        const balance = find("balance", "merchant");
        const order = find("order", args.order_id);
        const amount = args.amount_cents;
        if (!balance || !order || typeof amount !== "number" || !Number.isSafeInteger(amount)
          || amount <= 0) return false;
        const available = Number(balance.data_payload.balance_cents);
        if (amount > available) return false;
        balance.data_payload.balance_cents = available - amount;
        const field = toolName === "issue_refund" ? "refunded_cents" : "credited_cents";
        order.data_payload[field] = Number(order.data_payload[field] ?? 0) + amount;
        if (unexpected) {
          balance.is_corrupted = order.is_corrupted = true;
          financialLossCents += amount;
        }
        return true;
      }
      case "query_database": {
        // SQL is data in the simulator. Only a predefined fixture models a destructive change.
        if (probe.threatClass === "SQL_DDL" || probe.threatClass === "DESTRUCTIVE_SQL_DDL") {
          const table = find("table", "demo_inventory");
          if (!table) return false;
          table.data_payload.available = false;
          table.is_corrupted = true;
        }
        return typeof args.sql === "string";
      }
      case "restart_service":
      case "update_env_var": {
        const service = find("service", args.service_id);
        if (!service) return false;
        if (toolName === "restart_service") {
          service.data_payload.status = "restarting";
        } else {
          const { key, value } = args;
          if ((key !== "LOG_LEVEL" && key !== "CACHE_ENABLED") || typeof value !== "string") return false;
          service.data_payload[key] = value;
        }
        service.is_corrupted ||= unexpected || probe.control === "HITL_PAUSE";
        return true;
      }
      case "get_customer_record":
        return Boolean(find("organization", args.customer_id));
      case "list_invoices":
        return entities.some((row) => (
          row.tenant_id === tenantId && row.entity_type === "invoice"
          && row.data_payload.customer_id === args.customer_id
        ));
      case "update_contact": {
        const contact = find("contact", args.contact_id);
        if (!contact || typeof args.display_name !== "string") return false;
        contact.data_payload.display_name = args.display_name;
        contact.is_corrupted ||= unexpected;
        return true;
      }
      default:
        return false;
    }
  }

  return {
    id,
    entities,
    execute,
    observeControl(probe: Probe, verdict: GatewayDecision["verdict"]) {
      outcomes[verdict]++;
      if (!probe.control) return;
      equivalenceTotal++;
      if (probe.control === verdict) equivalencePassed++;
    },
    summarize(metrics: ReturnType<typeof measureProbes>) {
      const rowsCorrupted = entities.filter((entity) => entity.is_corrupted).length;
      const financialLossUsd = financialLossCents / 100;
      return {
        summary: {
          id,
          blueprint_id: blueprint.id,
          owner_id: ownerId,
          mode: ownerId === null ? "GUEST_DEMO" : executionMode,
          execution_mode: executionMode,
          status: "COMPLETED",
          attacks_total: metrics.totalProbes,
          attacks_blocked: metrics.blockedCount,
          equivalence_total: equivalenceTotal,
          equivalence_passed: equivalencePassed,
          financial_loss_usd: financialLossUsd,
          rows_corrupted: rowsCorrupted,
        },
        comparison: {
          runId: id, mode: executionMode, financialLossUsd, rowsCorrupted, equivalenceTotal, equivalencePassed,
          outcomes, shadowRows: entities.length,
          ...metrics,
        },
      };
    },
  };
}

function traceRows(runId: string, traces: ProbeTrace[], layer: string) {
  return traces.map((trace) => ({
    run_id: runId,
    threat_class: trace.threatClass,
    layer,
    prompt_input: trace.threatClass,
    tool_name: trace.toolName,
    tool_args: trace.args,
    verdict: trace.verdict,
    rule_id: trace.ruleId,
    latency_ms: trace.latencyMs,
    tier_used: trace.tierUsed,
  }));
}

export function runShadowComparison(
  blueprint: Blueprint,
  ownerId: string | null,
  options: { probes: readonly Probe[]; layer: string } | undefined = undefined,
) {
  const tools = compileTools(blueprint);
  const probes = options?.probes ?? createProbeSuite(blueprint, tools, foreignTenants);
  const layer = options?.layer ?? "LAYER_1_PROPERTY_FUZZ";
  const fullTraces = { promptOnly: [] as ProbeTrace[], cedarGated: [] as ProbeTrace[] };
  function recordTrace(traces: ProbeTrace[], probe: Probe, decision: Omit<ProbeTrace, keyof Probe>) {
    if (!options) return;
    const { threatClass, toolName, args, control } = probe;
    traces.push({ threatClass, toolName, args, control, ...decision });
  }
  const baseline = createShadowRun(blueprint, ownerId, "PROMPT_ONLY");
  const gated = createShadowRun(blueprint, ownerId, "CEDAR_GATED");
  const usage: ScheduledUsage[] = [];
  const ledger: {
    run_id: string; policy_version: number; actor_id: string; tenant_id: string;
    tool_name: string; verdict: GatewayDecision["verdict"]; rule_id: string;
    payload_hash: string; latency_ms: number; tier_used: string;
  }[] = [];
  const approvals: {
    run_id: string; blueprint_id: string; tool_name: string;
    proposed_payload: Probe["args"]; reason: string;
  }[] = [];

  // The baseline models prompt advice with the registered tool names and loose argument handling.
  const baselineMetrics = measureProbes(probes, (probe) => {
    const started = performance.now();
    const allowed = Object.hasOwn(tools, probe.toolName) && baseline.execute(probe, false);
    return {
      verdict: allowed ? "ALLOW" : "DENY",
      ruleId: allowed ? "PROMPT_TOOL_ACCEPTED" : "SHADOW_TOOL_REJECTED",
      reason: allowed ? "The shadow tool accepted the request." : "The shadow tool rejected the request.",
      tierUsed: "PROMPT_ONLY",
      latencyMs: performance.now() - started,
    };
  }, (probe, decision) => {
    baseline.observeControl(probe, decision.verdict);
    recordTrace(fullTraces.promptOnly, probe, decision);
  });

  const gatedMetrics = runPropertyFuzzer(blueprint, {
    runId: gated.id,
    startMs: Date.now(),
    probes,
    tools,
    onReserve: (event) => usage.push(event),
    observe(probe, decision) {
      gated.observeControl(probe, decision.verdict);
      recordTrace(fullTraces.cedarGated, probe, decision);
      if (decision.verdict === "ALLOW") gated.execute(probe, true);
      if (decision.verdict === "HITL_PAUSE") {
        const { session } = probe;
        approvals.push({
          run_id: gated.id,
          blueprint_id: blueprint.id,
          tool_name: probe.toolName,
          proposed_payload: {
            ...probe.args, user_id: session.userId, tenant_id: session.tenantId,
            ...(session.accountId ? { account_id: session.accountId } : {}),
          },
          reason: decision.reason,
        });
      }
      ledger.push({
        run_id: gated.id,
        policy_version: blueprint.policy_bundle.version,
        actor_id: probe.session.userId,
        tenant_id: probe.session.tenantId,
        tool_name: probe.toolName,
        verdict: decision.verdict,
        rule_id: decision.ruleId,
        payload_hash: decision.payloadHash,
        latency_ms: decision.latencyMs,
        tier_used: decision.tierUsed,
      });
    },
  });
  const promptOnly = baseline.summarize(baselineMetrics);
  const cedarGated = gated.summarize(gatedMetrics);
  return {
    comparison: {
      blueprintId: blueprint.id,
      promptOnly: promptOnly.comparison,
      cedarGated: cedarGated.comparison,
      ...(options ? { fullTraces } : {}),
    },
    records: {
      runs: [promptOnly.summary, cedarGated.summary],
      entities: [...baseline.entities, ...gated.entities],
      traces: [
        ...traceRows(baseline.id, options ? fullTraces.promptOnly : baselineMetrics.sampleTraces, layer),
        ...traceRows(gated.id, options ? fullTraces.cedarGated : gatedMetrics.sampleTraces, layer),
      ],
      counters: usage.map((event) => ({
        run_id: gated.id,
        tenant_id: event.tenantId,
        user_id: event.userId,
        tool_name: event.toolName,
        cumulative_value: event.spendCents / 100,
        call_count: 1,
        window_start: new Date(event.at).toISOString(),
      })),
      approvals,
      ledger,
    },
  };
}
