import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RSI_UPGRADE_ENDPOINT } from "../domain/rsiQuery";

const exec = promisify(execFile);

const payload = [
  {
    data: {
      ships: [
        {
          id: 4,
          name: "Aurora Mk I MR",
          manufacturer: { name: "Roberts Space Industries" },
          focus: "Light Fighter",
          flyableStatus: "Flyable",
          msrp: 3000,
          skus: [],
        },
      ],
    },
  },
];

describe("hosted price route", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("reads RSI itself and ignores any address on the request", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      calls.push(String(url));
      return Promise.resolve(new Response(JSON.stringify(payload), { status: 200 }));
    });
    const { default: load } = await import("../../server/livePricesHandler");
    const first = capture();
    await load({ url: "/api/live-prices?refresh=1&url=https://evil.example/steal", method: "GET" }, first.res);
    expect(first.status).toBe(200);
    expect(first.json()).toMatchObject({ ships: [{ name: "Aurora Mk I MR", price: 3000 }] });
    expect(first.headers["content-type"]).toContain("application/json");
    expect(calls).toEqual([RSI_UPGRADE_ENDPOINT]);

    const again = capture();
    await load({ url: "/api/live-prices?refresh=1", method: "GET" }, again.res);
    expect(again.status).toBe(200);
    expect(calls).toEqual([RSI_UPGRADE_ENDPOINT]);
  });

  it("returns JSON 502 when RSI fails", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("nope", { status: 503 })));
    const { default: load } = await import("../../server/livePricesHandler");
    const failed = capture();
    await load({ url: "/api/live-prices?refresh=1", method: "GET" }, failed.res);
    expect(failed.status).toBe(502);
    expect(failed.headers["content-type"]).toContain("application/json");
    expect(failed.json()).toEqual({ error: "RSI price fetch failed" });
  });
});

describe("bundled Vercel handler", () => {
  it("is one Node ESM default export with no relative imports", () => {
    const source = readFileSync(join(process.cwd(), "api/live-prices.js"), "utf8");
    expect(source).toMatch(/as default/);
    expect(source).not.toMatch(/export\s+async\s+function\s+GET/);
    expect(source).not.toMatch(/from\s+["']\.\.?\/?/);
  });

  it("loads under Node ESM and returns JSON prices or a JSON 502", async () => {
    const root = process.cwd();
    const ok = await exec(process.execPath, ["--input-type=module", "-e", nodeProbe(payload, true)], { cwd: root });
    expect(ok.stderr).toBe("");
    const failed = await exec(process.execPath, ["--input-type=module", "-e", nodeProbe(payload, false)], { cwd: root });
    expect(failed.stderr).toBe("");
  });
});

function nodeProbe(body: unknown, success: boolean): string {
  return `
    globalThis.fetch = async () => ${success ? `new Response(JSON.stringify(${JSON.stringify(body)}), { status: 200 })` : `Promise.reject(new Error("upstream down"))`};
    const { default: handler } = await import("./api/live-prices.js");
    const headers = {};
    let status = 0;
    let text = "";
    await handler({ url: "/api/live-prices?refresh=1&url=https://evil.example", method: "GET" }, {
      set statusCode(value) { status = value; },
      get statusCode() { return status; },
      setHeader(name, value) { headers[name] = value; },
      end(chunk) { text = chunk ?? ""; },
    });
    if (!String(headers["content-type"] || "").includes("application/json")) throw new Error("not json " + text);
    const parsed = JSON.parse(text);
    if (${success ? "status !== 200 || parsed.ships?.[0]?.name !== \"Aurora Mk I MR\"" : "status !== 502 || parsed.error !== \"RSI price fetch failed\""}) {
      throw new Error(status + " " + text);
    }
  `;
}

function capture(): { res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string) => void }; status: number; headers: Record<string, string>; json: () => unknown } {
  const headers: Record<string, string> = {};
  let status = 0;
  let body = "";
  const res = {
    set statusCode(value: number) {
      status = value;
    },
    get statusCode() {
      return status;
    },
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
    end(text?: string) {
      body = text ?? "";
    },
  };
  return {
    res,
    get status() {
      return status;
    },
    headers,
    json: () => JSON.parse(body) as unknown,
  };
}
