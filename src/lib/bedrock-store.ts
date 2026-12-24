import { z } from "zod";
import { buildWriter } from "./rubicon-backend";
import type { BedrockOperation, rateLimitScope } from "./rate-limit";

type Caps = { dailyCapUsd: number; monthlyCapUsd: number };
export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheWriteInputTokens: number;
};
const reservation = z.discriminatedUnion("allowed", [
  z.object({ allowed: z.literal(false) }),
  z.object({ allowed: z.literal(true), ledgerId: z.uuid() }),
]);

const summarySchema = z.object({
  dailyUsedUsd: z.number(),
  monthlyUsedUsd: z.number(),
  dailyBilledUsd: z.number(),
  monthlyBilledUsd: z.number(),
  dailyCapUsd: z.number(),
  monthlyCapUsd: z.number(),
  dailyCalls: z.number(),
  monthlyCalls: z.number(),
  totalCalls: z.number(),
  pendingReservations: z.number(),
  cache: z.object({ entries: z.number(), hits: z.number() }),
});

function cap(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())) return 0;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

export function budgetCaps(): Caps {
  return {
    dailyCapUsd: cap(process.env.RUBICON_DAILY_BUDGET_USD, 1),
    monthlyCapUsd: cap(process.env.RUBICON_MONTHLY_BUDGET_USD, 5),
  };
}

function capArgs(caps: Caps) {
  return { p_daily_cap_usd: caps.dailyCapUsd, p_monthly_cap_usd: caps.monthlyCapUsd };
}

export type BedrockStore = {
  readCache(key: string): Promise<unknown>;
  writeCache(key: string, operation: BedrockOperation, blueprintId: string, data: unknown): Promise<void>;
  consumeRateSlot(scope: ReturnType<typeof rateLimitScope>): Promise<boolean>;
  reserve(modelId: string, operation: BedrockOperation, estimate: number, caps: Caps): Promise<z.infer<typeof reservation>>;
  finalize(ledgerId: string, actual: number, usage: Usage): Promise<void>;
};

export function postgresBedrockStore(): BedrockStore {
  return {
    async readCache(key) {
      const { data, error } = await buildWriter().rpc("read_bedrock_cache", { p_cache_key: key });
      if (error) throw error;
      return data;
    },
    async writeCache(key, operation, blueprintId, data) {
      const result = await buildWriter().from("bedrock_response_cache").upsert({
        cache_key: key, operation, blueprint_id: blueprintId, response_json: data,
      }, { onConflict: "cache_key", ignoreDuplicates: true });
      if (result.error) throw result.error;
    },
    async consumeRateSlot(scope) {
      const { data, error } = await buildWriter().rpc("consume_bedrock_rate_slot", {
        p_scope_key: scope.key, p_limit: scope.limit, p_window_seconds: scope.windowSeconds,
      });
      if (error) throw error;
      return data === true;
    },
    async reserve(modelId, operation, estimate, caps) {
      const { data, error } = await buildWriter().rpc("reserve_bedrock_budget", {
        p_model_id: modelId, p_operation: operation, p_estimated_usd: estimate, ...capArgs(caps),
      });
      if (error) throw error;
      return reservation.parse(data);
    },
    async finalize(ledgerId, actual, usage) {
      const { error, data } = await buildWriter().rpc("finalize_bedrock_budget", {
        p_ledger_id: ledgerId, p_actual_usd: actual, p_input_tokens: usage.inputTokens,
        p_output_tokens: usage.outputTokens, p_cache_read_tokens: usage.cacheReadInputTokens,
      });
      if (error || data !== true) throw error ?? new Error("Budget reservation could not be finalized.");
    },
  };
}

export async function readBudgetSummary() {
  const { data, error } = await buildWriter().rpc("get_bedrock_budget_summary", capArgs(budgetCaps()));
  if (error) throw error;
  return summarySchema.parse(data);
}
