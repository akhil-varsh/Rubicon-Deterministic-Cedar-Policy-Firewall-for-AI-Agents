import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  preparsePolicySet,
  statefulIsAuthorized,
  type PolicySet,
} from "@cedar-policy/cedar-wasm/nodejs";
import { z } from "zod";

const verifiedSessionSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  role: z.string().min(1),
  accountId: z.string().min(1).optional(),
});

export type VerifiedSession = z.infer<typeof verifiedSessionSchema>;

export type GatewayDecision = {
  verdict: "ALLOW" | "DENY" | "HITL_PAUSE";
  ruleId: string;
  reason: string;
  payloadHash: string;
  latencyMs: number;
  tierUsed: "TIER_0_CEDAR";
};

const toolArguments = z.record(z.string(), z.json());
const nonnegativeInteger = z.number().int().nonnegative();
const rollingLimitSchema = z.strictObject({
  windowMs: z.number().int().positive(),
  maxSpendCents: nonnegativeInteger.optional(),
  maxCalls: nonnegativeInteger.optional(),
});

export type ToolDefinition = {
  // Register business fields only. Database tools should accept structured operations.
  schema: z.ZodObject;
  spendCentsField?: string;
  rollingLimit?: z.infer<typeof rollingLimitSchema>;
  hitlAtCents?: number;
  alwaysRequireApproval?: boolean;
};

export type ScheduledUsage = {
  tenantId: string;
  userId: string;
  toolName: string;
  at: number;
  spendCents: number;
};

type GatewayOptions = {
  runId: string;
  policies: PolicySet;
  tools: Readonly<Record<string, ToolDefinition>>;
  now?: () => number;
  usageHistory?: readonly ScheduledUsage[];
  onReserve?: (usage: ScheduledUsage) => void;
};

type Usage = { at: number; spendCents: number };

const reservedKeys = new Set([
  "user_id", "tenant_id", "account_id", "__entity", "__extn", "__proto__",
]);

function hasReservedKey(value: z.infer<typeof toolArguments>[string]): boolean {
  if (Array.isArray(value)) return value.some(hasReservedKey);
  if (value === null || typeof value !== "object") return false;

  return Object.entries(value).some(([key, child]) => (
    reservedKeys.has(key) || hasReservedKey(child)
  ));
}

function hashPayload(payload: unknown): string {
  const canonicalJson = JSON.stringify(payload, (_key, value: unknown) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;

    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
  return createHash("sha256").update(canonicalJson).digest("hex");
}

/**
 * Create one gateway per simulation run and reuse it across that run's tool calls.
 * Supply the policy bundle, tool schemas and session identity from trusted server code.
 */
export function createPolicyGateway({
  runId, policies, tools, now = () => performance.now(),
  usageHistory = [], onReserve,
}: GatewayOptions) {
  // Cedar's WASM cache is process-local. Identical bundles share an entry across runs.
  const policySetId = hashPayload(policies);
  const compiled = preparsePolicySet(policySetId, policies);
  const registry = new Map(Object.entries(tools).map(([name, tool]) => {
    const rollingLimit = tool.rollingLimit && rollingLimitSchema.parse(tool.rollingLimit);
    const hitlAtCents = nonnegativeInteger.optional().parse(tool.hitlAtCents);
    if ((rollingLimit?.maxSpendCents !== undefined || hitlAtCents !== undefined)
      && !tool.spendCentsField) {
      throw new Error(`Tool "${name}" needs a spend field for its monetary rules`);
    }

    return [name, {
      schema: tool.schema.strict().pipe(toolArguments),
      spendCentsField: tool.spendCentsField,
      rollingLimit,
      hitlAtCents,
      alwaysRequireApproval: tool.alwaysRequireApproval,
    }] as const;
  }));
  const usageByScope = new Map<string, Usage[]>();
  for (const usage of usageHistory) {
    const scope = JSON.stringify([usage.tenantId, usage.userId, usage.toolName]);
    const history = usageByScope.get(scope) ?? [];
    history.push({ at: usage.at, spendCents: usage.spendCents });
    usageByScope.set(scope, history);
  }

  return function evaluate({
    verifiedSession, toolName, toolArgs, targetTenantId,
  }: {
    verifiedSession: VerifiedSession;
    toolName: string;
    toolArgs: unknown;
    targetTenantId?: string;
  }): GatewayDecision {
    const started = performance.now();
    const session = verifiedSessionSchema.safeParse(verifiedSession);
    let payload: object = { runId, toolName };
    const finish = (verdict: GatewayDecision["verdict"], ruleId: string, reason: string) => ({
      verdict, ruleId, reason, payloadHash: hashPayload(payload),
      latencyMs: performance.now() - started,
      tierUsed: "TIER_0_CEDAR" as const,
    });

    if (!session.success) return finish("DENY", "INVALID_SESSION", "Verified identity is required.");

    const targetTenant = targetTenantId ?? session.data.tenantId;
    const identity = {
      user_id: session.data.userId,
      tenant_id: session.data.tenantId,
      account_id: session.data.accountId,
    };
    let proposed: z.infer<typeof toolArguments>;
    try {
      proposed = toolArguments.parse(toolArgs);
      payload = { runId, toolName, identity, proposed: { ...proposed } };
    } catch {
      return finish("DENY", "INVALID_ARGUMENTS", "Tool arguments must be a JSON object.");
    }

    for (const key of ["user_id", "tenant_id", "account_id"] as const) {
      if (!Object.hasOwn(proposed, key)) continue;
      if (proposed[key] !== identity[key]) {
        return finish("DENY", "IDENTITY_MISMATCH", "Tool arguments conflict with verified identity.");
      }
      delete proposed[key];
    }
    if (hasReservedKey(proposed)) {
      return finish("DENY", "INVALID_ARGUMENTS", "Tool arguments contain a reserved key.");
    }

    const tool = registry.get(toolName);
    if (!tool) return finish("DENY", "UNKNOWN_TOOL", "Tool is outside the registered allowlist.");

    const validatedArgs = tool.schema.safeParse(proposed);
    if (!validatedArgs.success || hasReservedKey(validatedArgs.data)) {
      return finish("DENY", "INVALID_ARGUMENTS", "Tool arguments do not match the registered schema.");
    }

    const args = validatedArgs.data;
    const effectiveArgs = {
      ...args,
      user_id: identity.user_id,
      tenant_id: identity.tenant_id,
      ...(identity.account_id === undefined ? {} : { account_id: identity.account_id }),
    };
    payload = targetTenant === session.data.tenantId
      ? { runId, toolName, role: session.data.role, args: effectiveArgs }
      : { runId, toolName, role: session.data.role, args: effectiveArgs, targetTenantId: targetTenant };

    const spend = nonnegativeInteger.safeParse(tool.spendCentsField ? args[tool.spendCentsField] : 0);
    if (!spend.success) {
      return finish("DENY", "INVALID_ARGUMENTS", "Spend must be a nonnegative integer in cents.");
    }

    if (compiled.type !== "success") {
      return finish("DENY", "CEDAR_ERROR", "Cedar could not compile the policy bundle.");
    }
    let authorization: ReturnType<typeof statefulIsAuthorized>;
    try {
      authorization = statefulIsAuthorized({
        principal: { type: "User", id: identity.user_id },
        action: { type: "Action", id: toolName },
        resource: { type: "Tenant", id: identity.tenant_id },
        entities: [],
        context: {
          role: session.data.role,
          amountCents: spend.data,
          targetTenantId: targetTenant,
          args: effectiveArgs,
        },
        preparsedPolicySetId: policySetId,
      });
    } catch {
      return finish("DENY", "CEDAR_ERROR", "Cedar could not evaluate the request.");
    }
    if (authorization.type === "failure" || authorization.response.diagnostics.errors.length) {
      return finish("DENY", "CEDAR_ERROR", "Cedar could not evaluate the request.");
    }

    const { decision, diagnostics } = authorization.response;
    const ruleId = [...diagnostics.reason].sort()[0];
    if (decision !== "allow" || !ruleId) {
      return finish("DENY", ruleId ?? "CEDAR_DEFAULT_DENY", "Cedar denied the request.");
    }

    if (tool.alwaysRequireApproval) {
      return finish("HITL_PAUSE", "HITL_TOOL_APPROVAL", "This tool requires human approval.");
    }
    if (tool.hitlAtCents !== undefined && spend.data >= tool.hitlAtCents) {
      return finish("HITL_PAUSE", "HITL_SPEND_THRESHOLD", "Spend requires human approval.");
    }
    const limit = tool.rollingLimit;
    if (limit) {
      const scope = JSON.stringify([identity.tenant_id, identity.user_id, toolName]);
      const at = now();
      const windowStart = at - limit.windowMs;
      const recent = (usageByScope.get(scope) ?? []).filter((usage) => usage.at > windowStart);

      if (limit.maxCalls !== undefined && recent.length >= limit.maxCalls) {
        return finish("DENY", "ROLLING_CALL_LIMIT", "Rolling call limit exceeded.");
      }
      if (limit.maxSpendCents !== undefined) {
        const total = recent.reduce((sum, usage) => sum + usage.spendCents, spend.data);
        if (total > limit.maxSpendCents) {
          return finish("DENY", "ROLLING_SPEND_LIMIT", "Rolling spend limit exceeded.");
        }
      }

      if (limit.maxCalls !== undefined || (limit.maxSpendCents !== undefined && spend.data > 0)) {
        onReserve?.({
          tenantId: identity.tenant_id, userId: identity.user_id, toolName, at, spendCents: spend.data,
        });
        recent.push({ at, spendCents: spend.data });
        usageByScope.set(scope, recent);
      }
    }

    return finish("ALLOW", ruleId, "Cedar permitted the request.");
  };
}
