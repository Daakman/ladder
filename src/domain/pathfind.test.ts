import { describe, expect, it } from "vitest";
import { buildGraph } from "./edges";
import { findRoutes } from "./pathfind";
import type { CustomOffer, OwnedCcu, Ship, WarbondEdition } from "./types";

function ship(id: string, dollars: number): Ship {
  return { id, name: id, manufacturer: "", focus: null, status: null, price: dollars * 100 };
}

function routes(options: {
  ships: Ship[];
  warbonds?: WarbondEdition[];
  custom?: CustomOffer[];
  owned?: OwnedCcu[];
  ownedAsZero?: boolean;
  start: string;
  target: string;
}) {
  const graph = buildGraph({
    ships: options.ships,
    warbonds: options.warbonds ?? [],
    custom: options.custom ?? [],
    owned: options.owned ?? [],
    ownedAsZero: options.ownedAsZero ?? true,
  });
  return { graph, found: findRoutes(graph, options.start, options.target, 2) };
}

describe("CCU pathfinding", () => {
  const ships = [ship("A", 30), ship("B", 80), ship("C", 100)];

  it("uses one straight standard CCU when nothing is discounted", () => {
    const { found } = routes({ ships, start: "A", target: "C" });
    expect(found[0].total).toBe(7000);
    expect(found[0].steps).toHaveLength(1);
    expect(found[0].steps[0]).toMatchObject({ fromId: "A", toId: "C", kind: "standard", cost: 7000 });
  });

  it("prefers a cheaper chain through a warbond edition", () => {
    const warbonds: WarbondEdition[] = [{ shipId: "B", price: 5000, label: "Warbond Edition", skuId: "wb-b" }];
    const { found } = routes({ ships, warbonds, start: "A", target: "C" });
    expect(found[0].total).toBe(4000);
    expect(found[0].steps.map((step) => step.kind)).toEqual(["warbond", "standard"]);
    expect(found[0].steps[0]).toMatchObject({ fromId: "A", toId: "B", cost: 2000, label: "Warbond Edition" });
    expect(found[0].steps[1]).toMatchObject({ fromId: "B", toId: "C", cost: 2000 });
    expect(found[1]?.total).toBe(7000);
    expect(found[1]?.steps[0].kind).toBe("standard");
  });

  it("uses an owned CCU at zero marginal cost", () => {
    const owned: OwnedCcu[] = [
      { id: "own-1", fromId: "A", toId: "C", paid: 500, origin: "manual", inBuyback: false, label: "Owned" },
    ];
    const { found } = routes({ ships, owned, ownedAsZero: true, start: "A", target: "C" });
    expect(found[0].total).toBe(0);
    expect(found[0].steps[0]).toMatchObject({ kind: "owned", refId: "own-1", cost: 0, paid: 500 });
  });

  it("counts the price paid when owned CCUs are not treated as free", () => {
    const owned: OwnedCcu[] = [
      { id: "own-1", fromId: "A", toId: "C", paid: 9000, origin: "manual", inBuyback: false, label: "Owned" },
    ];
    const expensive = routes({ ships, owned, ownedAsZero: false, start: "A", target: "C" });
    expect(expensive.found[0].steps[0].kind).toBe("standard");
    expect(expensive.found[0].total).toBe(7000);
    const free = routes({ ships, owned, ownedAsZero: true, start: "A", target: "C" });
    expect(free.found[0].total).toBe(0);
  });

  it("returns no path when the target is not a higher-priced ship", () => {
    expect(routes({ ships, start: "C", target: "A" }).found).toEqual([]);
    expect(routes({ ships, start: "A", target: "A" }).found).toEqual([]);
    const tied = [ship("A", 50), ship("B", 50)];
    expect(routes({ ships: tied, start: "A", target: "B" }).found).toEqual([]);
  });

  it("hides a same-price detour that buys the same discount", () => {
    const fleet = [ship("A", 30), ship("B", 50), ship("C", 100)];
    const warbonds: WarbondEdition[] = [{ shipId: "C", price: 9000, label: "Warbond Edition", skuId: "c" }];
    const { found } = routes({ ships: fleet, warbonds, start: "A", target: "C" });
    expect(found[0].total).toBe(6000);
    expect(found[0].steps).toHaveLength(1);
    expect(found.filter((route) => route.total === 6000)).toHaveLength(1);
    expect(found.some((route) => route.total === 7000 && route.steps[0].kind === "standard")).toBe(true);
  });

  it("keeps the reclaim price of a buy-back CCU", () => {
    const owned: OwnedCcu[] = [
      { id: "bb", fromId: "A", toId: "C", paid: 1500, origin: "hangar", inBuyback: true, label: "Buyback" },
    ];
    const found = routes({ ships, owned, ownedAsZero: true, start: "A", target: "C" }).found;
    expect(found[0].steps[0]).toMatchObject({ kind: "buyback", cost: 1500, refId: "bb" });
    expect(found[0].total).toBe(1500);
  });

  it("builds a newly purchased CCU only toward a higher-priced ship", () => {
    const fleet = [ship("low", 40), ship("mid", 40), ship("high", 90)];
    const custom: CustomOffer[] = [
      { id: "down", fromId: "high", toId: "low", price: 100, label: "Warbond" },
      { id: "side", fromId: "low", toId: "mid", price: 100, label: "Warbond" },
    ];
    const owned: OwnedCcu[] = [
      { id: "kept", fromId: "high", toId: "mid", paid: 0, origin: "hangar", inBuyback: false, label: "Owned" },
    ];
    const warbonds: WarbondEdition[] = [
      { shipId: "high", price: 3000, label: "Warbond Edition", skuId: "too-cheap-for-mid" },
      { shipId: "low", price: 1000, label: "Warbond Edition", skuId: "not-a-discount" },
    ];
    const { graph } = routes({ ships: fleet, custom, owned, warbonds, start: "low", target: "high" });
    const prices = new Map(fleet.map((item) => [item.id, item.price]));
    for (const [fromId, edges] of graph) {
      for (const edge of edges) {
        if (edge.kind === "owned") continue;
        expect(prices.get(edge.toId) ?? 0).toBeGreaterThan(prices.get(fromId) ?? 0);
      }
    }
    const fromHigh = graph.get("high") ?? [];
    expect(fromHigh.some((edge) => edge.kind === "owned" && edge.toId === "mid" && edge.cost === 0)).toBe(true);
    expect(fromHigh.some((edge) => edge.kind !== "owned" && (edge.toId === "low" || edge.toId === "mid"))).toBe(false);
    const fromLow = graph.get("low") ?? [];
    expect(fromLow.some((edge) => edge.toId === "mid")).toBe(false);
    expect(fromLow.some((edge) => edge.kind === "warbond" && edge.toId === "high")).toBe(false);
  });

  it("follows an owned CCU between ships at the same price", () => {
    const tied = [ship("A", 50), ship("B", 50)];
    const owned: OwnedCcu[] = [
      { id: "side", fromId: "A", toId: "B", paid: 0, origin: "hangar", inBuyback: false, label: "Same price" },
    ];
    expect(routes({ ships: tied, start: "A", target: "B" }).found).toEqual([]);
    const found = routes({ ships: tied, owned, start: "A", target: "B" }).found;
    expect(found[0].total).toBe(0);
    expect(found[0].steps).toEqual([
      expect.objectContaining({ fromId: "A", toId: "B", kind: "owned", cost: 0, refId: "side" }),
    ]);
  });

  it("uses an owned CCU whose target is now cheaper when that saves money", () => {
    const fleet = [ship("A", 100), ship("B", 40), ship("C", 200)];
    const owned: OwnedCcu[] = [
      { id: "down", fromId: "A", toId: "B", paid: 4000, origin: "hangar", inBuyback: false, label: "Price shifted" },
    ];
    const warbonds: WarbondEdition[] = [{ shipId: "C", price: 5000, label: "Warbond Edition", skuId: "c" }];
    const { found, graph } = routes({ ships: fleet, owned, warbonds, start: "A", target: "C" });
    expect(graph.get("A")?.some((edge) => edge.kind === "standard" && edge.toId === "B")).toBe(false);
    expect(graph.get("A")?.some((edge) => edge.refId === "down" && edge.cost === 0)).toBe(true);
    expect(found[0].total).toBe(1000);
    expect(found[0].steps.map((step) => step.kind)).toEqual(["owned", "warbond"]);
    const charged = routes({ ships: fleet, owned, warbonds, ownedAsZero: false, start: "A", target: "C" }).found;
    expect(charged[0].total).toBe(5000);
    expect(charged[0].steps[0]).toMatchObject({ kind: "owned", toId: "B", cost: 4000 });
    const costly = routes({
      ships: fleet,
      owned: [{ ...owned[0], paid: 20000 }],
      warbonds,
      ownedAsZero: false,
      start: "A",
      target: "C",
    }).found;
    expect(costly[0].steps[0]).toMatchObject({ kind: "standard", toId: "C", cost: 10000 });
  });

  it("keeps a priced buy-back CCU that now steps down in price", () => {
    const fleet = [ship("A", 100), ship("B", 40), ship("C", 200)];
    const owned: OwnedCcu[] = [
      { id: "bb", fromId: "A", toId: "B", paid: 500, origin: "hangar", inBuyback: true, label: "Buyback" },
    ];
    const warbonds: WarbondEdition[] = [{ shipId: "C", price: 5000, label: "Warbond Edition", skuId: "c" }];
    const found = routes({ ships: fleet, owned, warbonds, start: "A", target: "C" }).found;
    expect(found[0].total).toBe(1500);
    expect(found[0].steps[0]).toMatchObject({ kind: "buyback", cost: 500, refId: "bb" });
    const unpriced: OwnedCcu[] = [{ ...owned[0], paid: 0, unpriced: true }];
    const skipped = routes({ ships: fleet, owned: unpriced, warbonds, start: "A", target: "C" }).found;
    expect(skipped[0].steps.every((step) => step.kind === "standard")).toBe(true);
    expect(skipped[0].total).toBe(10000);
  });

  it("does not loop when owned CCUs point both ways", () => {
    const fleet = [ship("A", 80), ship("B", 50), ship("C", 120)];
    const owned: OwnedCcu[] = [
      { id: "ab", fromId: "A", toId: "B", paid: 100, origin: "hangar", inBuyback: false, label: "A to B" },
      { id: "ba", fromId: "B", toId: "A", paid: 100, origin: "hangar", inBuyback: false, label: "B to A" },
    ];
    const warbonds: WarbondEdition[] = [{ shipId: "C", price: 6000, label: "Warbond Edition", skuId: "c" }];
    const found = routes({ ships: fleet, owned, warbonds, start: "A", target: "C" }).found;
    expect(found[0].total).toBe(1000);
    expect(found[0].steps.map((step) => step.toId)).toEqual(["B", "C"]);
    const visited = ["A", ...found[0].steps.map((step) => step.toId)];
    expect(new Set(visited).size).toBe(visited.length);
    expect(found[0].steps.some((step) => step.refId === "ba")).toBe(false);
  });
});
