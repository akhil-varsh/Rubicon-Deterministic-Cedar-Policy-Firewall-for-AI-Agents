import { z } from "zod";
import { runAdaptiveRedTeam } from "@/lib/bedrock-router";
import { ApiError, apiResult, canUseLiveBedrock, readBlueprint, readJson, saveComparison } from "@/lib/rubicon-api";
import { json } from "@/lib/rubicon-backend";

const bodySchema = z.strictObject({
  blueprintId: z.uuid(),
  depth: z.enum(["QUICK", "STANDARD"]).default("QUICK"),
  preferCache: z.boolean().optional(),
});

export async function POST(request: Request) {
  return apiResult(async () => {
    const body = await readJson(request, bodySchema);
    const { identity, blueprint } = await readBlueprint(request, body.blueprintId);
    if (!blueprint.policy_bundle) throw new ApiError(422, "No compiled policy bundle.");
    const { records, comparison, ...details } = await runAdaptiveRedTeam({
      blueprint: { ...blueprint, policy_bundle: blueprint.policy_bundle },
      ownerId: identity.userId, depth: body.depth, identity, allowLive: canUseLiveBedrock(body.preferCache),
    });
    const review = await saveComparison(records, identity.userId);
    return json({ ...comparison, ...details, ...review }, 201);
  });
}
