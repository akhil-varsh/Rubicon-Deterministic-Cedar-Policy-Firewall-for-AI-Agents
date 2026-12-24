import { z } from "zod";
import { ApiError, apiResult, readIdentity, readJson, reviewTokenHash } from "@/lib/rubicon-api";
import { buildWriter, json } from "@/lib/rubicon-backend";

const bodySchema = z.strictObject({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(1000).optional(),
});
const outcomeSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("NOT_FOUND") }),
  z.object({ outcome: z.literal("ALREADY_DECIDED") }),
  z.object({ outcome: z.literal("DECIDED"), approval: z.record(z.string(), z.json()) }),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return apiResult(async () => {
    const id = z.uuid().safeParse((await context.params).id);
    if (!id.success) throw new ApiError(400, "Invalid approval ID.");
    const body = await readJson(request, bodySchema);
    const { userId } = await readIdentity(request);
    let runId: string | null = null;
    let tokenHash: string | null = null;
    if (!userId) {
      const run = z.uuid().safeParse(new URL(request.url).searchParams.get("runId"));
      const token = request.headers.get("x-rubicon-review-token");
      if (!run.success || !token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) {
        throw new ApiError(401, "A guest run ID and reviewer token are required.");
      }
      runId = run.data;
      tokenHash = reviewTokenHash(token);
    }
    const { data, error } = await buildWriter().rpc("decide_rubicon_approval", {
      p_id: id.data, p_owner_id: userId, p_run_id: runId, p_guest_review_hash: tokenHash,
      p_decision: body.decision, p_note: body.note ?? null,
    });
    if (error) throw error;
    const outcome = outcomeSchema.parse(data);
    if (outcome.outcome === "NOT_FOUND") throw new ApiError(404, "Approval not found.");
    if (outcome.outcome === "ALREADY_DECIDED") throw new ApiError(409, "This approval has already been decided.");
    return json({ approval: outcome.approval });
  });
}
