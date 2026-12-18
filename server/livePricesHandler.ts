import { RSI_UPGRADE_ENDPOINT } from "../src/domain/rsiQuery";
import type { PriceCatalog } from "../src/domain/types";
import { lastRsiCatalog, loadRsiCatalog } from "./priceCache";

type NodeRequest = { url?: string; method?: string };
type NodeResponse = {
  statusCode?: number;
  status?: (code: number) => { json: (body: unknown) => void };
  setHeader?: (name: string, value: string) => void;
  json?: (body: unknown) => void;
  end?: (body?: string) => void;
};

function fallbackBody(): PriceCatalog & { fallback: true } {
  const last = lastRsiCatalog();
  if (last) return { ...last, fallback: true };
  return {
    fallback: true,
    source: "RSI price fetch failed",
    sourceUrl: RSI_UPGRADE_ENDPOINT,
    retrievedAt: new Date().toISOString(),
    ships: [],
    warbonds: [],
  };
}

function reply(res: NodeResponse | undefined, status: number, body: unknown): Response {
  const json = JSON.stringify(body);
  if (res && typeof res.status === "function") {
    try {
      res.status(status).json(body);
      return new Response(json, { status });
    } catch {
      /* Try the raw Node response next. */
    }
  }
  if (res && typeof res.setHeader === "function" && typeof res.end === "function") {
    try {
      res.statusCode = status;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.setHeader("cache-control", "private, max-age=0");
      res.end(json);
      return new Response(json, { status });
    } catch {
      /* The caller still gets a Response. */
    }
  }
  return new Response(json, {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, max-age=0" },
  });
}

/** Node handler. Upstream RSI failures return HTTP 200 JSON, never an unhandled 500. */
export default async function handler(req: NodeRequest, res?: NodeResponse): Promise<Response> {
  try {
    const method = req?.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      return reply(res, 405, { error: "Method not allowed" });
    }
    const refresh = new URL(req?.url ?? "/", "https://ladder.local").searchParams.get("refresh") === "1";
    const body = await loadRsiCatalog(refresh);
    return reply(res, 200, body);
  } catch {
    return reply(res, 200, fallbackBody());
  }
}
