import { describe, expect, it } from "vitest";
import { planUpgrade } from "./applyPlan";
import type { HangarPledge, OwnedCcu, Ship, WarbondEdition } from "./types";

function ship(id: string, dollars: number): Ship {
  return { id, name: id, manufacturer: "", focus: null, status: null, price: dollars * 100 };
}

function pledge(id: string, shipId: string): HangarPledge {
  return {
    id,
    name: `Pledge ${id}`,
    shipId,
    shipName: shipId,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: null,
  };
}

const ships = [ship("S", 100), ship("M", 200), ship("Q", 180), ship("T", 300)];

describe("apply plan", () => {
  it("assigns a shared owned CCU to the pledge that needs the least new money", () => {
    const owned: OwnedCcu[] = [
      { id: "c1", fromId: "M", toId: "T", paid: 4000, origin: "hangar", inBuyback: false, label: "M to T" },
    ];
    const result = planUpgrade({
      ships,
      warbonds: [],
      custom: [],
      owned,
      pledges: [pledge("from-s", "S"), pledge("from-m", "M")],
      targetId: "T",
      startId: null,
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.best?.pledge?.id).toBe("from-m");
    expect(result.best?.total).toBe(0);
    expect(result.best?.steps).toHaveLength(1);
    expect(result.best?.steps[0]).toMatchObject({ buy: false, ownedId: "c1", fromId: "M", toId: "T" });
  });

  it("lists buys and owned applies in the order the pledge changes", () => {
    const fleet = [ship("A", 30), ship("B", 50), ship("C", 100), ship("D", 150)];
    const owned: OwnedCcu[] = [
      { id: "mid", fromId: "B", toId: "C", paid: 1000, origin: "hangar", inBuyback: false, label: "B to C" },
    ];
    const result = planUpgrade({
      ships: fleet,
      warbonds: [],
      custom: [],
      owned,
      pledges: [pledge("p", "A")],
      targetId: "D",
      startId: "A",
      ownedAsZero: true,
      useBuybacks: false,
    });
    const plan = result.best;
    expect(plan?.total).toBe(7000);
    expect(plan?.direct).toBe(12000);
    expect(plan?.savings).toBe((plan?.direct ?? 0) - (plan?.totalCost ?? 0));
    expect(plan?.steps.map((step) => step.buy)).toEqual([true, false, true]);
    expect(plan?.steps.map((step) => [step.fromId, step.toId])).toEqual([
      ["A", "B"],
      ["B", "C"],
      ["C", "D"],
    ]);
    expect(plan?.pledge?.id).toBe("p");
  });

  it("keeps the owned CCU when a larger single discount still costs more", () => {
    const fleet = [ship("S", 100), ship("M", 200), ship("Q", 250), ship("T", 300)];
    const warbonds: WarbondEdition[] = [
      { shipId: "M", price: 15000, label: "Warbond Edition", skuId: "m" },
      { shipId: "Q", price: 12000, label: "Warbond Edition", skuId: "q" },
    ];
    const owned: OwnedCcu[] = [
      { id: "finish", fromId: "M", toId: "T", paid: 0, origin: "manual", inBuyback: false, label: "M to T" },
    ];
    const result = planUpgrade({
      ships: fleet,
      warbonds,
      custom: [],
      owned,
      pledges: [pledge("start", "S")],
      targetId: "T",
      startId: "S",
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.best?.total).toBe(5000);
    expect(result.best?.steps.map((step) => [step.fromId, step.toId, step.kind])).toEqual([
      ["S", "M", "warbond"],
      ["M", "T", "owned"],
    ]);
  });

  it("leaves a buy-back CCU out until buy-backs are included, then charges its reclaim price", () => {
    const owned: OwnedCcu[] = [
      { id: "bb", fromId: "S", toId: "T", paid: 4000, origin: "hangar", inBuyback: true, label: "S to T" },
    ];
    const input = {
      ships,
      warbonds: [],
      custom: [],
      owned,
      pledges: [pledge("from-s", "S")],
      targetId: "T",
      startId: "S",
      ownedAsZero: true,
    };
    const hidden = planUpgrade({ ...input, useBuybacks: false });
    expect(hidden.best?.steps.every((step) => step.kind === "standard")).toBe(true);
    expect(hidden.best?.total).toBe(20000);
    const shown = planUpgrade({ ...input, useBuybacks: true });
    expect(shown.best?.total).toBe(4000);
    expect(shown.best?.steps[0]).toMatchObject({ kind: "buyback", cost: 4000, buy: true, ownedId: "bb" });
  });

  it("applies the chain to the pledge the owner picked", () => {
    const result = planUpgrade({
      ships,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [pledge("first", "S"), pledge("second", "S")],
      targetId: "T",
      startId: "S",
      pledgeId: "second",
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.best?.pledge?.id).toBe("second");
    expect(result.best?.startId).toBe("S");
  });

  it("has no plan when the target ship costs the same or less", () => {
    const result = planUpgrade({
      ships,
      warbonds: [],
      custom: [],
      owned: [],
      pledges: [],
      targetId: "S",
      startId: "T",
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.best).toBeNull();
    expect(result.note).toMatch(/higher pledge price/);
  });

  it("leaves an unpriced buy-back CCU out until store estimates are on or a price is entered", () => {
    const estimated: OwnedCcu = {
      id: "bb",
      fromId: "S",
      toId: "T",
      paid: 15000,
      origin: "hangar",
      inBuyback: true,
      label: "S to T",
      estimated: true,
      estimate: 15000,
    };
    const input = {
      ships,
      warbonds: [],
      custom: [],
      owned: [estimated],
      pledges: [pledge("from-s", "S")],
      targetId: "T",
      startId: "S",
      ownedAsZero: true,
      useBuybacks: true,
    };
    const hidden = planUpgrade({ ...input, useEstimates: false });
    expect(hidden.best?.steps.every((step) => step.kind === "standard")).toBe(true);
    expect(hidden.best?.total).toBe(20000);
    const shown = planUpgrade({ ...input, useEstimates: true });
    expect(shown.best?.total).toBe(15000);
    expect(shown.best?.steps[0]?.label).toBe("store estimate (not your paid price)");
    const tied = planUpgrade({
      ...input,
      owned: [{ ...estimated, paid: 20000, estimate: 20000 }],
      useEstimates: true,
    });
    expect(tied.best?.steps[0]).toMatchObject({ kind: "buyback", cost: 20000, label: "store estimate (not your paid price)" });
    const priced = planUpgrade({
      ...input,
      owned: [{ ...estimated, estimated: false, paid: 2500 }],
      useEstimates: false,
    });
    expect(priced.best?.total).toBe(2500);
    expect(priced.best?.steps[0]).toMatchObject({ kind: "buyback", cost: 2500 });
  });

  it("spends nothing new on an owned CCU whose target is now cheaper", () => {
    const fleet = [ship("A", 100), ship("B", 40), ship("C", 200)];
    const owned: OwnedCcu[] = [
      { id: "down", fromId: "A", toId: "B", paid: 3500, origin: "hangar", inBuyback: false, label: "A to B" },
    ];
    const warbonds: WarbondEdition[] = [{ shipId: "C", price: 5000, label: "Warbond Edition", skuId: "c" }];
    const result = planUpgrade({
      ships: fleet,
      warbonds,
      custom: [],
      owned,
      pledges: [pledge("hull", "A")],
      targetId: "C",
      startId: "A",
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.best?.total).toBe(1000);
    expect(result.best?.steps.map((step) => step.kind)).toEqual(["owned", "warbond"]);
    expect(result.best?.steps[0]).toMatchObject({ ownedId: "down", cost: 0 });
    const visited = ["A", ...(result.best?.steps.map((step) => step.toId) ?? [])];
    expect(new Set(visited).size).toBe(visited.length);
  });

  it("breaks a new-money tie toward the lower total cost, then an active hangar", () => {
    const fleet = [ship("P", 300), ship("H", 800), ship("T", 1000)];
    const owned: OwnedCcu[] = [
      { id: "p-t", fromId: "P", toId: "T", paid: 5000, origin: "hangar", inBuyback: false, label: "P to T" },
      { id: "h-t", fromId: "H", toId: "T", paid: 5000, origin: "hangar", inBuyback: false, label: "H to T" },
    ];
    const shared = { ships: fleet, warbonds: [], custom: [], owned, targetId: "T", startId: null, ownedAsZero: true, goal: "new-money" as const };
    const perseus = pledge("z-perseus", "P");
    perseus.value = 30000;
    const expensive = pledge("a-hull", "H");
    expensive.value = 80000;
    const chosen = planUpgrade({ ...shared, pledges: [perseus, expensive], useBuybacks: false });
    const hull = planUpgrade({ ...shared, pledges: [expensive], pledgeId: "a-hull", startId: "H", useBuybacks: false });
    expect(chosen.best?.newMoney).toBe(hull.best?.newMoney);
    expect(chosen.best?.pledge?.id).toBe("z-perseus");
    expect(chosen.best?.totalCost).toBeLessThan(hull.best?.totalCost ?? 0);

    const buyback = pledge("a-bb", "P");
    buyback.inBuyback = true;
    buyback.value = 30000;
    const hangar = pledge("z-hangar", "P");
    hangar.value = 30000;
    const tied = planUpgrade({
      ...shared,
      owned: [owned[0] as OwnedCcu],
      pledges: [hangar, buyback],
      useBuybacks: true,
    });
    expect(tied.best?.newMoney).toBe(chosen.best?.newMoney);
    expect(tied.best?.startSource).toBe("hangar");
    expect(tied.best?.pledge?.id).toBe("z-hangar");
  });

  it("drops a buy-back start and the previous target from other routes", () => {
    const fleet = [ship("Nox", 45), ship("Paladin", 350), ship("Galaxy", 400), ship("Pioneer", 900)];
    const nox = pledge("nox", "Nox");
    nox.value = 4500;
    const galaxy = pledge("galaxy", "Galaxy");
    galaxy.inBuyback = true;
    galaxy.value = 40000;
    const shared = {
      ships: fleet,
      warbonds: [],
      custom: [],
      owned: [] as OwnedCcu[],
      pledges: [nox, galaxy],
      ownedAsZero: true,
      goal: "new-money" as const,
    };
    const first = planUpgrade({ ...shared, targetId: "Paladin", startId: null, useBuybacks: true });
    expect(first.best?.targetName).toBe("Paladin");
    const bought = planUpgrade({ ...shared, targetId: "Pioneer", startId: "Galaxy", pledgeId: "galaxy", useBuybacks: true });
    expect(bought.best?.startName).toBe("Galaxy");
    expect(bought.best?.startSource).toBe("buy-back");
    const current = planUpgrade({ ...shared, targetId: "Pioneer", startId: "Galaxy", pledgeId: "galaxy", useBuybacks: false });
    expect(current.best?.startName).toBe("Nox");
    expect(current.best?.startSource).toBe("hangar");
    expect(current.best?.targetName).toBe("Pioneer");
    expect(current.best?.savings).toBe((current.best?.direct ?? 0) - (current.best?.totalCost ?? 0));
    for (const alt of current.alternatives) {
      expect(alt.startId).toBe(current.best?.startId);
      expect(alt.targetId).toBe("Pioneer");
      expect(alt.steps[0]?.fromId).toBe("Nox");
      expect(alt.steps[alt.steps.length - 1]?.toId).toBe("Pioneer");
      expect(alt.startSource).not.toBe("buy-back");
      expect(alt.steps.some((step) => step.kind === "buyback")).toBe(false);
      expect(alt.targetName).not.toBe("Paladin");
    }
  });
});
