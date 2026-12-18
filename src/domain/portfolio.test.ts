import { describe, expect, it } from "vitest";
import { suggestNextChains } from "./portfolio";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

function ship(id: string, price: number): Ship {
  return { id, name: id, manufacturer: "Test", focus: null, status: "Flyable", price };
}

function pledge(id: string, shipId: string): HangarPledge {
  return {
    id,
    name: id,
    shipId,
    shipName: shipId,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: 10000,
    priceStatus: "known",
  };
}

describe("portfolio suggestions", () => {
  const ships = [ship("A", 10000), ship("B", 16000), ship("C", 20000), ship("D", 28000)];
  const owned: OwnedCcu[] = [{ id: "ab", fromId: "A", toId: "B", paid: 1000, origin: "hangar", inBuyback: false, label: "Owned" }];

  it("sums owned CCU savings and ranks reachable targets", () => {
    const result = suggestNextChains({ ships, pledges: [pledge("hull", "A")], owned });
    expect(result.ownedSavings).toBe(5000);
    expect(result.chains.length).toBeGreaterThan(0);
    expect(result.chains.length).toBeLessThanOrEqual(3);
    expect(result.chains.every((chain) => chain.savings > 0)).toBe(true);
    expect(result.chains[0]?.savings).toBeGreaterThanOrEqual(result.chains.at(-1)?.savings ?? 0);
    expect(result.chains.map((chain) => chain.targetId)).toContain("B");
  });

  it("stays empty when the hangar has no owned CCU to apply", () => {
    expect(suggestNextChains({ ships, pledges: [pledge("hull", "A")], owned: [] })).toEqual({ ownedSavings: 0, chains: [] });
  });
});
