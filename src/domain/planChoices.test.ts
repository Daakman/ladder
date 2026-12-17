import { describe, expect, it } from "vitest";
import { shipsPricedAbove, startFloor, usablePledges } from "./planChoices";
import type { HangarPledge, Ship } from "./types";

function ship(id: string, dollars: number): Ship {
  return { id, name: id, manufacturer: "", focus: null, status: null, price: dollars * 100 };
}

function pledge(id: string, shipId: string, inBuyback = false): HangarPledge {
  return { id, name: id, shipId, shipName: shipId, inBuyback, buybackEligible: true, upgraded: false, value: null };
}

const ships = [ship("cheap", 20), ship("mid", 40), ship("high", 80)];

describe("plan dropdowns", () => {
  it("lists hangar pledges, hiding buy-backs until they are included", () => {
    const pledges = [pledge("owned", "cheap"), pledge("back", "mid", true)];
    expect(usablePledges(pledges, false).map((item) => item.id)).toEqual(["owned"]);
    expect(usablePledges(pledges, true).map((item) => item.id)).toEqual(["owned", "back"]);
    const ineligible = { ...pledge("f8", ""), shipName: "F8C Lightning", ccuEligible: false as const };
    expect(usablePledges([...pledges, ineligible], true).map((item) => item.id)).toEqual(["owned", "back"]);
  });

  it("offers only catalog ships priced above the start", () => {
    expect(shipsPricedAbove(ships, 4000).map((item) => item.id)).toEqual(["high"]);
    expect(shipsPricedAbove(ships, null)).toEqual([]);
    expect(startFloor("mid", [], ships, false)).toBe(4000);
    expect(startFloor(null, [pledge("a", "high"), pledge("b", "cheap")], ships, false)).toBe(2000);
  });
});
