import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { importHangar } from "../domain/transfer";
import { parseHangarHtml } from "./parseHangar";
import { categoryCounts, ccuValueLabel, countCcuBuybacks, countShipBuybacks, filterCcuRows, filterHangarRows, filterShipRows, hangarRows, pledgeValueLabel, pledgeValueTotal, savingsLabel, savingsPercent, sortHangarRows } from "./hangarView";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function importedFromFixtures() {
  const hangar = parseHangarHtml(readFileSync(join(root, "fixtures/rsi-pledges-native.html"), "utf8"));
  const buyback = parseHangarHtml(readFileSync(join(root, "fixtures/rsi-buyback-native.html"), "utf8"));
  return importHangar(
    {
      pledges: [...hangar.pledges.filter((item) => !item.inBuyback), ...buyback.pledges],
      upgrades: [...hangar.upgrades.filter((item) => !item.inBuyback), ...buyback.upgrades],
    },
    bundledCatalog.ships,
  );
}

describe("hangar panel rows", () => {
  const rows = hangarRows(importedFromFixtures().pledges, importedFromFixtures().owned, bundledCatalog.ships);

  it("splits the fixture hangar into ships, CCUs, and buy-backs", () => {
    const counts = categoryCounts(rows);
    expect(counts.ships).toBeGreaterThan(0);
    expect(counts.ccus).toBeGreaterThan(0);
    expect(counts.buybacks).toBeGreaterThan(0);
    expect(filterHangarRows(rows, "ships").every((row) => row.category === "ships")).toBe(true);
    expect(filterHangarRows(rows, "ccus").map((row) => row.name)).toContain("Aurora Mk I MR → Avenger Titan");
    expect(filterHangarRows(rows, "ccus").some((row) => row.name === "Cutlass Black → Freelancer" && row.priceShifted)).toBe(true);
    expect(filterHangarRows(rows, "buybacks").map((row) => row.name)).toContain("Prospector");
    expect(filterHangarRows(rows, "ships").map((row) => row.name)).toContain("Aurora Mk I MR");
    expect(filterHangarRows(rows, "ships").map((row) => row.name)).not.toContain("Prospector");
  });

  it("sorts by name and by value, leaving a missing value last", () => {
    const sample = [
      { id: "b", category: "ships" as const, name: "Bravo", pledge: "B", value: 500, estimated: false, tags: [] },
      { id: "a", category: "ships" as const, name: "Alpha", pledge: "A", value: null, estimated: false, tags: [] },
      { id: "c", category: "ships" as const, name: "Charlie", pledge: "C", value: 100, estimated: false, tags: [] },
    ];
    expect(sortHangarRows(sample, "name", "asc").map((row) => row.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(sortHangarRows(sample, "name", "desc").map((row) => row.name)).toEqual(["Charlie", "Bravo", "Alpha"]);
    expect(sortHangarRows(sample, "value", "asc").map((row) => row.name)).toEqual(["Charlie", "Bravo", "Alpha"]);
    expect(sortHangarRows(sample, "value", "desc").map((row) => row.name)).toEqual(["Bravo", "Charlie", "Alpha"]);
  });

  it("counts a pack value once per pledge", () => {
    const total = pledgeValueTotal([
      { id: "a#1", pledgeId: "a", name: "Pack", shipId: "1", shipName: "Aurora", inBuyback: false, buybackEligible: true, upgraded: false, value: 5100 },
      { id: "a#2", pledgeId: "a", name: "Pack", shipId: "2", shipName: "Pisces", inBuyback: false, buybackEligible: true, upgraded: false, value: 5100 },
      { id: "b", pledgeId: "b", name: "Cutter", shipId: "3", shipName: "Cutter", inBuyback: false, buybackEligible: true, upgraded: false, value: 4500 },
    ]);
    expect(total).toBe(9600);
    const rows = hangarRows(
      [
        { id: "a#1", pledgeId: "a", name: "Pack", shipId: "1", shipName: "Aurora", inBuyback: false, buybackEligible: true, upgraded: false, value: 5100 },
        { id: "a#2", pledgeId: "a", name: "Pack", shipId: "2", shipName: "Pisces", inBuyback: false, buybackEligible: true, upgraded: false, value: 5100 },
      ],
      [],
      [],
    );
    expect(rows.map((row) => row.value)).toEqual([2550, 2550]);
    expect(rows.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(5100);
    expect(rows.every((row) => row.packEstimate)).toBe(true);
    expect(pledgeValueLabel(rows[0]!)).toBe("~$25.50");
  });

  it("tags a price-shifted owned CCU and a ship the catalog does not list", () => {
    const fleet = [
      { id: "a", name: "A", manufacturer: "", focus: null, status: null, price: 5000 },
      { id: "b", name: "B", manufacturer: "", focus: null, status: null, price: 4000 },
    ];
    const rows = hangarRows(
      [
        {
          id: "f8",
          name: "F8C",
          shipId: "",
          shipName: "F8C Lightning",
          inBuyback: false,
          buybackEligible: null,
          upgraded: false,
          value: 30000,
          ccuEligible: false,
        },
      ],
      [{ id: "ccu", fromId: "a", toId: "b", paid: 1000, origin: "hangar", inBuyback: false, label: "A to B" }],
      fleet,
    );
    expect(rows[0]?.tags).toContain("Not CCU-eligible");
    expect(rows[1]?.tags).toContain("Price shifted");
    expect(rows[1]?.name).toBe("A → B");
    const ships = filterShipRows(rows, { buybacks: true, packs: true, query: "f8c" });
    expect(ships.map((row) => row.name)).toEqual(["F8C Lightning"]);
    expect(filterShipRows(rows, { buybacks: false, packs: true, query: "" }).some((row) => row.buyback)).toBe(false);
    const ccus = filterCcuRows(rows, { buyback: true, warbond: true, standard: true, priceShifted: true, query: "" });
    expect(ccus.map((row) => row.name)).toEqual(["A → B"]);
    expect(filterCcuRows(rows, { buyback: true, warbond: true, standard: true, priceShifted: false, query: "" })).toEqual([]);
  });

  it("hides buy-backs until the active-hangar filter includes them", () => {
    const activeShips = filterShipRows(rows, { buybacks: false, packs: true, query: "" });
    const withBuybacks = filterShipRows(rows, { buybacks: true, packs: true, query: "" });
    expect(activeShips.length).toBeGreaterThan(0);
    expect(activeShips.some((row) => row.buyback || row.category === "buybacks")).toBe(false);
    expect(withBuybacks.length).toBe(activeShips.length + countShipBuybacks(rows));
    const activeCcus = filterCcuRows(rows, { buyback: false, warbond: true, standard: true, priceShifted: true, query: "" });
    expect(activeCcus.length).toBeGreaterThan(0);
    expect(activeCcus.some((row) => row.buyback || row.category === "buybacks")).toBe(false);
    expect(filterCcuRows(rows, { buyback: true, warbond: true, standard: true, priceShifted: true, query: "" }).length).toBe(
      activeCcus.length + countCcuBuybacks(rows),
    );
  });

  it("computes pledge value, CCU value, and savings", () => {
    expect(savingsPercent(2500, 2500)).toBe(0);
    expect(savingsPercent(1000, 2500)).toBe(60);
    expect(savingsPercent(1000, 2000)).toBe(50);
    expect(savingsPercent(1500, 0)).toBeNull();
    expect(savingsPercent(1500, -1500)).toBeNull();
    expect(savingsPercent(null, 2500)).toBeNull();
    expect(savingsPercent(1000, null)).toBeNull();
    expect(savingsPercent(1000, Number.POSITIVE_INFINITY)).toBeNull();

    const fleet = [
      { id: "low", name: "Aurora", manufacturer: "", focus: null, status: null, price: 2500 },
      { id: "mid", name: "300i", manufacturer: "", focus: null, status: null, price: 5000 },
      { id: "std", name: "Avenger", manufacturer: "", focus: null, status: null, price: 5000 },
      { id: "up", name: "Cutlass", manufacturer: "", focus: null, status: null, price: 7000 },
      { id: "raft", name: "RAFT", manufacturer: "", focus: null, status: null, price: 19000 },
      { id: "vulture", name: "Vulture", manufacturer: "", focus: null, status: null, price: 17500 },
      { id: "flat", name: "Prospector", manufacturer: "", focus: null, status: null, price: 17500 },
    ];
    const owned = [
      { id: "even", fromId: "low", toId: "mid", paid: 2500, origin: "hangar" as const, inBuyback: false, label: "Standard" },
      { id: "bond", fromId: "low", toId: "mid", paid: 1000, origin: "hangar" as const, inBuyback: false, warbond: true, label: "Warbond" },
      { id: "rose", fromId: "std", toId: "up", paid: 1000, origin: "hangar" as const, inBuyback: false, label: "Standard" },
      { id: "down", fromId: "raft", toId: "vulture", paid: 1500, origin: "hangar" as const, inBuyback: false, label: "Owned" },
      { id: "zero", fromId: "flat", toId: "vulture", paid: 0, origin: "hangar" as const, inBuyback: false, label: "Owned" },
      { id: "blank", fromId: "low", toId: "mid", paid: 0, origin: "hangar" as const, inBuyback: true, unpriced: true, label: "Buy back" },
      { id: "guess", fromId: "low", toId: "mid", paid: 2500, origin: "hangar" as const, inBuyback: true, estimated: true, label: "Estimate" },
    ];
    const built = hangarRows([], owned, fleet);
    const byId = Object.fromEntries(built.map((row) => [row.id, row]));
    expect(byId["ccu-even"]).toMatchObject({ value: 2500, ccuValue: 2500, savings: 0 });
    expect(savingsLabel(byId["ccu-even"]!)).toBe("0%");
    expect(byId["ccu-bond"]).toMatchObject({ value: 1000, ccuValue: 2500, savings: 60 });
    expect(pledgeValueLabel(byId["ccu-bond"]!)).toBe("$10");
    expect(ccuValueLabel(byId["ccu-bond"]!)).toBe("$25");
    expect(byId["ccu-rose"]).toMatchObject({ value: 1000, ccuValue: 2000, savings: 50 });
    expect(byId["ccu-down"]).toMatchObject({ value: 1500, ccuValue: -1500, savings: null, priceShifted: true });
    expect(ccuValueLabel(byId["ccu-down"]!)).toBe("-$15");
    expect(savingsLabel(byId["ccu-down"]!)).toBe("—");
    expect(byId["ccu-zero"]).toMatchObject({ ccuValue: 0, savings: null, priceShifted: true });
    expect(ccuValueLabel(byId["ccu-zero"]!)).toBe("$0");
    expect(byId["ccu-blank"]).toMatchObject({ value: null, ccuValue: 2500, savings: null, buyback: true });
    expect(pledgeValueLabel(byId["ccu-blank"]!)).toBe("Unknown");
    expect(byId["ccu-guess"]).toMatchObject({ value: null, savings: null });
    expect(pledgeValueLabel(byId["ccu-guess"]!)).toBe("Unknown");

    const active = filterCcuRows(built, { buyback: false, warbond: true, standard: true, priceShifted: true, query: "" });
    expect(active.map((row) => row.id)).not.toContain("ccu-blank");
    expect(sortHangarRows(active, "savings", "desc").map((row) => row.savings)).toEqual([60, 50, 0, null, null]);
    expect(sortHangarRows(active, "ccu", "asc").map((row) => row.ccuValue)).toEqual([-1500, 0, 2000, 2500, 2500]);
    expect(sortHangarRows(active, "value", "asc").map((row) => row.value)).toEqual([0, 1000, 1000, 1500, 2500]);
  });

  it("shows a retail estimate, including $0, and hides it when estimates are off", () => {
    const ships = [
      { id: "from", name: "From", manufacturer: "", focus: null, status: null, price: 5000 },
      { id: "to", name: "To", manufacturer: "", focus: null, status: null, price: 8000 },
      { id: "down", name: "Down", manufacturer: "", focus: null, status: null, price: 1000 },
    ];
    const owned = [
      { id: "gap", fromId: "from", toId: "to", paid: 3000, origin: "hangar" as const, inBuyback: true, estimated: true, label: "Gap" },
      { id: "zero", fromId: "to", toId: "down", paid: 0, origin: "hangar" as const, inBuyback: true, estimated: true, label: "Zero" },
    ];
    const shown = hangarRows([], owned, ships, { useRetailEstimates: true });
    expect(pledgeValueLabel(shown.find((row) => row.id === "ccu-gap")!)).toBe("$30");
    expect(shown.find((row) => row.id === "ccu-gap")?.estimated).toBe(true);
    expect(pledgeValueLabel(shown.find((row) => row.id === "ccu-zero")!)).toBe("$0");
    expect(countCcuBuybacks(shown)).toBe(2);
    const hidden = hangarRows([], owned, ships, { useRetailEstimates: false });
    expect(pledgeValueLabel(hidden.find((row) => row.id === "ccu-gap")!)).toBe("Unknown");
    expect(hidden.filter((row) => row.buyback && row.value === null)).toHaveLength(2);
  });

  it("keeps a warbond buy-back in the buy-back and unpriced filters", () => {
    const ships = [
      { id: "from", name: "From", manufacturer: "", focus: null, status: null, price: 4000 },
      { id: "to", name: "To", manufacturer: "", focus: null, status: null, price: 9000 },
    ];
    const owned = [
      { id: "wb", fromId: "from", toId: "to", paid: 2000, origin: "hangar" as const, inBuyback: true, estimated: true, warbond: true, label: "Warbond" },
    ];
    const rows = hangarRows([], owned, ships, { useRetailEstimates: false });
    const buyback = filterCcuRows(rows, { buyback: true, warbond: false, standard: false, priceShifted: false, query: "" });
    expect(buyback.map((row) => row.id)).toEqual(["ccu-wb"]);
    expect(countCcuBuybacks(rows)).toBe(buyback.length);
    expect(buyback.every((row) => row.value === null)).toBe(true);
    const priced = hangarRows([], owned, ships, { useRetailEstimates: true });
    expect(pledgeValueLabel(priced[0]!)).toBe("$20");
    expect(priced[0]?.value).toBeGreaterThanOrEqual(0);
  });

  it("labels an inverted catalog gap and clamps the buy-back price at $0", () => {
    const ships = [
      { id: "hull", name: "Hull B", manufacturer: "", focus: null, status: null, price: 20000 },
      { id: "hornet", name: "F7C-R Hornet Tracker", manufacturer: "", focus: null, status: null, price: 7000 },
    ];
    const owned = [
      { id: "inv", fromId: "hull", toId: "hornet", paid: 0, origin: "hangar" as const, inBuyback: true, estimated: true, label: "Inverted" },
    ];
    const row = hangarRows([], owned, ships, { useRetailEstimates: true })[0];
    expect(pledgeValueLabel(row!)).toBe("$0");
    expect(row?.value).toBe(0);
    expect(ccuValueLabel(row!)).toBe("-$130");
    expect(row?.tags).toContain("Price shifted");
  });
});
