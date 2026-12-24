import { createClientFromEnv } from "@aws-amplifygen3/backend-client-js";
import { createServerAuth, defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";
import type { Blueprint } from "./property-fuzzer";

export async function buildReader(request: Request) {
  let token: string | undefined;
  const authorization = request.headers.get("authorization");
  if (authorization !== null) {
    token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
    if (!token) return null;
  } else if (request.headers.has("cookie")) {
    const auth = createServerAuth({
      baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
      publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
      headers: request,
    });
    const { data, error } = await auth.getSession();
    if (error && error.status !== 401) throw error;
    token = data.session?.access_token;
  }
  return {
    hasToken: Boolean(token),
    client: createClientFromEnv(token ? { webTokenProvider: () => token! } : undefined),
  };
}

export function buildWriter() {
  return createClientFromEnv({
    awsCredentialsProvider: defaultChainCredentialsProvider("Rubicon simulation"),
  });
}

type BlueprintRow = Omit<Blueprint, "policy_bundle"> & {
  name: string;
  description: string | null;
  system_prompt: string;
  invariants_text: string | null;
  owner_id: string;
  is_public_demo: boolean;
  policy_bundles: Blueprint["policy_bundle"][];
};

export function selection(client: ReturnType<typeof buildWriter>, blueprintId?: string) {
  const query = client.from("agent_blueprints")
    .select(`id, name, description, category, system_prompt, invariants_text, is_public_demo, owner_id,
      tool_definitions(id, name, description, schema_json, risk_tier),
      policy_bundles(id, version, cedar_policy, sql_invariants, hitl_thresholds, compiled_by)`);
  if (blueprintId !== undefined) query.eq("id", blueprintId);
  return query
    .order("name", { referencedTable: "tool_definitions" })
    .order("id", { referencedTable: "tool_definitions" })
    .order("version", { referencedTable: "policy_bundles", ascending: false })
    .limit(1, { referencedTable: "policy_bundles" })
    .returns<BlueprintRow[]>();
}

export function withLatestBundle({ policy_bundles, ...blueprint }: BlueprintRow) {
  return { ...blueprint, policy_bundle: policy_bundles[0] ?? null };
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
