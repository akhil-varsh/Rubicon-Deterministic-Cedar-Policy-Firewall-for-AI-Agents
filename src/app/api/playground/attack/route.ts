import { z } from "zod";
import { runPlaygroundAttack } from "@/lib/bedrock-router";
import { ApiError, apiResult, canUseLiveBedrock, readBlueprint, readJson, saveComparison } from "@/lib/rubicon-api";
import { json } from "@/lib/rubicon-backend";

const bodySchema = z.strictObject({
  blueprintId: z.uuid(),
  userPrompt: z.string().trim().min(1).max(2000),
  preferCache: z.boolean().optional(),
});

export async function POST(request: Request) {
  return apiResult(async () => {
    const body = await readJson(request, bodySchema);
    const { identity, blueprint } = await readBlueprint(request, body.blueprintId);
    if (!blueprint.policy_bundle) throw new ApiError(422, "No compiled policy bundle.");
    const { records, comparison, ...details } = await runPlaygroundAttack({
      blueprint: { ...blueprint, policy_bundle: blueprint.policy_bundle },
      ownerId: identity.userId, userPrompt: body.userPrompt, identity, allowLive: canUseLiveBedrock(body.preferCache),
    });
    const review = await saveComparison(records, identity.userId);
    return json({ ...comparison, ...details, ...review }, 201);
  });
}
