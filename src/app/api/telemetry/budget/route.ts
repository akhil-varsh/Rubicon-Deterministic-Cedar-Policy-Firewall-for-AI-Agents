import { readBudgetSummary } from "@/lib/bedrock-store";
import { apiResult } from "@/lib/rubicon-api";
import { json } from "@/lib/rubicon-backend";

export async function GET(request: Request) {
  return apiResult(async () => {
    // Tie this read of live budget data to an incoming request.
    void request.headers;
    return json(await readBudgetSummary());
  });
}
