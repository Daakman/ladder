import { describe, expect, it } from "vitest";
import { relayPageMessage } from "./src/syncRelay";

describe("extension messaging", () => {
  it("answers a ping without asking the background", async () => {
    const calls: unknown[] = [];
    const reply = await relayPageMessage({ source: "ladder", type: "ping" }, async (message) => {
      calls.push(message);
      return null;
    });
    expect(calls).toEqual([]);
    expect(reply).toEqual({ source: "ladder-extension", type: "pong", version: null });
  });

  it("reports the installed version on a ping", async () => {
    const reply = await relayPageMessage({ source: "ladder", type: "ping" }, async () => null, { version: "1.1.1" });
    expect(reply).toEqual({ source: "ladder-extension", type: "pong", version: "1.1.1" });
  });

  it("asks the background for one hangar sync and returns that reply", async () => {
    const calls: unknown[] = [];
    const body = { status: "ok", counts: { ships: 2, ccus: 1, buybacks: 3 } };
    const reply = await relayPageMessage({ source: "ladder", type: "sync-hangar" }, async (message) => {
      calls.push(message);
      return body;
    });
    expect(calls).toEqual([{ type: "sync-hangar", includeBilling: true }]);
    expect(reply).toEqual({ source: "ladder-extension", type: "sync-result", result: body });
  });

  it("ignores messages that did not come from Ladder", async () => {
    const reply = await relayPageMessage({ source: "other", type: "sync-hangar" }, async () => {
      throw new Error("should not send");
    });
    expect(reply).toBeNull();
  });
});
