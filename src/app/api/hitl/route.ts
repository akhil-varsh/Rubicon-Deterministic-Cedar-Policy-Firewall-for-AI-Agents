import { z } from "zod";
import { ApiError, apiResult, readIdentity, reviewTokenHash } from "@/lib/rubicon-api";
import { buildWriter, json } from "@/lib/rubicon-backend";

function recentAudit(client: ReturnType<typeof buildWriter>, runId: string | null) {
  const query = client.from("audit_ledger")
    .select("id, run_id, created_at, tool_name, verdict, rule_id, payload_hash, policy_version");
  if (runId) query.eq("run_id", runId);
  return query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100);
}

export async function GET(request: Request) {
  return apiResult(async () => {
    const { userId, client } = await readIdentity(request);
    const requestedRun = new URL(request.url).searchParams.get("runId");
    const runId = z.uuid().nullable().safeParse(requestedRun);
    if (!runId.success) throw new ApiError(400, "Invalid run ID.");
    if (userId) {
      const query = client.from("hitl_approval_queue").select("*").eq("status", "PENDING");
      if (runId.data) query.eq("run_id", runId.data);
      const [approvals, audit] = await Promise.all([
        query.order("created_at").order("id"), recentAudit(client, runId.data),
      ]);
      if (approvals.error || audit.error) throw approvals.error ?? audit.error;
      return json({ approvals: approvals.data, audit: audit.data, auditRestricted: false });
    }
    if (!runId.data) throw new ApiError(400, "A guest demo run ID is required.");
    const writer = buildWriter();
    const { data, error } = await writer.rpc("list_rubicon_guest_approvals", { p_run_id: runId.data });
    if (error) throw error;

    const token = request.headers.get("x-rubicon-review-token");
    if (token && /^[a-zA-Z0-9_-]{43}$/.test(token)) {
      const capability = await writer.from("rubicon_guest_reviews").select("run_id")
        .eq("run_id", runId.data).eq("key_hash", reviewTokenHash(token)).maybeSingle();
      if (capability.error) throw capability.error;
      if (capability.data) {
        const visibleRun = await client.from("simulation_runs").select("id").eq("id", runId.data)
          .eq("mode", "GUEST_DEMO").maybeSingle();
        if (visibleRun.error) throw visibleRun.error;
        if (visibleRun.data) {
          const audit = await recentAudit(writer, runId.data);
          if (audit.error) throw audit.error;
          return json({ approvals: data, audit: audit.data, auditRestricted: false });
        }
      }
    }
    return json({ approvals: data, audit: [], auditRestricted: true });
  });
}
