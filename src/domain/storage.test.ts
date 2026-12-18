import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyPersisted, loadPersisted, savePersisted } from "./storage";
import type { PriceCatalog } from "./types";

const catalog: PriceCatalog = {
  source: "test",
  sourceUrl: "https://robertsspaceindustries.com/test",
  retrievedAt: "2026-12-16T00:00:00.000Z",
  ships: [{ id: "4", name: "Aurora Mk I MR", manufacturer: "RSI", focus: null, status: null, price: 3000 }],
  warbonds: [],
};

describe("local storage", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips the planner and drops a catalog that is not a price file", () => {
    savePersisted({
      ...emptyPersisted(),
      custom: [{ id: "c", fromId: "4", toId: "7", price: 100, label: "Warbond" }],
      owned: [{ id: "o", fromId: "4", toId: "7", paid: 0, origin: "manual", inBuyback: false, label: "Owned" }],
      pledges: [
        {
          id: "p",
          name: "Aurora",
          shipId: "4",
          shipName: "Aurora Mk I MR",
          inBuyback: false,
          buybackEligible: true,
          upgraded: false,
          value: 3000,
        },
      ],
      ownedAsZero: false,
      startId: "4",
      targetId: "7",
      priceCache: catalog,
    });
    expect(loadPersisted()).toMatchObject({
      custom: [expect.objectContaining({ id: "c" })],
      owned: [expect.objectContaining({ id: "o" })],
      pledges: [expect.objectContaining({ id: "p" })],
      ownedAsZero: false,
      startId: "4",
      priceCache: expect.objectContaining({ retrievedAt: catalog.retrievedAt }),
    });

    const raw = JSON.parse(localStorage.getItem("ladder.v1") ?? "{}") as { priceCache: unknown };
    raw.priceCache = { ships: [] };
    localStorage.setItem("ladder.v1", JSON.stringify(raw));
    expect(loadPersisted().priceCache).toBeNull();
  });

  it("keeps the last good save when storage throws", () => {
    savePersisted({ ...emptyPersisted(), startId: "4" });
    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => savePersisted({ ...emptyPersisted(), startId: "9" })).not.toThrow();
    setItem.mockRestore();
    expect(loadPersisted().startId).toBe("4");
  });

  it("turns retail estimates on until the reader saves them off", () => {
    expect(emptyPersisted().useStoreEstimates).toBe(true);
    savePersisted({ ...emptyPersisted(), useStoreEstimates: false });
    expect(loadPersisted().useStoreEstimates).toBe(false);
    localStorage.setItem("ladder.v1", JSON.stringify({ version: 1, custom: [], owned: [], pledges: [] }));
    expect(loadPersisted().useStoreEstimates).toBe(true);
  });
});
