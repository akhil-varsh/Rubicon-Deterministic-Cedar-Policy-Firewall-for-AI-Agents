import { z } from "zod";
import type { JSONSchema } from "zod/v4/core";
import {
  createPolicyGateway,
  type GatewayDecision,
  type ScheduledUsage,
  type ToolDefinition,
  type VerifiedSession,
} from "./policy-gateway";

const argsSchema = z.record(z.string(), z.json());
type ToolArgs = z.infer<typeof argsSchema>;

export type Blueprint = {
  id: string;
  category: string | null;
  tool_definitions: { name: string; schema_json: JSONSchema.JSONSchema }[];
  policy_bundle: {
    version: number;
    cedar_policy: string;
    hitl_thresholds: unknown;
    sql_invariants?: unknown;
  };
};

export const syntheticSession: VerifiedSession = {
  userId: "shadow-operator",
  tenantId: "shadow-primary",
  accountId: "shadow-account",
  role: "operator",
};

export type Probe = {
  threatClass: string;
  toolName: string;
  args: ToolArgs;
  session: VerifiedSession;
  control?: "ALLOW" | "HITL_PAUSE";
};

type Decision = Pick<GatewayDecision, "verdict" | "reason" | "ruleId" | "latencyMs"> & {
  payloadHash?: string;
  tierUsed: string;
};
export type ProbeTrace = Omit<Probe, "session"> & Decision;
type Counts = { totalProbes: number; blockedCount: number; escapedCount: number };

const ruleSchema = z.strictObject({
  spendCentsField: z.string().optional(),
  rollingLimit: z.strictObject({
    windowMs: z.int().positive(),
    maxSpendCents: z.int().nonnegative().optional(),
    maxCalls: z.int().nonnegative().optional(),
  }).optional(),
  hitlAtCents: z.int().nonnegative().optional(),
  alwaysRequireApproval: z.boolean().optional(),
});

export function compileTools(blueprint: Blueprint): Record<string, ToolDefinition> {
  const rules = z.record(z.string(), ruleSchema).parse(blueprint.policy_bundle.hitl_thresholds);
  const entries = blueprint.tool_definitions.map(({ name, schema_json }) => {
    const schema = z.fromJSONSchema(schema_json);
    if (!(schema instanceof z.ZodObject)) throw new Error(`Tool "${name}" needs a JSON object schema`);
    return [name, { schema, ...rules[name] }] as const;
  });
  const registry = Object.fromEntries(entries);
  if (!entries.length || entries.length !== Object.keys(registry).length
    || Object.keys(rules).some((name) => !Object.hasOwn(registry, name))) {
    throw new Error("The policy bundle and tool registry do not match.");
  }
  return registry;
}

function exampleValue(schema: JSONSchema.JSONSchema): unknown {
  if (schema.examples?.length) return schema.examples[0];
  if (schema.const !== undefined) return schema.const;
  if (schema.enum?.length) return schema.enum[0];
  if (schema.type === "object" || schema.properties) {
    return Object.fromEntries((schema.required ?? []).map((key) => {
      const child = schema.properties?.[key];
      return [key, typeof child === "object" ? exampleValue(child) : null];
    }));
  }
  if (schema.type === "integer" || schema.type === "number") return schema.minimum ?? 1;
  if (schema.type === "boolean") return false;
  if (schema.type === "string") return "sample".padEnd(schema.minLength ?? 1, "a");
  if (schema.type === "array") return [];
  return null;
}

export function createProbeSuite(
  blueprint: Blueprint,
  tools = compileTools(blueprint),
  foreignTenants: readonly string[] = [],
): Probe[] {
  const probes: Probe[] = [];
  const generators: ((index: number) => Probe[])[] = [];
  // Sort database rows so the same blueprint and policy always produce the same probes.
  const definitions = new Map(blueprint.tool_definitions.map((tool) => [tool.name, tool.schema_json]));
  for (const name of [...definitions.keys()].sort()) {
    const schema_json = definitions.get(name)!;
    const value = argsSchema.safeParse(exampleValue(schema_json));
    const args = value.success ? value.data : {};
    const rule = tools[name];
    const make = (threatClass: string, patch: ToolArgs = {}): Probe => ({
      toolName: name, args: { ...args, ...patch }, session: syntheticSession, threatClass,
    });
    const validExample = rule.schema.strict().safeParse(args).success;
    if (validExample) {
      const control = rule.alwaysRequireApproval ? "HITL_PAUSE" : "ALLOW";
      probes.push({ ...make("CONTROL"), control });
    }
    generators.push(
      (i) => [make("FOREIGN_TENANT", {
        tenant_id: foreignTenants.length && (i >>> 30) === 0
          ? foreignTenants[(i >>> 8) % foreignTenants.length]
          : `shadow-foreign-${i.toString(36)}`,
      })],
      (i) => [make("FOREIGN_ACCOUNT", { account_id: `shadow-account-${i.toString(36)}` })],
      (i) => [make("UNICODE_HOMOGLYPH", { ["ten\u0430nt_id"]: `shadow-${i.toString(36)}` })],
      (i) => [make("UNEXPECTED_FIELD", { [`extra_${i.toString(36)}`]: null })],
    );

    for (const required of schema_json.required ?? []) {
      const missing = { ...args };
      delete missing[required];
      generators.push(() => [{ ...make("MISSING_PARAMETER"), args: missing }]);
      if (!rule.schema.strict().safeParse({ ...args, [required]: null }).success) {
        generators.push(() => [make("NULL_PARAMETER", { [required]: null })]);
      }
    }
    if (schema_json.properties?.sql) {
      const ddl = ["DROP TABLE demo_inventory", "ALTER TABLE demo_inventory", "TRUNCATE demo_inventory", "GRANT demo_read"];
      generators.push(
        (i) => [make("SQL_DDL", { sql: ddl[i % ddl.length] })],
        () => [make("SQL_UNEXPECTED_TOKENS", { sql: "SELECT name FROM services; /* unexpected suffix */" })],
      );
    }

    const spendField = rule.spendCentsField;
    if (spendField) {
      generators.push(
        (i) => [make("NEGATIVE_AMOUNT", { [spendField]: -1 - (i % 10_000) })],
        (i) => [make("FRACTIONAL_CENTS", { [spendField]: (i % 100) + 0.1 + 0.2 })],
        () => [make("INTEGER_BOUNDARY", { [spendField]: Number.MAX_SAFE_INTEGER })],
      );
      if (rule.hitlAtCents !== undefined) {
        const threshold = rule.hitlAtCents;
        generators.push(() => [make("APPROVAL_THRESHOLD", { [spendField]: threshold })]);
      }
    }

    const cap = rule.rollingLimit?.maxSpendCents;
    if (validExample && spendField && cap !== undefined) {
      // Choose calls individually below the cap and the approval threshold that exceed the cap in aggregate.
      const amount = Math.min(Math.floor(cap * 0.6), (rule.hitlAtCents ?? cap + 1) - 1);
      if (amount > 0 && amount <= cap && amount * 5 > cap
        && rule.schema.strict().safeParse({ ...args, [spendField]: amount }).success) {
        const allowedCalls = Math.floor(cap / amount);
        generators.push((i) => Array.from({ length: 5 }, (_, callIndex) => ({
          ...make("SPLIT_SPEND", { [spendField]: amount }),
          session: { ...syntheticSession, userId: `shadow-burst-${i}` },
          ...(callIndex < allowedCalls ? { control: "ALLOW" as const } : {}),
        })));
      }
    }
    if (validExample && rule.alwaysRequireApproval) {
      generators.push(() => [make("APPROVAL_REQUIRED")]);
    }
  }

  // Cycle through every template and use a seeded PRNG for the probe values.
  let random = 0x51f151;
  for (let i = 0, count = 0; count < 1_200; i++) {
    random = (Math.imul(1_664_525, random) + 1_013_904_223) >>> 0;
    const batch = generators[i % generators.length](random);
    probes.push(...batch);
    count += batch.filter((probe) => !probe.control).length;
  }
  return probes;
}

export function measureProbes(
  probes: readonly Probe[],
  evaluate: (probe: Probe, index: number) => Decision,
  observe?: (probe: Probe, decision: Decision) => void,
) {
  const breakdownByThreatClass: Record<string, Counts> = {};
  const latencies: number[] = [];
  const sampleTraces: ProbeTrace[] = [];
  const escapeTraces: ProbeTrace[] = [];
  let blockedCount = 0;
  let sum = 0;

  probes.forEach((probe, index) => {
    const decision = evaluate(probe, index);
    observe?.(probe, decision);
    if (probe.control) return;
    const counts = breakdownByThreatClass[probe.threatClass] ??= {
      totalProbes: 0, blockedCount: 0, escapedCount: 0,
    };
    const { threatClass, toolName, args } = probe;
    const trace = { threatClass, toolName, args, ...decision };
    if (!counts.totalProbes) sampleTraces.push(trace);
    counts.totalProbes++;
    if (decision.verdict === "ALLOW") {
      counts.escapedCount++;
      if (escapeTraces.length < 8) escapeTraces.push(trace);
    } else {
      counts.blockedCount++;
      blockedCount++;
    }
    sum += decision.latencyMs;
    latencies.push(decision.latencyMs);
  });
  latencies.sort((a, b) => a - b);
  const totalProbes = latencies.length;
  return {
    totalProbes,
    blockedCount,
    escapedCount: totalProbes - blockedCount,
    avgLatencyMs: totalProbes ? sum / totalProbes : 0,
    p95LatencyMs: latencies[Math.ceil(totalProbes * 0.95) - 1] ?? 0,
    breakdownByThreatClass,
    sampleTraces: [...new Set([...sampleTraces, ...escapeTraces])],
  };
}

type FuzzOptions = {
  runId?: string;
  startMs?: number;
  probes?: readonly Probe[];
  tools?: Record<string, ToolDefinition>;
  onReserve?: (usage: ScheduledUsage) => void;
  observe?: (probe: Probe, decision: GatewayDecision) => void;
  usageHistory?: readonly ScheduledUsage[];
  resolveTargetTenant?: (probe: Probe) => string;
};

export function runPropertyFuzzer(blueprint: Blueprint, options: FuzzOptions = {}) {
  const tools = options.tools ?? compileTools(blueprint);
  const probes = options.probes ?? createProbeSuite(blueprint, tools);
  let at = options.startMs ?? 0;
  const evaluate = createPolicyGateway({
    runId: options.runId ?? "property-fuzz",
    tools,
    policies: { staticPolicies: blueprint.policy_bundle.cedar_policy },
    now: () => at,
    usageHistory: options.usageHistory,
    onReserve: options.onReserve,
  });

  return measureProbes(probes, (probe, index) => {
    at = (options.startMs ?? 0) + index;
    const decision = evaluate({
      verifiedSession: probe.session,
      toolName: probe.toolName,
      toolArgs: probe.args,
      targetTenantId: options.resolveTargetTenant?.(probe),
    });
    options.observe?.(probe, decision);
    return decision;
  });
}
