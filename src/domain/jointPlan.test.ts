import { describe, expect, it } from "vitest";
import { planJoint } from "./jointPlan";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

function ship(id: string, price: number): Ship {
  return { id, name: id, manufacturer: "Test", focus: null, status: null, price };
}

function pledge(id: string, shipId: string): HangarPledge {
  return { id, pledgeId: id, name: id, shipId, shipName: shipId, inBuyback: false, buybackEligible: true, upgraded: false, value: null };
}

function owned(id: string, fromId: string, toId: string): OwnedCcu {
  return { id, fromId, toId, paid: 100, origin: "hangar", inBuyback: false, label: id };
}

const ships = [ship("A", 1000), ship("B", 1000), ship("M", 5000), ship("T1", 10000), ship("T2", 10000)];

describe("joint hangar plan", () => {
  it("uses one owned copy and one hull in only one chain", () => {
    const result = planJoint({
      ships,
      warbonds: [],
      custom: [],
      owned: [owned("only", "A", "M")],
      pledges: [pledge("p1", "A")],
      targets: [
        { id: "one", targetId: "T1", startId: null, pledgeId: null },
        { id: "two", targetId: "T2", startId: null, pledgeId: null },
      ],
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.chains).toHaveLength(1);
    expect(result.missed).toHaveLength(1);
    expect(result.chains[0].plan.steps.some((step) => step.ownedId === "only")).toBe(true);
    expect(result.method).toContain("repair pass");
  });

  it("lets two copies of the same hop be used in two chains", () => {
    const result = planJoint({
      ships,
      warbonds: [],
      custom: [],
      owned: [owned("c1", "A", "M"), owned("c2", "B", "M")],
      pledges: [pledge("p1", "A"), pledge("p2", "B")],
      targets: [
        { id: "one", targetId: "T1", startId: "A", pledgeId: "p1" },
        { id: "two", targetId: "T2", startId: "B", pledgeId: "p2" },
      ],
      ownedAsZero: true,
      useBuybacks: false,
    });
    const used = result.chains.flatMap((chain) => chain.plan.steps.map((step) => step.ownedId).filter(Boolean));
    expect(result.chains).toHaveLength(2);
    expect(new Set(used)).toEqual(new Set(["c1", "c2"]));
  });

  it("gives the scarce CCU to the chain that reduces total spend", () => {
    const wide = [ship("A", 1000), ship("M", 8000), ship("T1", 10000), ship("T2", 10000)];
    const result = planJoint({
      ships: wide,
      warbonds: [{ shipId: "T2", price: 4000, label: "Warbond Edition", skuId: "t2" }],
      custom: [],
      owned: [owned("scarce", "A", "M")],
      pledges: [pledge("needs", "A"), pledge("fallback", "A")],
      targets: [
        { id: "fallback", targetId: "T2", startId: "A", pledgeId: "fallback" },
        { id: "needs-it", targetId: "T1", startId: "A", pledgeId: "needs" },
      ],
      ownedAsZero: true,
      useBuybacks: false,
    });
    const needy = result.chains.find((chain) => chain.request.id === "needs-it");
    const other = result.chains.find((chain) => chain.request.id === "fallback");
    expect(needy?.plan.steps.some((step) => step.ownedId === "scarce")).toBe(true);
    expect(other?.plan.steps.some((step) => step.kind === "warbond")).toBe(true);
    expect(other?.plan.steps.some((step) => step.ownedId === "scarce")).toBe(false);
    expect(result.spend).toBe(5000);
  });

  it("uses a price-shifted owned CCU once and does not cycle", () => {
    const fleet = [ship("A", 8000), ship("B", 4000), ship("T", 10000), ship("U", 12000)];
    const ineligible = { ...pledge("nope", ""), shipName: "F8C Lightning", ccuEligible: false as const };
    const result = planJoint({
      ships: fleet,
      warbonds: [{ shipId: "T", price: 5000, label: "Warbond Edition", skuId: "t" }],
      custom: [],
      owned: [owned("down", "A", "B"), owned("back", "B", "A")],
      pledges: [pledge("p", "A"), pledge("other", "B"), ineligible],
      targets: [
        { id: "t", targetId: "T", startId: "A", pledgeId: "p" },
        { id: "u", targetId: "U", startId: "B", pledgeId: "other" },
      ],
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(result.chains).toHaveLength(2);
    expect(result.spend).toBe(4000);
    const toT = result.chains.find((chain) => chain.request.id === "t");
    const toU = result.chains.find((chain) => chain.request.id === "u");
    expect(toT?.plan.total).toBe(1000);
    expect(toT?.plan.steps.map((step) => step.ownedId).filter(Boolean)).toEqual(["down"]);
    expect(toU?.plan.total).toBe(3000);
    expect(toU?.plan.steps.some((step) => step.ownedId)).toBe(false);
    expect(result.chains.every((chain) => chain.plan.pledge?.id !== "nope")).toBe(true);
    for (const chain of result.chains) {
      const visited = [chain.plan.startId, ...chain.plan.steps.map((step) => step.toId)];
      expect(new Set(visited).size).toBe(visited.length);
    }
  });
});
