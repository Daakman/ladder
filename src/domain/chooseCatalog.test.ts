import { describe, expect, it } from "vitest";
import { chooseCatalog, completeCatalog } from "./chooseCatalog";
import type { PriceCatalog } from "./types";

function catalog(id: string, retrievedAt: string): PriceCatalog {
  return {
    source: "test",
    sourceUrl: "https://robertsspaceindustries.com/test",
    retrievedAt,
    ships: [{ id, name: id, manufacturer: "Test", focus: null, status: null, price: 100 }],
    warbonds: [],
  };
}

describe("chooseCatalog", () => {
  const bundled = catalog("bundled", "2026-01-01T00:00:00.000Z");
  const cached = catalog("cached", "2026-06-01T00:00:00.000Z");
  const older = catalog("older", "2026-05-01T00:00:00.000Z");
  const newer = catalog("newer", "2026-12-16T00:00:00.000Z");

  it("uses the newest dated catalog and prefers a live RSI read on a tie", () => {
    expect(chooseCatalog({ live: newer, extensionCatalog: older, cached, bundled }).via).toBe("rsi");
    expect(chooseCatalog({ live: older, extensionCatalog: newer, cached, bundled }).via).toBe("extension");
    expect(chooseCatalog({ live: newer, extensionCatalog: newer, cached, bundled }).catalog.ships[0].id).toBe("newer");
    expect(chooseCatalog({ live: newer, extensionCatalog: newer, cached, bundled }).via).toBe("rsi");
  });

  it("keeps a newer saved catalog ahead of an older extension snapshot", () => {
    const choice = chooseCatalog({ live: null, extensionCatalog: older, cached, bundled });
    expect(choice.via).toBe("cache");
    expect(choice.catalog.ships[0].id).toBe("cached");
  });

  it("keeps bundled ships that a live catalog does not list and lets the live price win", () => {
    const live = catalog("Aurora", "2026-12-01T00:00:00.000Z");
    live.ships[0].name = "Aurora Mk I MR";
    live.ships[0].price = 2500;
    const bundled = catalog("Nomad", "2026-01-01T00:00:00.000Z");
    bundled.ships[0].name = "Nomad";
    bundled.ships.push({ id: "aurora", name: "Aurora Mk I MR", manufacturer: "RSI", focus: null, status: null, price: 3000 });
    const merged = completeCatalog(live, bundled);
    expect(merged.ships.find((ship) => ship.name === "Aurora Mk I MR")?.price).toBe(2500);
    expect(merged.ships.find((ship) => ship.name === "Nomad")?.price).toBe(100);
  });

  it("falls through to the saved catalog, then the bundled file", () => {
    expect(chooseCatalog({ live: null, extensionCatalog: null, cached, bundled }).via).toBe("cache");
    expect(chooseCatalog({ live: null, extensionCatalog: null, cached: null, bundled }).via).toBe("bundled");
  });
});
