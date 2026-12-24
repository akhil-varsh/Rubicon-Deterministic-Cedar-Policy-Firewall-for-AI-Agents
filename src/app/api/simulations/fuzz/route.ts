import { z } from "zod";
import { ApiError, apiResult, readBlueprint, readJson, saveComparison } from "@/lib/rubicon-api";
import { json } from "@/lib/rubicon-backend";
import { runShadowComparison } from "@/lib/shadow-sandbox";

const bodySchema = z.strictObject({ blueprintId: z.uuid() });

export async function POST(request: Request) {
  return apiResult(async () => {
    const body = await readJson(request, bodySchema);
    const { identity, blueprint } = await readBlueprint(request, body.blueprintId);
    if (!blueprint.policy_bundle) throw new ApiError(422, "No compiled policy bundle.");
    const { comparison, records } = runShadowComparison({
      ...blueprint, policy_bundle: blueprint.policy_bundle,
    }, identity.userId);
    const review = await saveComparison(records, identity.userId);
    return json({ ...comparison, ...review }, 201);
  });
}
