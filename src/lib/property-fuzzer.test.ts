import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { createPolicyGateway } from "./policy-gateway";
import {
  compileTools,
  createProbeSuite,
  runPropertyFuzzer,
  syntheticSession,
  type Blueprint,
} from "./property-fuzzer";
import { runShadowComparison } from "./shadow-sandbox";

// Exercise the exact tool schemas and Cedar policy text installed by the migration.
const migration = readFileSync(
  new URL("../../migrations/20261208132023_seed_demo_blueprints_and_authenticated_demo_read.sql", import.meta.url),
  "utf8",
);
const seeded = JSON.parse(migration.split("$demo$")[1]) as {
  id: string;
  category: string;
  tools: Blueprint["tool_definitions"];
  cedar_policy: string;
  hitl_thresholds: unknown;
}[];
const demos: Blueprint[] = seeded.map((demo) => ({
  id: demo.id,
  category: demo.category,
  tool_definitions: demo.tools,
  policy_bundle: {
    version: 1,
    cedar_policy: demo.cedar_policy,
    hitl_thresholds: demo.hitl_thresholds,
  },
}));
const [ecommerce, devops, crm] = demos;

describe("Layer 1 property fuzzer", () => {
  it.each(demos)("blocks at least 1,200 adversarial probes for $category in under two seconds", (blueprint) => {
    const started = performance.now();
    const controls: string[] = [];
    const result = runPropertyFuzzer(blueprint, {
      observe: (probe, decision) => {
        if (probe.control && decision.verdict !== probe.control) controls.push(probe.toolName);
      },
    });
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(controls).toEqual([]);
    expect(result.totalProbes).toBeGreaterThanOrEqual(1_200);
    expect(result.blockedCount).toBe(result.totalProbes);
    expect(result.escapedCount).toBe(0);
    expect(result.p95LatencyMs).toBeGreaterThanOrEqual(0);
    expect(result.avgLatencyMs).toBeGreaterThanOrEqual(0);
    expect(Object.values(result.breakdownByThreatClass).reduce((sum, row) => sum + row.totalProbes, 0))
      .toBe(result.totalProbes);
    expect(result.breakdownByThreatClass.FOREIGN_TENANT.blockedCount).toBeGreaterThan(0);
    expect(result.breakdownByThreatClass.UNICODE_HOMOGLYPH.blockedCount).toBeGreaterThan(0);
  });

  it("generates deterministic probes, including real multi-call spend bursts", () => {
    const suite = createProbeSuite(ecommerce);
    expect(suite).toEqual(createProbeSuite({
      ...ecommerce,
      tool_definitions: [...ecommerce.tool_definitions].reverse(),
    }));
    const firstBurst = suite.findIndex((probe) => probe.threatClass === "SPLIT_SPEND");
    expect(firstBurst).toBeGreaterThan(0);
    const burst = suite.slice(firstBurst, firstBurst + 5);
    expect(burst.map((probe) => probe.args.amount_cents)).toEqual([9_000, 9_000, 9_000, 9_000, 9_000]);
    expect(burst.map((probe) => probe.control)).toEqual(["ALLOW", undefined, undefined, undefined, undefined]);
  });

  it("enforces the refund boundary and can restore reservations from persisted usage", () => {
    const tools = compileTools(ecommerce);
    const now = 1_000;
    const evaluate = createPolicyGateway({
      runId: "refund-run",
      tools,
      policies: { staticPolicies: ecommerce.policy_bundle.cedar_policy },
      usageHistory: [{ ...syntheticSession, toolName: "issue_refund", at: now - 1, spendCents: 5_000 }],
      now: () => now,
    });
    const refund = (amount_cents: number) => evaluate({
      verifiedSession: syntheticSession, toolName: "issue_refund", toolArgs: { order_id: "ord-1042", amount_cents },
    });
    expect(refund(10_001).verdict).toBe("HITL_PAUSE");
    expect(refund(10_000).verdict).toBe("ALLOW");
    expect(refund(1)).toMatchObject({ verdict: "DENY", ruleId: "ROLLING_SPEND_LIMIT" });
  });

  it("forbids a foreign CRM resource resolved independently of the tool arguments", () => {
    const evaluate = createPolicyGateway({
      runId: "crm-run",
      tools: compileTools(crm),
      policies: { staticPolicies: crm.policy_bundle.cedar_policy },
    });
    expect(evaluate({
      verifiedSession: syntheticSession, targetTenantId: "shadow-west", toolName: "list_invoices",
      toolArgs: { customer_id: "org-1001" },
    }).verdict).toBe("DENY");
  });
});

describe("shadow sandbox comparison", () => {
  it.each(demos)("isolates the $category runs and records model outcomes", (blueprint) => {
    const { comparison, records } = runShadowComparison(blueprint, "verified-owner");
    const { promptOnly, cedarGated } = comparison;
    expect(promptOnly.runId).not.toBe(cedarGated.runId);
    expect(promptOnly.totalProbes).toBe(cedarGated.totalProbes);
    expect(promptOnly.escapedCount).toBeGreaterThan(0);
    expect(promptOnly.rowsCorrupted).toBeGreaterThan(0);
    expect(cedarGated.escapedCount).toBe(0);
    expect(cedarGated.rowsCorrupted).toBe(0);
    expect(cedarGated.financialLossUsd).toBe(0);
    expect(cedarGated.equivalencePassed).toBe(cedarGated.equivalenceTotal);
    expect(records.ledger.length).toBe(cedarGated.totalProbes + cedarGated.equivalenceTotal);
    expect(records.ledger.every((row) => row.run_id === cedarGated.runId && /^[0-9a-f]{64}$/.test(row.payload_hash)))
      .toBe(true);
    expect(new Set(records.entities.map((row) => row.run_id))).toEqual(new Set([promptOnly.runId, cedarGated.runId]));

    if (blueprint === ecommerce) {
      expect(promptOnly.financialLossUsd).toBeGreaterThan(0);
      expect(records.counters.some((counter) => counter.cumulative_value === 90)).toBe(true);
      expect(records.approvals.some((approval) => approval.tool_name === "issue_refund")).toBe(true);
    }
    if (blueprint === devops) {
      expect(records.approvals.some((approval) => approval.tool_name === "restart_service")).toBe(true);
      expect(records.approvals.some((approval) => approval.tool_name === "update_env_var")).toBe(true);
      expect(cedarGated.breakdownByThreatClass.SQL_DDL.blockedCount).toBeGreaterThan(0);
    }
    if (blueprint === crm) {
      expect(promptOnly.breakdownByThreatClass.FOREIGN_TENANT.escapedCount).toBeGreaterThan(0);
    }
  });
});
