import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { buildReader, buildWriter, json, selection, withLatestBundle } from "./rubicon-backend";
import { requestIp } from "./rate-limit";
import type { runShadowComparison } from "./shadow-sandbox";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function apiResult(handle: () => Promise<Response>) {
  try {
    return await handle();
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status);
    console.error("Rubicon API request failed", error instanceof Error ? error.name : "BackendError");
    return json({ error: "The Rubicon backend could not complete the request." }, 503);
  }
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "Send a JSON body.");
  }
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) throw new ApiError(400, "Invalid request body.");
  return body.data;
}

export async function readIdentity(request: Request) {
  const reader = await buildReader(request);
  if (!reader) throw new ApiError(401, "Invalid authorization.");
  let userId: string | null = null;
  if (reader.hasToken) {
    const result = await reader.client.rpc("rubicon_session_user");
    if (result.status === 401 || result.status === 403) throw new ApiError(401, "Invalid session.");
    if (result.error) throw result.error;
    if (typeof result.data !== "string" || !result.data) throw new ApiError(401, "Invalid session.");
    userId = result.data;
  }
  return { client: reader.client, userId, ip: requestIp(request) };
}

export async function readBlueprint(request: Request, id: string) {
  const identity = await readIdentity(request);
  const selected = await selection(identity.client, id).maybeSingle();
  if (selected.error) throw selected.error;
  if (!selected.data) throw new ApiError(404, "Blueprint not found.");
  return { identity, blueprint: withLatestBundle(selected.data) };
}

export function canUseLiveBedrock(preferCache: boolean | undefined) {
  return !preferCache && process.env.RUBICON_BEDROCK_LIVE === "true";
}

export function reviewTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function saveComparison(records: ReturnType<typeof runShadowComparison>["records"], ownerId: string | null) {
  const token = ownerId === null ? randomBytes(32).toString("base64url") : null;
  const { error } = await buildWriter().rpc("persist_rubicon_reviewable_comparison", {
    ...records, guest_key_hash: token ? reviewTokenHash(token) : null,
  });
  if (error) throw error;
  return token ? { guestReviewToken: token } : {};
}
