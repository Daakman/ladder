import { loadRsiCatalog } from "../server/priceCache";

/** Same-origin price read for the hosted app. The destination is fixed; callers cannot choose a URL. */
export async function GET(request: Request): Promise<Response> {
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    const body = await loadRsiCatalog(refresh);
    return Response.json(body, { headers: { "cache-control": "private, max-age=0" } });
  } catch {
    return Response.json({ error: "RSI price fetch failed" }, { status: 502 });
  }
}
