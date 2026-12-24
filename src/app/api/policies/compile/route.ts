import { z } from "zod";
import { compileCedarPolicyWithErgo } from "@/lib/bedrock-router";
import { ApiError, apiResult, canUseLiveBedrock, readBlueprint, readJson } from "@/lib/rubicon-api";
import { buildWriter, json } from "@/lib/rubicon-backend";

const bodySchema = z.strictObject({
  blueprintId: z.uuid(),
  invariantsText: z.string().trim().min(1).max(8000),
  preferCache: z.boolean().optional(),
});

export async function POST(request: Request) {
  return apiResult(async () => {
    const body = await readJson(request, bodySchema);
    const { identity, blueprint } = await readBlueprint(request, body.blueprintId);
    const result = await compileCedarPolicyWithErgo({
      blueprint, invariantsText: body.invariantsText, identity, allowLive: canUseLiveBedrock(body.preferCache),
    });
    if (!result.verification || !("cedarPolicy" in result)) return json(result, 422);

    let version: number | null = null;
    if (identity.userId === blueprint.owner_id && !blueprint.is_public_demo
      && result.source !== "CACHED_REPLAY" && result.compiledFromRequestedInvariants) {
      const saved = await buildWriter().rpc("save_verified_rubicon_policy", {
        p_blueprint_id: blueprint.id, p_owner_id: identity.userId,
        p_expected_version: blueprint.policy_bundle?.version ?? 0,
        p_cedar_policy: result.cedarPolicy, p_sql_invariants: result.sqlInvariants,
        p_hitl_thresholds: result.hitlThresholds,
      });
      if (saved.error) throw saved.error;
      if (typeof saved.data !== "number") throw new ApiError(409, "The current policy version changed. Compile against the latest version.");
      version = saved.data;
    }
    return json({ ...result, version }, version === null ? 200 : 201);
  });
}
