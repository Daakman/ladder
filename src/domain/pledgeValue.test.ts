import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { importHangar } from "./transfer";
import { sumPledgeValues } from "./pledgeValue";
import type { ParsedHangar } from "../hangar/parseHangar";

describe("pledge value", () => {
  it("counts a pack once for the planner, even when every hull repeats the price", () => {
    const hangar = {
      pledges: [
        { id: "a#1", pledgeId: "a", name: "Starter pack", shipName: "Aurora Mk I MR", value: 8000, inBuyback: false, buybackEligible: true, upgraded: false, insurance: "LTI", giftable: false, warbond: false },
        { id: "a#2", pledgeId: "a", name: "Starter pack", shipName: "Cutter", value: 8000, inBuyback: false, buybackEligible: true, upgraded: false, insurance: "LTI", giftable: false, warbond: false },
        { id: "b", pledgeId: "b", name: "Cutter", shipName: "Cutter", value: 4500, inBuyback: false, buybackEligible: true, upgraded: false, insurance: null, giftable: false, warbond: false },
      ],
      upgrades: [],
    } as unknown as ParsedHangar;
    const imported = importHangar(hangar, bundledCatalog.ships);
    expect(imported.pledges).toHaveLength(3);
    expect(imported.pledges.filter((pledge) => pledge.value !== null).map((pledge) => pledge.value).sort()).toEqual([4500, 8000]);
    expect(sumPledgeValues(imported.pledges)).toBe(12500);
    expect(imported.pledges.reduce((sum, pledge) => sum + (pledge.value ?? 0), 0)).toBe(12500);
  });
});
