import { loadRsiCatalog } from "../server/priceCache";

/** Same-origin price read for the hosted app. The destination is fixed; callers cannot choose a URL. */
export async function GET(request: Request): Promise<Response> {
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    const body = await loadRsiCatalog(refresh);
    return Response.json(body, { headers: { "cache-control": "private, max-age=0" } });
  } catch {
    return Response.json({ error: "RSI price fetch failed" }, { status: 502 });
  }
}

type NodeResponse = {
  status: (code: number) => NodeResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
};

function isRequest(value: Request | { url?: string }): value is Request {
  return typeof (value as Request).headers !== "undefined" && typeof (value as Request).json === "function" && value instanceof Request;
}

/** Vercel Node invokes the default export. The Web GET export stays for tests and newer runtimes. */
export default async function handler(req: Request | { url?: string }, res?: NodeResponse): Promise<Response | void> {
  const request = isRequest(req) ? req : new Request(`https://ladder.local${req.url ?? "/api/live-prices"}`);
  const response = await GET(request);
  if (!res) return response;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "private, max-age=0");
  res.status(response.status).json(await response.json());
}
