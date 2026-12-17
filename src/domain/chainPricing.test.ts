import { describe, expect, it } from "vitest";
import { planUpgrade } from "./applyPlan";
import { planFleet } from "./fleetPlan";
import { formatPlanningPrice, planningCosts } from "./packShare";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

function ship(id: string, name: string, price: number): Ship {
  return { id, name, manufacturer: "Test", focus: null, status: "Flyable", price };
}

function pledge(id: string, shipId: string, name: string, extra: Partial<HangarPledge> = {}): HangarPledge {
  return {
    id,
    pledgeId: id,
    name,
    shipId,
    shipName: name,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: null,
    priceStatus: "unknown",
    ...extra,
  };
}

describe("buy-back estimates and fleet totals", () => {
  const ships = [
    ship("aurora", "Aurora", 4500),
    ship("reclaimer", "Reclaimer", 40000),
    ship("target", "Perseus", 50000),
    ship("low", "Cutter", 10000),
    ship("mid", "Cutlass", 16000),
    ship("high", "Corsair", 20000),
  ];

  it("prices an unpriced buy-back hull from the catalog and will not pick it over a cheaper owned ship", () => {
    const ownedHull = pledge("owned", "aurora", "Aurora", { value: 2000, priceStatus: "known" });
    const buyback = pledge("back", "reclaimer", "Reclaimer", { inBuyback: true, value: null, priceStatus: "unknown" });
    const result = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [buyback, ownedHull],
      targets: [{ id: "one", targetId: "target" }],
      goal: "total",
    });
    expect(result.chains[0]?.startSource).toBe("hangar");
    expect(result.chains[0]?.pledgeId).toBe("owned");
    expect(result.credit).toBe(0);
    expect(result.totalCost).toBe(2000 + (50000 - 4500));
    expect(result.newMoney).toBe(50000 - 4500);
    expect(result.savings).toBe(result.retail - result.totalCost);

    const onlyBuyback = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [buyback],
      targets: [{ id: "one", targetId: "target" }],
      goal: "total",
    });
    expect(onlyBuyback.chains[0]?.hullEstimated).toBe(true);
    expect(onlyBuyback.chains[0]?.hullCost).toBe(40000);
    expect(onlyBuyback.credit).toBe(40000);
    expect(onlyBuyback.totalCost).toBe(50000);
    expect(onlyBuyback.newMoney).toBe(10000);
    expect(onlyBuyback.chains[0]?.hullCost).not.toBe(0);

    const freshStarter = planFleet({
      ships,
      warbonds: [{ shipId: "target", price: 6000, label: "Warbond", skuId: "wb" }],
      custom: [],
      owned: [],
      pledges: [buyback],
      targets: [{ id: "one", targetId: "target" }],
      goal: "total",
    });
    expect(freshStarter.chains[0]?.startSource).toBe("catalog");
    expect(freshStarter.chains[0]?.startId).toBe("aurora");
    expect(freshStarter.totalCost).toBe(6000);
  });

  it("estimates an unpriced buy-back CCU from the catalog gap instead of $0", () => {
    const ownedHull = pledge("owned-mid", "mid", "Cutlass", { value: 5000, priceStatus: "known" });
    const buybackHull = pledge("back-low", "low", "Cutter", { inBuyback: true, value: null, priceStatus: "unknown" });
    const buybackCcu: OwnedCcu = {
      id: "bb-ccu",
      fromId: "low",
      toId: "high",
      paid: 0,
      origin: "hangar",
      inBuyback: true,
      unpriced: true,
      label: "Cutter to Corsair",
    };
    const result = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [buybackCcu],
      pledges: [buybackHull, ownedHull],
      targets: [{ id: "one", targetId: "high" }],
      goal: "total",
    });
    expect(result.chains[0]?.pledgeId).toBe("owned-mid");
    expect(result.credit).toBe(0);
    expect(result.totalCost).toBe(5000 + (20000 - 16000));

    const only = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [buybackCcu],
      pledges: [buybackHull],
      targets: [{ id: "one", targetId: "high" }],
      goal: "total",
    });
    expect(only.chains[0]?.steps[0]).toMatchObject({ kind: "buyback", cost: 10000 });
    expect(only.chains[0]?.hullCost).toBe(10000);
    expect(only.credit).toBe(20000);
    expect(only.totalCost).toBe(20000);
    expect(only.newMoney).toBe(0);
  });

  it("counts hangar melt, a pack share, and a real $0 reward in the fleet total", () => {
    const standalone = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [pledge("hull", "aurora", "Aurora", { value: 4500, priceStatus: "known" })],
      targets: [{ id: "one", targetId: "low" }],
      goal: "new-money",
    });
    expect(standalone.totalCost).toBe(4500 + (10000 - 4500));
    expect(standalone.newMoney).toBe(10000 - 4500);
    expect(standalone.credit).toBe(0);
    expect(standalone.savingsPercent).toBe(0);

    const reward = planFleet({
      ships,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [pledge("reward", "aurora", "Referral Bonus", { value: 0, priceStatus: "known" })],
      targets: [{ id: "one", targetId: "low" }],
      goal: "total",
    });
    expect(reward.chains[0]?.hullCost).toBe(0);
    expect(reward.totalCost).toBe(10000 - 4500);
    expect(reward.newMoney).toBe(10000 - 4500);

    const packShips = [ship("a", "Aurora", 3000), ship("b", "Avenger Titan", 6000), ship("c", "Cutlass Black", 20000)];
    const pack = planFleet({
      ships: packShips,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [
        pledge("pack-a", "a", "Aurora", { pledgeId: "pack", name: "Explorer Pack", value: 7000, priceStatus: "known", shipName: "Aurora" }),
        pledge("pack-b", "b", "Avenger Titan", {
          pledgeId: "pack",
          name: "Explorer Pack",
          value: null,
          samePledge: true,
          priceStatus: "known",
          shipName: "Avenger Titan",
        }),
      ],
      targets: [{ id: "one", targetId: "c" }],
      goal: "total",
    });
    expect(pack.chains[0]?.hullCost).not.toBe(7000);
    expect(pack.chains[0]?.hullCost).toBe(4667);
    expect(pack.totalCost).toBe(4667 + (20000 - 6000));
    expect(pack.newMoney).toBe(20000 - 6000);
    expect(pack.savings).toBe(pack.retail - pack.totalCost);
  });
});

describe("hangar picker pack shares", () => {
  it("uses the Terrapin share of a $905 pack, not the whole melt", () => {
    const ships = [
      ship("carrack", "Carrack Expedition with Pisces Expedition", 64500),
      ship("terrapin", "Terrapin", 22000),
      ship("nomad", "Nomad", 8000),
      ship("gladiator", "Gladiator", 16500),
      ship("corsair", "Corsair", 25000),
    ];
    const pledges = ships.map((item, index) =>
      pledge(item.id, item.id, item.name, {
        pledgeId: "pack-905",
        name: "Exploration Pack",
        shipName: item.name,
        value: index === 0 ? 90500 : null,
        samePledge: index > 0,
        priceStatus: "known",
        multiShip: true,
      }),
    );
    const costs = planningCosts(pledges, ships);
    const terrapin = costs.get("terrapin");
    if (!terrapin) throw new Error("missing Terrapin share");
    expect(terrapin).toMatchObject({ cost: 14640, pack: true, estimated: false });
    expect(formatPlanningPrice(terrapin)).toBe("~$146.40");
    expect(formatPlanningPrice(terrapin)).not.toContain("905");
    const shares = ships.map((item) => costs.get(item.id)?.cost ?? 0);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBe(90500);

    const chain = planUpgrade({
      ships: [...ships, ship("target", "Polaris", 75000)],
      warbonds: [],
      custom: [],
      owned: [],
      pledges,
      targetId: "target",
      startId: "terrapin",
      pledgeId: "terrapin",
      ownedAsZero: false,
      goal: "total",
      useBuybacks: false,
    });
    expect(chain.best?.hullCost).toBe(14640);
    expect(chain.best?.totalCost).toBe(14640 + (75000 - 22000));
    expect(chain.best?.newMoney).toBe(75000 - 22000);
  });
});
