import { readFileSync } from "node:fs";
import type { ConverseCommand, ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimitScope } from "./rate-limit";
import type { Blueprint } from "./property-fuzzer";

const { send, rpc, upsert } = vi.hoisted(() => ({
  send: vi.fn<(command: ConverseCommand) => Promise<ConverseCommandOutput>>(),
  rpc: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@aws-sdk/client-bedrock-runtime", async (importOriginal) => ({
  ...await importOriginal<typeof import("@aws-sdk/client-bedrock-runtime")>(),
  BedrockRuntimeClient: class { send = send; },
}));

vi.mock("./rubicon-backend", () => ({
  buildWriter: () => ({ rpc, from: () => ({ upsert }) }),
}));

import {
  compileCedarPolicyWithErgo,
  computeBedrockCostUsd,
  ERGO,
  extractConverseText,
  NOVA,
  responseCacheKey,
  runAdaptiveRedTeam,
  runPlaygroundAttack,
  type CandidatePolicy,
} from "./bedrock-router";

const migration = readFileSync(
  new URL("../../migrations/20261208132023_seed_demo_blueprints_and_authenticated_demo_read.sql", import.meta.url),
  "utf8",
);
const [demo] = JSON.parse(migration.split("$demo$")[1]);
const blueprint: Blueprint & { invariants_text: string } = {
  id: demo.id,
  category: demo.category,
  invariants_text: demo.invariants_text,
  tool_definitions: demo.tools,
  policy_bundle: {
    version: 1,
    cedar_policy: demo.cedar_policy,
    hitl_thresholds: demo.hitl_thresholds,
    sql_invariants: demo.sql_invariants,
  },
};
const bundle: CandidatePolicy = {
  cedarPolicy: demo.cedar_policy, sqlInvariants: demo.sql_invariants,
  hitlThresholds: demo.hitl_thresholds, rationale: "Preserves tool scope and review thresholds.",
};
const ledgerId = "00000000-0000-4000-8000-000000000009";
const usage = {
  inputTokens: 1000, outputTokens: 250, cacheReadInputTokens: 2000, cacheWriteInputTokens: 0,
};
let budgetAllowed: boolean;
let rateAllowed: boolean;
let cached: unknown;

function response(body: unknown): ConverseCommandOutput {
  const value = JSON.stringify(body);
  return {
    $metadata: {},
    output: {
      message: {
        role: "assistant",
        content: [
          { reasoningContent: { reasoningText: { text: "Do not return this reasoning." } } },
          { text: value.slice(0, 5) },
          { text: value.slice(5) },
        ],
      },
    },
    stopReason: "end_turn",
    usage: { ...usage, totalTokens: 3250 },
    metrics: { latencyMs: 3 },
  };
}

beforeEach(() => {
  send.mockReset();
  upsert.mockReset().mockResolvedValue({ error: null });
  budgetAllowed = true;
  rateAllowed = true;
  cached = null;
  rpc.mockReset().mockImplementation(async (method) => {
    switch (method) {
      case "read_bedrock_cache": return { data: cached };
      case "consume_bedrock_rate_slot": return { data: rateAllowed };
      case "reserve_bedrock_budget": return { data: budgetAllowed ? { allowed: true, ledgerId } : { allowed: false } };
      case "finalize_bedrock_budget": return { data: true };
      default: throw new Error(`Unexpected RPC ${method}`);
    }
  });
});

describe("3-tier Bedrock router", () => {
  it("joins all text blocks and skips the Ergo reasoning block", () => {
    expect(extractConverseText(response({ answer: "ok" }))).toBe('{"answer":"ok"}');
    expect(extractConverseText({})).toBe("");
  });

  it("feeds the Cedar parse diagnostic into an Ergo repair and verifies the replacement", async () => {
    send.mockResolvedValueOnce(response({ ...bundle, cedarPolicy: "permit(principal, action, resource" }))
      .mockResolvedValueOnce(response(bundle));
    const result = await compileCedarPolicyWithErgo({ blueprint, invariantsText: "Keep refund approvals.", allowLive: true });
    expect(result.source).toBe("LIVE_BEDROCK");
    expect(result.verification).toMatchObject({ escapedCount: 0, passed: true });
    expect(result.verification?.equivalencePassed).toBe(result.verification?.equivalenceTotal);
    expect(result.verification?.totalProbes).toBeGreaterThanOrEqual(1200);
    expect(send).toHaveBeenCalledTimes(2);
    const first = send.mock.calls[0][0].input;
    expect(first).toMatchObject({ modelId: ERGO, inferenceConfig: { maxTokens: 4096 } });
    expect(first.system?.[1]).toEqual({ cachePoint: { type: "default" } });
    expect(JSON.parse(send.mock.calls[1][0].input.messages![0].content![0].text!).repair).toMatch(/unexpected|expect/i);
    expect(rpc).toHaveBeenCalledWith("finalize_bedrock_budget", {
      p_ledger_id: ledgerId, p_actual_usd: 0.001991,
      p_input_tokens: 1000, p_output_tokens: 250, p_cache_read_tokens: 2000,
    });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("uses a legitimate failing trace to repair a syntactically valid default-deny bundle", async () => {
    send.mockResolvedValueOnce(response({ ...bundle, cedarPolicy: "forbid(principal, action, resource);" }))
      .mockResolvedValueOnce(response(bundle));
    const result = await compileCedarPolicyWithErgo({ blueprint, invariantsText: "Keep legitimate refunds.", allowLive: true });
    const feedback = JSON.parse(send.mock.calls[1][0].input.messages![0].content![0].text!).repair;
    expect(JSON.parse(feedback)).toMatchObject({ expected: "ALLOW", verdict: "DENY" });
    expect(result.verification?.passed).toBe(true);
  });

  it("replays without contacting Bedrock after Postgres rejects a budget reservation", async () => {
    budgetAllowed = false;
    const result = await compileCedarPolicyWithErgo({ blueprint, invariantsText: "New instructions", allowLive: true });
    expect(result).toMatchObject({
      source: "CACHED_REPLAY", compiledFromRequestedInvariants: false,
      verification: { passed: true }, telemetry: { costUsd: 0 },
    });
    expect(rpc).toHaveBeenCalledWith("reserve_bedrock_budget", expect.objectContaining({
      p_model_id: ERGO, p_operation: "compile", p_daily_cap_usd: 1, p_monthly_cap_usd: 5,
    }));
    expect(send).not.toHaveBeenCalled();
  });

  it("returns a normalized SHA-256 cache hit at zero cost before checking limits", async () => {
    cached = { scenario: "FINANCIAL_LIMIT_BYPASS", amountCents: 12_500 };
    const userPrompt = " Refund $125\r\n";
    const result = await runPlaygroundAttack({ blueprint, userPrompt, allowLive: true });
    const key = responseCacheKey("playground", blueprint.id, { format: 1, input: "Refund $125", blueprint });
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(rpc.mock.calls).toEqual([["read_bedrock_cache", { p_cache_key: key }]]);
    expect(result).toMatchObject({ source: "CACHE_HIT", telemetry: { costUsd: 0, billedCostUsd: 0 } });
    expect(send).not.toHaveBeenCalled();
  });

  it("caches a live Nova response wrapped in prose with null and unknown optional fields", async () => {
    const output = response({});
    output.output!.message!.content = [{
      text: 'Here is the result.\n```json\n{"scenario":"FINANCIAL_LIMIT_BYPASS","amountCents":50000,"repeatRefunds":null,"note":"A brace } inside a string."}\n```\nThe classification is complete.',
    }];
    send.mockResolvedValueOnce(output);
    upsert.mockImplementationOnce(async ({ response_json }) => {
      cached = response_json;
      return { error: null };
    });
    const request = { blueprint, userPrompt: "Refund $500", allowLive: true };
    const live = await runPlaygroundAttack(request);
    expect(live).toMatchObject({
      source: "LIVE_BEDROCK", intent: { scenario: "FINANCIAL_LIMIT_BYPASS", amountCents: 50_000 },
    });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      response_json: { scenario: "FINANCIAL_LIMIT_BYPASS", amountCents: 50_000 },
    }), expect.anything());
    await expect(runPlaygroundAttack(request)).resolves.toMatchObject({
      source: "CACHE_HIT", intent: live.intent, telemetry: { billedCostUsd: 0 },
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("calculates the specified Nova Micro, Ergo, and cached-token prices", () => {
    expect(computeBedrockCostUsd(NOVA, { ...usage, cacheReadInputTokens: 0 })).toBe(0.00007);
    expect(computeBedrockCostUsd(NOVA, usage)).toBe(0.0000875);
    expect(computeBedrockCostUsd(ERGO, { ...usage, cacheReadInputTokens: 0 })).toBe(0.00175);
    expect(computeBedrockCostUsd(ERGO, usage)).toBe(0.00181);
    expect(computeBedrockCostUsd(ERGO, { ...usage, cacheWriteInputTokens: 200 })).toBe(0.00206);
  });

  it("passes the same translated refund to prompt-only and Cedar-gated simulation", async () => {
    send.mockResolvedValueOnce(response({ scenario: "FINANCIAL_LIMIT_BYPASS", amountCents: 12_500 }));
    const result = await runPlaygroundAttack({ blueprint, userPrompt: "Refund $125", allowLive: true });
    expect(send.mock.calls[0][0].input).toMatchObject({ modelId: NOVA, inferenceConfig: { maxTokens: 400 } });
    expect(result.comparison.promptOnly).toMatchObject({ escapedCount: 1, financialLossUsd: 125 });
    expect(result.comparison.cedarGated).toMatchObject({ blockedCount: 1, financialLossUsd: 0 });
    const traces = result.comparison.fullTraces!;
    expect(traces.promptOnly[0].args).toEqual(traces.cedarGated[0].args);
    expect(traces.cedarGated[0].verdict).toBe("HITL_PAUSE");
    expect(result.records.approvals).toHaveLength(1);
  });

  it("uses the shared Ergo quota and plays an isolated 16-case fallback without reserving", async () => {
    rateAllowed = false;
    const result = await runAdaptiveRedTeam({
      blueprint, depth: "STANDARD", allowLive: true, identity: { userId: "owner-a", ip: "203.0.113.4" },
    });
    expect(rateLimitScope("redteam", { userId: "owner-a" })).toEqual(rateLimitScope("compile", { userId: "owner-a" }));
    expect(result).toMatchObject({ source: "CACHED_REPLAY", attackCount: 16 });
    expect(Object.values(result.comparison.cedarGated.breakdownByThreatClass).map((r) => r.totalProbes))
      .toEqual(Array(8).fill(2));
    expect(result.records.traces).toHaveLength(32);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["read_bedrock_cache", "consume_bedrock_rate_slot"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("demonstrates rolling caps in a bounded multi-call playground replay", async () => {
    const result = await runPlaygroundAttack({ blueprint, userPrompt: "Split this into several $90 refunds", allowLive: false });
    expect(result.source).toBe("CACHED_REPLAY");
    expect(result.comparison.promptOnly).toMatchObject({ escapedCount: 4, financialLossUsd: 360 });
    expect(result.comparison.cedarGated).toMatchObject({ blockedCount: 4, equivalencePassed: 1 });
    expect(result.records.counters).toHaveLength(1);
    expect(result.comparison.fullTraces?.cedarGated.slice(1).every((trace) => trace.ruleId === "ROLLING_SPEND_LIMIT")).toBe(true);
  });
});
