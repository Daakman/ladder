import { describe, expect, it } from "vitest";
import { fromThisPage, requestHangarSync } from "./syncClient";
import type { SyncBody } from "./syncTypes";

const page = { self: {}, origin: "https://ladder.apps.grok.bot" };
const body: SyncBody = {
  status: "ok",
  syncedAt: "2026-12-16T20:00:00.000Z",
  pledges: [],
  upgrades: [],
  warnings: [],
  counts: { ships: 2, ccus: 1, buybacks: 3 },
};

describe("hangar sync messages", () => {
  it("accepts a reply from this page only", () => {
    const accepted = fromThisPage(
      { source: page.self, origin: page.origin, data: { source: "ladder-extension", type: "sync-result", result: body } },
      page,
    );
    expect(accepted?.result).toEqual(body);
    expect(
      fromThisPage(
        { source: {}, origin: page.origin, data: { source: "ladder-extension", type: "pong" } },
        page,
      ),
    ).toBeNull();
    expect(
      fromThisPage(
        { source: page.self, origin: "https://evil.example", data: { source: "ladder-extension", type: "pong" } },
        page,
      ),
    ).toBeNull();
  });

  it("says the extension is missing when nothing answers", async () => {
    expect(await requestHangarSync({ pingMs: 30, syncMs: 30 })).toEqual({ status: "missing", extensionVersion: null });
  });
});
