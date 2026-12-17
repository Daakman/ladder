import { describe, expect, it } from "vitest";
import { planUpgrade } from "./applyPlan";
import { planFleet, stepOrigin } from "./fleetPlan";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

function ship(id: string, price: number, status: string | null = "Flyable"): Ship {
  return { id, name: id, manufacturer: "Test", focus: null, status, price };
}

function pledge(id: string, shipId: string, extra: Partial<HangarPledge> = {}): HangarPledge {
  return {
    id,
    pledgeId: id,
    name: id,
    shipId,
    shipName: shipId,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: 0,
    priceStatus: "known",
    ...extra,
  };
}

const fleet = [ship("A", 10000), ship("B", 16000), ship("C", 20000), ship("Concept", 30000, "Concept")];

describe("single chain builder modes", () => {
  const owned: OwnedCcu[] = [{ id: "owned-ab", fromId: "A", toId: "B", paid: 8000, origin: "hangar", inBuyback: false, label: "Owned" }];

  it("keeps a hangar pledge, including a $0 reward, and a catalog start does not", () => {
    const reward = pledge("reward", "A", { name: "Referral Bonus", value: 0 });
    const hangar = planUpgrade({
      ships: fleet,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [reward],
      targetId: "C",
      startId: "A",
      pledgeId: "reward",
      ownedAsZero: true,
      goal: "new-money",
      useBuybacks: false,
    });
    const catalog = planUpgrade({
      ships: fleet,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [reward],
      targetId: "C",
      startId: "A",
      catalogStart: true,
      ownedAsZero: true,
      goal: "new-money",
      useBuybacks: false,
    });
    expect(hangar.best?.pledge).toEqual({ id: "reward", name: "Referral Bonus" });
    expect(catalog.best?.pledge).toBeNull();
    expect(catalog.best?.startName).toBe("A");
    expect(hangar.best?.steps.some((step) => step.kind === "standard")).toBe(true);
  });

  it("plans a concept target that nobody owns a CCU toward", () => {
    const result = planUpgrade({
      ships: fleet,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [],
      targetId: "Concept",
      startId: "A",
      catalogStart: true,
      ownedAsZero: true,
      goal: "new-money",
      useBuybacks: false,
    });
    expect(result.best?.steps.map((step) => step.kind)).toEqual(["standard"]);
    expect(result.offSale).toBe(true);
    expect(result.note).toMatch(/Not currently on sale/);
  });

  it("uses an owned CCU to cut new money, and buys new when total cost counts what you paid", () => {
    const shared = {
      ships: fleet,
      warbonds: [],
      custom: [],
      owned,
      pledges: [pledge("hull", "A", { value: 10000 })],
      targetId: "C",
      startId: "A",
      pledgeId: "hull",
      ownedAsZero: true,
      useBuybacks: false,
    };
    const thrifty = planUpgrade({ ...shared, goal: "new-money" });
    const cheapest = planUpgrade({ ...shared, goal: "total" });
    expect(thrifty.best?.steps.map((step) => step.kind)).toEqual(["owned", "standard"]);
    expect(thrifty.best?.total).toBe(4000);
    expect(cheapest.best?.steps.map((step) => step.kind)).toEqual(["standard"]);
    expect(cheapest.best?.total).toBe(10000);
  });

  it("still applies an owned CCU whose target is now cheaper than its source", () => {
    const shifted: OwnedCcu = { id: "down", fromId: "C", toId: "B", paid: 1000, origin: "hangar", inBuyback: false, label: "Shifted" };
    const result = planUpgrade({
      ships: [ship("B", 16000), ship("C", 20000), ship("D", 40000)],
      warbonds: [{ shipId: "D", price: 17000, label: "Warbond", skuId: "wb" }],
      custom: [],
      owned: [shifted],
      pledges: [pledge("hull", "C")],
      targetId: "D",
      startId: "C",
      pledgeId: "hull",
      ownedAsZero: true,
      goal: "new-money",
      useBuybacks: false,
    });
    expect(result.best?.steps.map((step) => `${step.kind}`)).toEqual(["owned", "warbond"]);
    expect(result.best?.steps[0]?.fromId).toBe("C");
    expect(result.best?.steps[0]?.toId).toBe("B");
  });
});

describe("fleet solver", () => {
  it("assigns hangar and buy-back hulls, then a fresh starter, and never reuses a CCU", () => {
    const ships = [ship("A", 1000), ship("M", 4000), ship("T", 8000), ship("U", 9000)];
    const result = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [
        { id: "only", fromId: "A", toId: "M", paid: 500, origin: "hangar", inBuyback: false, label: "Only" },
        { id: "back", fromId: "A", toId: "T", paid: 2000, origin: "hangar", inBuyback: true, label: "Buy-back CCU" },
      ],
      pledges: [
        pledge("hangar-a", "A", { value: 1000 }),
        pledge("buy-a", "A", { name: "Buy-back Aurora", inBuyback: true, value: 1500 }),
      ],
      targets: [
        { id: "one", targetId: "U" },
        { id: "two", targetId: "T" },
        { id: "three", targetId: "U" },
      ],
      goal: "new-money",
    });
    expect(result.missed).toEqual([]);
    expect(result.chains).toHaveLength(3);
    const sources = result.chains.map((chain) => chain.startSource).sort();
    expect(sources).toEqual(["buy-back", "catalog", "hangar"]);
    const ownedIds = result.chains.flatMap((chain) => chain.steps.map((step) => step.ownedId).filter(Boolean));
    expect(new Set(ownedIds).size).toBe(ownedIds.length);
    expect(result.chains.map((chain) => chain.pledgeId).filter(Boolean)).toHaveLength(2);
    expect(result.chains.some((chain) => chain.steps.some((step) => stepOrigin(step.kind) === "New purchase"))).toBe(true);
    expect(result.retail).toBe(8000 + 9000 + 9000);
    expect(result.savings).toBe(result.retail - result.totalCost);
  });

  it("diverges between new money and total cost for the same fleet", () => {
    const shared = {
      ships: fleet,
      warbonds: [],
      custom: [],
      owned: [{ id: "owned-ab", fromId: "A", toId: "B", paid: 8000, origin: "hangar" as const, inBuyback: false, label: "Owned" }],
      pledges: [pledge("hull", "A", { value: 10000 })],
      targets: [{ id: "only", targetId: "C" }],
    };
    const thrifty = planFleet({ ...shared, goal: "new-money" });
    const cheapest = planFleet({ ...shared, goal: "total" });
    expect(thrifty.chains[0]?.steps.map((step) => step.kind)).toEqual(["owned", "standard"]);
    expect(cheapest.chains[0]?.steps.map((step) => step.kind)).toEqual(["standard"]);
    expect(thrifty.newMoney).toBeLessThan(cheapest.newMoney);
  });
});
