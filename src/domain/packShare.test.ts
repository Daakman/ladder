import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { hangarRows, pledgeValueLabel, pledgeValueTotal, savingsLabel, sortHangarRows } from "../hangar/hangarView";
import { usablePledges } from "./planChoices";
import { allocateCents } from "./packShare";
import { referenceStandalonePrice } from "./referencePrices";
import type { HangarPledge } from "./types";

function ship(name: string) {
  const found = bundledCatalog.ships.find((item) => item.name === name);
  if (!found) throw new Error(name);
  return found;
}

function hull(id: string, pledgeId: string, name: string, value: number | null, extra: Partial<HangarPledge> = {}): HangarPledge {
  const found = ship(name);
  return {
    id,
    pledgeId,
    name: "Packs - Hauler",
    shipId: found.id,
    shipName: found.name,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value,
    multiShip: true,
    samePledge: value === null,
    ...extra,
  };
}

describe("pack ship costs", () => {
  it("splits a discounted pack by catalog value and reconciles every cent", () => {
    const aurora = ship("Aurora Mk I MR");
    const titan = ship("Avenger Titan");
    expect(aurora.price).toBe(3000);
    expect(titan.price).toBe(6000);
    const pledges = [
      hull("p#1", "p", aurora.name, 7000),
      hull("p#2", "p", titan.name, null),
    ];
    const rows = hangarRows(pledges, [], bundledCatalog.ships);
    expect(rows.map((row) => row.value)).toEqual([2333, 4667]);
    expect(rows.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(7000);
    expect(pledgeValueTotal(pledges)).toBe(7000);
    expect(rows.map((row) => pledgeValueLabel(row))).toEqual(["~$23.33", "~$46.67"]);
    expect(rows[0]?.packNote).toBe("Estimated share of $70 pack (22% pack savings)");
    expect(rows[0]?.ccuValue).toBe(3000);
    expect(rows[1]?.ccuValue).toBe(6000);
    expect(rows.map((row) => row.savings)).toEqual([22, 22]);
  });

  it("keeps an applied warbond upgrade on that ship, and falls back when the log has no price", () => {
    const titan = ship("Avenger Titan");
    const cutlass = ship("Cutlass Black");
    const withLog = [
      hull("u#1", "u", titan.name, 10000, {
        upgraded: true,
        appliedUpgrades: [{ fromShip: "Aurora MR", toShip: "Avenger Titan", paid: 1500 }],
      }),
      hull("u#2", "u", cutlass.name, null),
    ];
    const logged = hangarRows(withLog, [], bundledCatalog.ships);
    expect(logged.map((row) => row.value)).toEqual([2903, 7097]);
    expect(logged.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(10000);
    expect(logged[0]?.packBasis).toBe("upgrade-log");
    expect(logged[1]?.packBasis).toBe("catalog");
    expect(logged[0]?.packNote).toContain("Avenger Titan keeps $15 from Aurora Mk I MR");
    expect(logged[0]?.ccuValue).toBe(titan.price);

    const fallback = hangarRows(
      [
        hull("f#1", "f", titan.name, 10000, { upgraded: true }),
        hull("f#2", "f", cutlass.name, null),
      ],
      [],
      bundledCatalog.ships,
    );
    expect(fallback.map((row) => row.value)).toEqual([3529, 6471]);
    expect(fallback[0]?.value ?? 0).toBeGreaterThan(logged[0]?.value ?? 0);
    expect(fallback.every((row) => row.packBasis === "catalog")).toBe(true);
  });

  it("attributes a whole starter pack when the package costs more than the hull", () => {
    const aurora = ship("Aurora Mk I MR");
    const rows = hangarRows(
      [
        {
          id: "starter",
          pledgeId: "starter",
          name: "Package - Starter Pack",
          shipId: aurora.id,
          shipName: aurora.name,
          inBuyback: false,
          buybackEligible: true,
          upgraded: false,
          value: 4500,
        },
      ],
      [],
      bundledCatalog.ships,
    );
    expect(pledgeValueLabel(rows[0]!)).toBe("~$45");
    expect(rows[0]?.ccuValue).toBe(3000);
    expect(rows[0]?.savings).toBe(-50);
    expect(savingsLabel(rows[0]!)).toBe("-50%");
    expect(rows[0]?.packNote).toBe("Full starter pack cost ($45 for $30 hull)");
    const standalone = hangarRows(
      [
        {
          id: "own",
          pledgeId: "own",
          name: "Standalone Ships - Aurora Mk I MR",
          shipId: aurora.id,
          shipName: aurora.name,
          inBuyback: false,
          buybackEligible: true,
          upgraded: false,
          value: 3000,
        },
      ],
      [],
      bundledCatalog.ships,
    );
    expect(pledgeValueLabel(standalone[0]!)).toBe("$30");
    expect(standalone[0]?.packEstimate).toBe(false);
  });

  it("leaves a promotional $0 pack at $0 and an unpriced pack unknown", () => {
    const aurora = ship("Aurora Mk I MR");
    const titan = ship("Avenger Titan");
    const free = hangarRows(
      [hull("z#1", "z", aurora.name, 0, { name: "Packs - Reward" }), hull("z#2", "z", titan.name, null, { name: "Packs - Reward" })],
      [],
      bundledCatalog.ships,
    );
    expect(free.map((row) => row.value)).toEqual([0, 0]);
    expect(free.map((row) => pledgeValueLabel(row))).toEqual(["$0", "$0"]);
    expect(free.every((row) => row.packEstimate === false)).toBe(true);
    expect(pledgeValueTotal([hull("z#1", "z", aurora.name, 0), hull("z#2", "z", titan.name, null)])).toBe(0);

    const unknown = hangarRows(
      [hull("n#1", "n", aurora.name, null), hull("n#2", "n", titan.name, null)],
      [],
      bundledCatalog.ships,
    );
    expect(unknown.map((row) => pledgeValueLabel(row))).toEqual(["—", "—"]);
  });

  it("sorts allocated pledge value, catalog value, and negative savings", () => {
    const aurora = ship("Aurora Mk I MR");
    const titan = ship("Avenger Titan");
    const rows = hangarRows(
      [
        {
          id: "starter",
          pledgeId: "starter",
          name: "Package - Starter Pack",
          shipId: aurora.id,
          shipName: aurora.name,
          inBuyback: false,
          buybackEligible: true,
          upgraded: false,
          value: 4500,
        },
        hull("p#1", "p", aurora.name, 7000, { id: "duo-a" }),
        hull("p#2", "p", titan.name, null, { id: "duo-t" }),
      ],
      [],
      bundledCatalog.ships,
    );
    const shipsOnly = rows.filter((row) => row.kind === "ship");
    expect(shipsOnly.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(4500 + 7000);
    expect(sortHangarRows(shipsOnly, "value", "asc").map((row) => row.value)).toEqual([2333, 4500, 4667]);
    expect(sortHangarRows(shipsOnly, "ccu", "desc").map((row) => row.ccuValue)).toEqual([6000, 3000, 3000]);
    expect(sortHangarRows(shipsOnly, "savings", "asc").map((row) => row.savings)).toEqual([-50, 22, 22]);
  });

  it("gives the Carrack expedition pack ship its standalone share, not a penny", () => {
    expect(referenceStandalonePrice("  carrack   expedition with pisces expedition ")).toBe(64500);
    const names = ["Carrack Expedition with Pisces Expedition", "Terrapin", "Nomad", "Gladiator", "Corsair"] as const;
    const pledges: HangarPledge[] = names.map((name, index) => {
      const found = bundledCatalog.ships.find((item) => item.name === name);
      return {
        id: `fleet-${index}`,
        pledgeId: "fleet",
        name: "Packs - Expedition Set",
        shipId: found?.id ?? "",
        shipName: name,
        inBuyback: false,
        buybackEligible: true,
        upgraded: false,
        value: index === 0 ? 90500 : null,
        samePledge: index !== 0,
        multiShip: true,
        ccuEligible: found ? undefined : false,
      };
    });
    const rows = hangarRows(pledges, [], bundledCatalog.ships);
    expect(rows.map((row) => row.value)).toEqual([42921, 14640, 5323, 10980, 16636]);
    expect(rows.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(90500);
    expect(pledgeValueTotal(pledges)).toBe(90500);
    expect(pledgeValueLabel(rows[0]!)).toBe("~$429.21");
    expect(rows[0]?.value ?? 0).toBeGreaterThan(40000);
    expect(rows[0]?.ccuValue).toBe(64500);
    expect(rows[0]?.savings).toBe(33);
    expect(rows[0]?.tags).toContain("Not CCU-eligible");
    expect(rows[0]?.packBasis).toBe("reference");
    expect(rows[0]?.packNote).toContain("$645 standalone price");
    expect(usablePledges(pledges, false).some((pledge) => pledge.shipName.startsWith("Carrack"))).toBe(false);
  });

  it("gives an unknown hull the average share instead of $0.01", () => {
    const aurora = ship("Aurora Mk I MR");
    const rows = hangarRows(
      [
        hull("k#1", "k", aurora.name, 6000),
        {
          id: "k#2",
          pledgeId: "k",
          name: "Packs - Hauler",
          shipId: "",
          shipName: "Mystery Hull",
          inBuyback: false,
          buybackEligible: true,
          upgraded: false,
          value: null,
          samePledge: true,
          multiShip: true,
          ccuEligible: false,
        },
      ],
      [],
      bundledCatalog.ships,
    );
    expect(rows.map((row) => row.value)).toEqual([3000, 3000]);
    expect(rows.map((row) => pledgeValueLabel(row))).toEqual(["~$30", "~$30"]);
    expect(rows[1]?.ccuValue).toBeNull();
    expect(rows[1]?.savings).toBeNull();
    expect(savingsLabel(rows[1]!)).toBe("—");
    expect(rows[1]?.packBasis).toBe("fallback");
    expect(rows.every((row) => (row.value ?? 0) !== 1)).toBe(true);
  });

  it("gives every cent of an awkward split back to the pack", () => {
    expect(allocateCents(100, [1, 1, 1]).reduce((sum, share) => sum + share, 0)).toBe(100);
    expect(allocateCents(100, [1, 1, 1]).every((share) => share > 0)).toBe(true);
    expect(allocateCents(0, [3000, 6000])).toEqual([0, 0]);
  });
});
