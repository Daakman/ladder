import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { planUpgrade } from "./applyPlan";

describe("bundled RSI catalog", () => {
  it("is a dated public catalog with positive prices", () => {
    expect(bundledCatalog.ships.length).toBeGreaterThan(200);
    expect(bundledCatalog.warbonds.length).toBeGreaterThan(0);
    expect(bundledCatalog.sourceUrl).toContain("robertsspaceindustries.com");
    expect(Number.isNaN(Date.parse(bundledCatalog.retrievedAt))).toBe(false);
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const ship of bundledCatalog.ships) {
      expect(ship.price).toBeGreaterThan(0);
      expect(ship.manufacturer.length).toBeGreaterThan(0);
      expect(ship.name).toBe(ship.name.trim());
      expect(ids.has(ship.id)).toBe(false);
      expect(names.has(ship.name)).toBe(false);
      ids.add(ship.id);
      names.add(ship.name);
    }
    for (const deal of bundledCatalog.warbonds) {
      const ship = bundledCatalog.ships.find((item) => item.id === deal.shipId);
      expect(ship).toBeTruthy();
      expect(deal.price).toBeGreaterThan(0);
      expect(deal.price).toBeLessThan(ship?.price ?? 0);
      expect(deal.label.toLowerCase()).toContain("warbond");
    }
  });

  it("plans Aurora Mk I MR to Carrack from the bundled prices", () => {
    const aurora = bundledCatalog.ships.find((ship) => ship.name === "Aurora Mk I MR");
    const carrack = bundledCatalog.ships.find((ship) => ship.name === "Carrack");
    expect(aurora && carrack).toBeTruthy();
    if (!aurora || !carrack) return;
    const started = performance.now();
    const result = planUpgrade({
      ships: bundledCatalog.ships,
      warbonds: bundledCatalog.warbonds,
      custom: [],
      owned: [],
      pledges: [],
      targetId: carrack.id,
      startId: aurora.id,
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(performance.now() - started).toBeLessThan(2000);
    expect(result.best?.direct).toBe(carrack.price - aurora.price);
    expect(result.best?.total).toBeLessThanOrEqual(result.best?.direct ?? 0);
    const deal = bundledCatalog.warbonds.find((item) => item.shipId === carrack.id);
    if (deal && deal.price > aurora.price) expect(result.best?.total).toBeLessThan(result.best?.direct ?? 0);
    for (const step of result.best?.steps ?? []) {
      const from = bundledCatalog.ships.find((ship) => ship.id === step.fromId);
      const to = bundledCatalog.ships.find((ship) => ship.id === step.toId);
      expect(to?.price ?? 0).toBeGreaterThan(from?.price ?? 0);
    }
  });
});
