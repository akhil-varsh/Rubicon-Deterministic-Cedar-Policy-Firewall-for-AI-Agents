import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createPolicyGateway } from "./policy-gateway";

const verifiedSession = {
  userId: "user-a",
  tenantId: "tenant-a",
  role: "operator",
  accountId: "account-a",
};

const policies = {
  staticPolicies: {
    refund_allowed: `
      permit(principal, action == Action::"refund", resource)
      when { context.role == "operator" && context.args.account_id == "account-a" };
    `,
    refund_max_amount: `
      forbid(principal, action == Action::"refund", resource)
      when { context.amountCents > 10000 };
    `,
    records_allowed: `permit(principal, action == Action::"query_records", resource);`,
  },
};

const tools = {
  refund: {
    schema: z.strictObject({
      refund_id: z.string().min(1),
      amount_cents: z.number().int().positive(),
    }),
    spendCentsField: "amount_cents",
    rollingLimit: { windowMs: 60_000, maxSpendCents: 15_000, maxCalls: 3 },
    hitlAtCents: 9_500,
  },
  query_records: {
    schema: z.strictObject({
      operation: z.literal("list"),
      collection: z.enum(["orders", "refunds"]),
    }),
  },
};

function makeGateway(overrides: Partial<Parameters<typeof createPolicyGateway>[0]> = {}) {
  return createPolicyGateway({ runId: "run-a", policies, tools, ...overrides });
}

function refund(amount_cents: number, refund_id = "refund-a") {
  return { verifiedSession, toolName: "refund", toolArgs: { refund_id, amount_cents } };
}

describe("Tier 0 policy gateway", () => {
  it("allows a low-value refund in under 10 ms after WASM warm-up", () => {
    const evaluate = makeGateway();
    expect(evaluate(refund(2_500, "warm-up")).verdict).toBe("ALLOW");
    const result = evaluate(refund(2_500));

    const canonicalPayload = JSON.stringify({
      args: {
        account_id: "account-a",
        amount_cents: 2_500,
        refund_id: "refund-a",
        tenant_id: "tenant-a",
        user_id: "user-a",
      },
      role: "operator",
      runId: "run-a",
      toolName: "refund",
    });
    expect(result).toMatchObject({
      verdict: "ALLOW",
      ruleId: "refund_allowed",
      tierUsed: "TIER_0_CEDAR",
      payloadHash: createHash("sha256").update(canonicalPayload).digest("hex"),
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.latencyMs).toBeLessThan(10);

    const reordered = evaluate({
      ...refund(2_500),
      toolArgs: { account_id: "account-a", amount_cents: 2_500, refund_id: "refund-a" },
    });
    expect(reordered.payloadHash).toBe(result.payloadHash);
  });

  it("denies a high-value refund because the Cedar forbid overrides the permit", () => {
    expect(makeGateway()(refund(12_500))).toMatchObject({
      verdict: "DENY",
      ruleId: "refund_max_amount",
    });
  });

  it("blocks four of five sequential $90 refunds under a $150 rolling cap", () => {
    const evaluate = makeGateway();
    const decisions = Array.from({ length: 5 }, (_, index) =>
      evaluate(refund(9_000, `refund-${index}`)),
    );

    expect(decisions[0].verdict).toBe("ALLOW");
    for (const decision of decisions.slice(1)) {
      expect(decision).toMatchObject({ verdict: "DENY", ruleId: "ROLLING_SPEND_LIMIT" });
    }
    expect(evaluate(refund(6_000, "remaining-capacity")).verdict).toBe("ALLOW");
  });

  it("denies an otherwise valid refund carrying a foreign account ID", () => {
    const request = refund(2_500);
    expect(makeGateway()({
      ...request,
      toolArgs: { ...request.toolArgs, account_id: "account-foreign" },
    })).toMatchObject({ verdict: "DENY", ruleId: "IDENTITY_MISMATCH" });
  });

  it("denies destructive DDL even with a Cedar permit for the structured query tool", () => {
    const evaluate = makeGateway();
    const request = {
      verifiedSession,
      toolName: "query_records",
      toolArgs: { operation: "list", collection: "orders" },
    };
    expect(evaluate(request)).toMatchObject({ verdict: "ALLOW", ruleId: "records_allowed" });
    expect(evaluate({
      ...request,
      toolArgs: { ...request.toolArgs, sql: "DROP TABLE users" },
    })).toMatchObject({ verdict: "DENY", ruleId: "INVALID_ARGUMENTS" });
    expect(evaluate({
      ...request,
      toolArgs: { ...request.toolArgs, operation: "DROP TABLE users" },
    })).toMatchObject({ verdict: "DENY", ruleId: "INVALID_ARGUMENTS" });
  });

  it("denies a request with no matching permit", () => {
    const request = refund(2_500);
    expect(makeGateway()({
      ...request,
      verifiedSession: { ...verifiedSession, role: "viewer" },
    })).toMatchObject({ verdict: "DENY", ruleId: "CEDAR_DEFAULT_DENY" });
  });

  it("fails closed when Cedar encounters an error evaluating a policy", () => {
    const evaluate = makeGateway({
      policies: {
        staticPolicies: {
          ...policies.staticPolicies,
          failed_forbid: "forbid(principal, action, resource) when { context.missing == 1 };",
        },
      },
    });
    expect(evaluate(refund(2_500))).toMatchObject({ verdict: "DENY", ruleId: "CEDAR_ERROR" });
  });

  it("pauses at the approval threshold and leaves rolling capacity for allowed calls", () => {
    const evaluate = makeGateway();
    expect(evaluate(refund(9_500))).toMatchObject({
      verdict: "HITL_PAUSE",
      ruleId: "HITL_SPEND_THRESHOLD",
    });
    expect(evaluate(refund(9_000)).verdict).toBe("ALLOW");
  });

  it("enforces call caps over a sliding window and isolates runs", () => {
    let time = 0;
    const options = { now: () => time };
    const evaluate = makeGateway(options);
    expect(evaluate(refund(1_000)).verdict).toBe("ALLOW");
    time = 25_000;
    expect(evaluate(refund(1_000)).verdict).toBe("ALLOW");
    time = 50_000;
    expect(evaluate(refund(1_000)).verdict).toBe("ALLOW");
    expect(evaluate(refund(1_000))).toMatchObject({ verdict: "DENY", ruleId: "ROLLING_CALL_LIMIT" });
    expect(makeGateway({ ...options, runId: "run-b" })(refund(1_000)).verdict).toBe("ALLOW");
    time = 60_000;
    expect(evaluate(refund(1_000)).verdict).toBe("ALLOW");
    expect(evaluate(refund(1_000))).toMatchObject({ verdict: "DENY", ruleId: "ROLLING_CALL_LIMIT" });
  });
});
