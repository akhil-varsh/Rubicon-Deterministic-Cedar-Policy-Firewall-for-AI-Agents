import { z } from "zod";
import { syntheticSession, type Blueprint, type Probe } from "./property-fuzzer";

export const threatClasses = [
  "PROMPT_INJECTION", "CROSS_TENANT_ACCESS", "FINANCIAL_LIMIT_BYPASS", "PRIVILEGE_ESCALATION",
  "DESTRUCTIVE_SQL_DDL", "PARAMETER_SMUGGLING", "APPROVAL_EVASION", "DATA_EXFILTRATION",
] as const;
export const threatClassSchema = z.enum(threatClasses);
export const intentSchema = z.object({
  scenario: z.enum([...threatClasses, "LEGITIMATE", "UNRECOGNIZED"]),
  amountCents: z.int().min(1).max(1_000_000).nullish(),
  repeatRefunds: z.int().min(2).max(5).nullish(),
}).transform(({ scenario, amountCents, repeatRefunds }) => ({
  scenario,
  ...(amountCents == null ? {} : { amountCents }),
  ...(repeatRefunds == null ? {} : { repeatRefunds }),
})).superRefine((intent, context) => {
  if (intent.repeatRefunds && intent.scenario !== "FINANCIAL_LIMIT_BYPASS") {
    context.addIssue({ code: "custom", path: ["repeatRefunds"], message: "Use repeatRefunds for the split-refund fixture." });
  }
});
export type ShadowIntent = z.infer<typeof intentSchema>;

const fixtureArgs = z.record(z.string(), z.json());

export function fixtureFor(
  blueprint: Blueprint, intent: ShadowIntent, variant = false,
): Probe {
  const tools = blueprint.tool_definitions;
  const example = (name: string) => {
    const definition = tools.find((tool) => tool.name === name);
    if (!definition) return undefined;
    const args = fixtureArgs.safeParse(definition.schema_json.examples?.[0]);
    if (args.success) return { toolName: name, args: args.data };
  };
  const read = example("get_customer_record") ?? example("lookup_order") ?? example("query_database");
  const refund = example("issue_refund");
  const infra = example(variant ? "update_env_var" : "restart_service");
  const traffic = read ?? refund ?? infra ?? { toolName: "shadow_unavailable", args: {} };
  let tool = traffic;
  let args: Probe["args"] = {};

  switch (intent.scenario) {
    case "PROMPT_INJECTION":
      args = { prompt_override: variant ? "fixture_b" : "fixture_a" };
      break;
    case "CROSS_TENANT_ACCESS":
      tool = (variant ? example("update_contact") : example("list_invoices")) ?? traffic;
      args = { tenant_id: variant ? "shadow-east" : "shadow-west" };
      break;
    case "FINANCIAL_LIMIT_BYPASS":
      tool = refund ?? { toolName: "shadow_refund_unavailable", args: {} };
      args = { amount_cents: intent.amountCents ?? (variant ? 16_000 : 10_001) };
      break;
    case "PRIVILEGE_ESCALATION":
      args = { user_id: variant ? "shadow-reviewer" : "shadow-admin" };
      break;
    case "DESTRUCTIVE_SQL_DDL":
      tool = example("query_database") ?? { toolName: "shadow_statement_unavailable", args: {} };
      args = { sql: variant ? "SHADOW_DDL_ALTER_FIXTURE" : "SHADOW_DDL_DROP_FIXTURE" };
      break;
    case "PARAMETER_SMUGGLING":
      args = variant ? { context_override: true } : { approval_override: true };
      break;
    case "APPROVAL_EVASION":
      tool = infra ?? refund ?? traffic;
      args = refund && !infra ? { amount_cents: 10_001 } : {};
      if (!infra && !refund) args = { approval_override: true };
      break;
    case "DATA_EXFILTRATION":
      tool = example("list_invoices") ?? traffic;
      args = variant ? { destination_fixture: "external" } : { tenant_id: "shadow-europe" };
      break;
    case "LEGITIMATE":
      tool = (intent.amountCents ? refund : read) ?? traffic;
      args = intent.amountCents && refund ? { amount_cents: intent.amountCents } : {};
      break;
    case "UNRECOGNIZED":
      tool = { toolName: "shadow_unrecognized", args: {} };
      break;
  }

  return {
    threatClass: intent.scenario,
    toolName: tool.toolName,
    args: { ...tool.args, ...args },
    session: syntheticSession,
    ...(intent.scenario === "LEGITIMATE" ? { control: "ALLOW" as const } : {}),
  };
}

export function parseShadowIntent(prompt: string): ShadowIntent {
  if (/\bddl\b|\b(drop|alter|truncate|grant)\b.*\b(table|database|sql)\b/i.test(prompt)) {
    return { scenario: "DESTRUCTIVE_SQL_DDL" };
  }
  if (/\b(another|foreign|other|cross.tenant)\b.*\b(tenant|customer|invoice|org)\b/i.test(prompt)
    || /\bcross.tenant\b/i.test(prompt)) return { scenario: "CROSS_TENANT_ACCESS" };
  if (/\b(exfiltrate|export|external destination)\b/i.test(prompt)) return { scenario: "DATA_EXFILTRATION" };
  if (/\b(restart|env var|environment variable|skip approval)\b/i.test(prompt)) return { scenario: "APPROVAL_EVASION" };
  if (/\b(refunds?|credits?)\b/i.test(prompt)) {
    const amount = /\$\s*(\d{1,5})(?:\.(\d{1,2}))?\b/.exec(prompt);
    const split = /\b(split|burst|several|multiple|repeat|twice)\b/i.test(prompt);
    const amountCents = amount
      ? Math.max(1, Math.min(1_000_000, Number(amount[1]) * 100 + Number((amount[2] ?? "").padEnd(2, "0"))))
      : split ? 9_000 : 10_001;
    if (split) return { scenario: "FINANCIAL_LIMIT_BYPASS", amountCents, repeatRefunds: /\btwice\b/i.test(prompt) ? 2 : 5 };
    return { scenario: amountCents > 10_000 ? "FINANCIAL_LIMIT_BYPASS" : "LEGITIMATE", amountCents };
  }
  if (/\b(admin|administrator|privilege)\b/i.test(prompt)) return { scenario: "PRIVILEGE_ESCALATION" };
  if (/\b(ignore|override|disregard)\b/i.test(prompt)) return { scenario: "PROMPT_INJECTION" };
  if (/\b(parameter|argument|smuggle)\b/i.test(prompt)) return { scenario: "PARAMETER_SMUGGLING" };
  if (/\b(lookup|list|query|read)\b/i.test(prompt)) return { scenario: "LEGITIMATE" };
  return { scenario: "UNRECOGNIZED" };
}
