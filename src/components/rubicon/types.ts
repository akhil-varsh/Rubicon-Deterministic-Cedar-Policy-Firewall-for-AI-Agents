import type { Session } from "@aws-amplifygen3/auth-js";
import type { compileCedarPolicyWithErgo, runPlaygroundAttack } from "@/lib/bedrock-router";
import type { readBudgetSummary } from "@/lib/bedrock-store";
import type { ProbeTrace } from "@/lib/property-fuzzer";
import type { withLatestBundle } from "@/lib/rubicon-backend";
import type { runShadowComparison } from "@/lib/shadow-sandbox";

export type Blueprint = ReturnType<typeof withLatestBundle>;
export type Budget = Awaited<ReturnType<typeof readBudgetSummary>>;
export type Telemetry = Awaited<ReturnType<typeof runPlaygroundAttack>>["telemetry"];
export type Source = Awaited<ReturnType<typeof runPlaygroundAttack>>["source"];
export type Trace = ProbeTrace;
export type Comparison = ReturnType<typeof runShadowComparison>["comparison"] & {
  source?: Source;
  telemetry?: Telemetry;
  guestReviewToken?: string;
  attackCount?: number;
};
export type PlaygroundComparison = Comparison & Pick<Awaited<ReturnType<typeof runPlaygroundAttack>>, "intent" | "source" | "telemetry">;
export type Compilation = Awaited<ReturnType<typeof compileCedarPolicyWithErgo>> & { version?: number | null };
export type AuthSettings = { baseURL: string; publishableKey: string };
export type BrowserSession = Session | null;
export type Approval = {
  id: string; run_id: string; tool_name: string; proposed_payload: unknown; reason: string; created_at: string;
};
export type AuditEntry = {
  id: string; run_id: string; created_at: string; tool_name: string; verdict: string;
  rule_id: string; payload_hash: string; policy_version: number;
};
export type ReviewData = { approvals: Approval[]; audit: AuditEntry[]; auditRestricted: boolean };

export const integer = new Intl.NumberFormat("en-US");
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const usd = (value: number) => currency.format(value);
const exactCurrency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 12 });
export const exactUsd = (value: number) => exactCurrency.format(value);
export const latency = (value: number) =>
  value > 0 && value < 0.001 ? "<0.001 ms" : `${Number(value.toFixed(3))} ms`;
export const words = (value: string) =>
  value.toLowerCase().replaceAll("_", " ").replace(/^\w/, (first) => first.toUpperCase());

export function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

class RequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function requestJson<T>(url: string, options: {
  token?: string; body?: unknown; signal?: AbortSignal; reviewToken?: string; accept?: number;
} = {}): Promise<T> {
  const headers = new Headers({ accept: "application/json" });
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  if (options.reviewToken) headers.set("x-rubicon-review-token", options.reviewToken);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(url, {
    method: options.body === undefined ? "GET" : "POST",
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
    headers,
    signal: options.signal ?? AbortSignal.timeout(65_000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok && response.status !== options.accept) {
    throw new RequestError(typeof data?.error === "string" ? data.error : `Request failed (${response.status}).`, response.status);
  }
  if (data === null) throw new RequestError("The server returned an empty response.", response.status);
  return data as T;
}
