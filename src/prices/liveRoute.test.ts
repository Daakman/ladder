import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../../api/live-prices";
import { RSI_UPGRADE_ENDPOINT } from "../domain/rsiQuery";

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
    const { GET: load } = await import("../../api/live-prices");
    const response = await load(new Request("https://ladder.example/api/live-prices?refresh=1&url=https://evil.example/steal"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ships: { name: string; price: number }[] };
    expect(body.ships[0]).toMatchObject({ name: "Aurora Mk I MR", price: 3000 });
    expect(calls).toEqual([RSI_UPGRADE_ENDPOINT]);

    const again = await GET(new Request("https://ladder.example/api/live-prices?refresh=1"));
    expect(again.status).toBe(200);
    expect(calls).toEqual([RSI_UPGRADE_ENDPOINT]);
  });
});