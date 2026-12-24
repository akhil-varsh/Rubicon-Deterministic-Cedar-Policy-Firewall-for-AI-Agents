import { buildReader, json, selection, withLatestBundle } from "@/lib/rubicon-backend";

export async function GET(request: Request) {
  try {
    const reader = await buildReader(request);
    if (!reader) return json({ error: "Invalid authorization." }, 401);

    const { data, error, status } = await selection(reader.client)
      .order("is_public_demo", { ascending: false })
      .order("name")
      .order("id");
    if (status === 401) return json({ error: "Invalid session." }, 401);
    if (error) throw error;

    return json({ blueprints: data.map(withLatestBundle) });
  } catch (error) {
    console.error("Rubicon blueprint read failed", error);
    return json({ error: "Could not load blueprints." }, 503);
  }
}
