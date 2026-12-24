import { createHash } from "node:crypto";
import { isIP } from "node:net";

export type BedrockOperation = "compile" | "redteam" | "playground";
export type RateIdentity = { userId?: string | null; ip?: string | null };

export function requestIp(request: Request): string {
  const name = process.env.RUBICON_TRUSTED_IP_HEADER || "x-forwarded-for";
  // The ingress must append the viewer address or overwrite the configured header.
  const ip = request.headers.get(name)?.split(",").at(-1)?.trim();
  return ip && isIP(ip) ? ip.toLowerCase() : "unknown";
}

export function rateLimitScope(operation: BedrockOperation, identity: RateIdentity = {}) {
  const ip = identity.ip && isIP(identity.ip) ? identity.ip : "unknown";
  const actor = operation !== "playground" && identity.userId
    ? ["user", identity.userId] : ["ip", ip];
  const tier = operation === "playground" ? "nova" : "ergo";
  return {
    key: createHash("sha256").update(JSON.stringify([tier, ...actor])).digest("hex"),
    limit: operation === "playground" ? 10 : identity.userId ? 6 : 3,
    windowSeconds: operation === "playground" ? 600 : 3600,
  };
}
