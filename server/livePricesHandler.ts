import { loadRsiCatalog } from "./priceCache";

type NodeRequest = { url?: string; method?: string };

type NodeResponse = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
};

function send(res: NodeResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "private, max-age=0");
  res.end(JSON.stringify(body));
}

/** Node handler for Vercel. One default export, no Web `GET`, so the function cannot crash at invocation. */
export default async function handler(req: NodeRequest, res: NodeResponse): Promise<void> {
  try {
    if (req.method && req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, { error: "Method not allowed" });
      return;
    }
    const refresh = new URL(req.url ?? "/", "https://ladder.local").searchParams.get("refresh") === "1";
    const body = await loadRsiCatalog(refresh);
    send(res, 200, body);
  } catch {
    send(res, 502, { error: "RSI price fetch failed" });
  }
}
