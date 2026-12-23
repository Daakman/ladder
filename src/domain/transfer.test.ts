import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { ccuTotals, hangarRows } from "../hangar/hangarView";
import type { ParsedHangar } from "../hangar/parseHangar";
import { findOfficialPack } from "./packCatalog";
import { hangarExport, importHangar, mergeExport, parseTransfer } from "./transfer";
import type { Ship } from "./types";

const ships: Ship[] = [
  { id: "4", name: "Aurora Mk I MR", manufacturer: "RSI", focus: null, status: null, price: 3000 },
  { id: "7", name: "300i", manufacturer: "Origin", focus: null, status: null, price: 6000 },
];

describe("hangar transfer", () => {
  it("parses a small paste and turns matching CCUs into owned upgrades", () => {
    const parsed = parseTransfer(
      JSON.stringify({
        pledges: [{ ship: "Aurora MR", name: "Aurora pledge", id: "p1" }],
        upgrades: [
          { from: "Aurora MR", to: "300i", paid: 2500, id: "up" },
          { from: "300i", to: "Aurora Mk I MR", paid: 1000, id: "down" },
        ],
      }),
    );
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    const imported = importHangar(parsed.hangar, ships);
    expect(imported.pledges[0]).toMatchObject({ id: "p1", shipId: "4", shipName: "Aurora Mk I MR" });
    expect(imported.owned).toEqual([
      expect.objectContaining({ id: "up", fromId: "4", toId: "7", paid: 2500, origin: "hangar", inBuyback: false }),
      expect.objectContaining({ id: "down", fromId: "7", toId: "4", paid: 1000, origin: "hangar", inBuyback: false }),
    ]);
    expect(imported.warnings.some((warning) => warning.includes("higher-priced"))).toBe(false);
  });

  it("keeps ships the upgrade catalog does not list, without a warning", () => {
    const names = [
      "F8C Lightning",
      "Kraken",
      "Idris-P Frigate",
      "F7A Hornet Mk II",
      "PTV",
      "Carrack Expedition with Pisces Expedition",
    ];
    const parsed = parseTransfer(
      JSON.stringify({
        pledges: names.map((ship, index) => ({ ship, name: ship, id: `hull-${index}`, value: 1000 })),
        upgrades: [{ from: "300i", to: "Aurora Mk I MR", paid: 1500, id: "shifted", name: "Upgrade - 300i to Aurora Mk I MR" }],
      }),
    );
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    const imported = importHangar(parsed.hangar, bundledCatalog.ships);
    expect(imported.pledges.map((pledge) => pledge.shipName)).toEqual(names);
    expect(imported.pledges.every((pledge) => pledge.ccuEligible === false && pledge.shipId === "")).toBe(true);
    expect(imported.owned).toEqual([
      expect.objectContaining({ id: "shifted", paid: 1500, origin: "hangar" }),
    ]);
    expect(imported.warnings.some((warning) => warning.includes("No catalog ship") || warning.includes("higher-priced"))).toBe(false);
  });

  it("keeps an unpriced buy-back CCU whose store gap is no longer positive", () => {
    const parsed = parseTransfer(
      JSON.stringify({
        pledges: [],
        upgrades: [{ from: "300i", to: "Aurora Mk I MR", id: "bb-down", name: "Upgrade - 300i to Aurora Mk I MR", inBuyback: true }],
      }),
    );
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    const imported = importHangar(parsed.hangar, ships);
    expect(imported.owned).toEqual([
      expect.objectContaining({ id: "bb-down", fromId: "7", toId: "4", inBuyback: true, unpriced: false, estimated: true, paid: 0 }),
    ]);
    expect(imported.warnings.some((warning) => warning.includes("$0") || warning.includes("higher-priced"))).toBe(false);
  });

  it("rejects text that is not a hangar file", () => {
    const noted = parseTransfer(
      JSON.stringify({
        pledges: [],
        upgrades: [
          {
            id: "bb",
            fromShip: "Aurora Mk I MR",
            toShip: "300i",
            value: 1500,
            priceStatus: "known",
            inBuyback: true,
            priceNote: "Billing price",
            reclaimAt: "2024-03-02",
          },
        ],
      }),
    );
    expect("error" in noted).toBe(false);
    if (!("error" in noted)) {
      expect(noted.hangar.upgrades[0]).toMatchObject({ priceNote: "Billing price", reclaimAt: "2024-03-02", value: 1500 });
    }
    expect(parseTransfer("nope")).toEqual({ error: "That text is not JSON." });
    expect(parseTransfer("[]")).toEqual({ error: "The file needs an object with pledges and upgrades." });
  });

  it("keeps buy-backs when a hangar read is merged, and the reverse", () => {
    const buyback = hangarExport(
      {
        pledges: [
          {
            id: "b1",
            pledgeId: "b1",
            name: "Nomad",
            shipName: "Nomad",
            value: 8000,
            buybackEligible: true,
            inBuyback: true,
            upgraded: false,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [],
      } as unknown as ParsedHangar,
      null,
      "2026-12-16T00:00:00.000Z",
    );
    const withHangar = mergeExport(buyback, {
      exportedAt: "2026-12-16T01:00:00.000Z",
      hangar: {
        pledges: [
          {
            id: "h1",
            pledgeId: "h1",
            name: "Aurora",
            shipName: "Aurora Mk I MR",
            value: 3000,
            buybackEligible: true,
            inBuyback: false,
            upgraded: false,
            insurance: "LTI",
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [],
      } as unknown as ParsedHangar,
    });
    expect(withHangar.pledges.map((pledge) => pledge.id)).toEqual(["h1", "b1"]);

    const replaced = mergeExport(withHangar, {
      exportedAt: "2026-12-16T02:00:00.000Z",
      buyback: { pledges: [], upgrades: [] },
    });
    expect(replaced.pledges.map((pledge) => pledge.id)).toEqual(["h1"]);
  });

  it("estimates a buy-back CCU at the store price and never uses $0", () => {
    const imported = importHangar(
      {
        pledges: [
          {
            id: "b1",
            pledgeId: "b1",
            name: "Standalone Ship - Aurora ES - upgraded",
            shipName: "Aurora Mk I MR",
            value: null,
            buybackEligible: true,
            inBuyback: true,
            upgraded: true,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [
          {
            id: "b",
            name: "Upgrade - Aurora Mk I MR to 300i",
            fromShip: "Aurora Mk I MR",
            toShip: "300i",
            fromShipId: null,
            toShipId: null,
            value: null,
            buybackEligible: true,
            inBuyback: true,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
      } as unknown as ParsedHangar,
      ships,
    );
    expect(imported.owned).toEqual([
      expect.objectContaining({ id: "b", paid: 3000, estimated: true, inBuyback: true }),
    ]);
    expect(imported.owned.some((item) => item.paid === 0)).toBe(false);
    expect(imported.pledges[0].value).toBe(3000);
    expect(imported.pledges[0].priceStatus).toBe("estimated");
    expect(imported.warnings.some((warning) => warning.includes("retail price difference"))).toBe(false);
    expect(imported.warnings.some((warning) => warning.includes("stays unknown") || warning.includes("stay unknown"))).toBe(false);
  });

  it("keeps diagnostics when a price refresh is merged", () => {
    const hangar = hangarExport({ pledges: [], upgrades: [] }, null, "2026-12-16T00:00:00.000Z");
    const withDiagnostics = mergeExport(hangar, {
      exportedAt: "2026-12-16T01:00:00.000Z",
      diagnostics: {
        outcome: "ok",
        message: "Read the hangar.",
        steps: [{ step: "hangar pages", url: null, httpStatus: null, outcome: "seen 79 of 79" }],
        pages: { hangar: { seen: 79, last: 79 }, buyback: { seen: 32, last: 32 } },
      },
    });
    const priced = mergeExport(withDiagnostics, {
      exportedAt: "2026-12-16T02:00:00.000Z",
      prices: null,
    });
    expect(priced.diagnostics?.pages?.hangar).toEqual({ seen: 79, last: 79 });
    expect(priced.diagnostics?.outcome).toBe("ok");
  });

  it("rejects negative pledge and CCU prices", () => {
    const parsed = parseTransfer(
      JSON.stringify({
        pledges: [{ ship: "Aurora Mk I MR", name: "Aurora", value: -500, id: "neg" }],
        upgrades: [{ from: "Aurora Mk I MR", to: "300i", paid: -10, id: "bad" }],
      }),
    );
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    const imported = importHangar(parsed.hangar, ships);
    expect(imported.pledges[0]?.value).toBeNull();
    expect(imported.owned.find((item) => item.id === "bad")).toBeUndefined();
    expect(imported.warnings.some((warning) => warning.includes("negative"))).toBe(true);
  });

  it("prices an off-sale buy-back ship from the public retail table", () => {
    const imported = importHangar(
      {
        pledges: [
          {
            id: "f8",
            pledgeId: "f8",
            name: "F8C Lightning",
            shipName: "F8C Lightning",
            value: null,
            priceStatus: "unknown",
            buybackEligible: true,
            inBuyback: true,
            upgraded: false,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [],
      },
      ships,
    );
    expect(imported.pledges[0]).toMatchObject({ value: 30000, priceStatus: "estimated", inBuyback: true });
  });

  it("resolves a named pack into its ships and prices an unpriced buy-back pack from retail", () => {
    const priced = importHangar(
      {
        pledges: [
          {
            id: "explore",
            pledgeId: "explore",
            name: "UEE Exploration 2948 Pack",
            shipName: "5 ships",
            value: 50000,
            priceStatus: "known",
            unknownHulls: true,
            hullCount: 5,
            buybackEligible: true,
            inBuyback: false,
            upgraded: false,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [],
      },
      bundledCatalog.ships,
    );
    const names = priced.pledges.map((item) => item.shipName).sort();
    expect(names).toEqual(["Carrack", "Cyclone RN", "Dragonfly Black", "Freelancer DUR", "Terrapin"]);
    expect(priced.warnings.some((warning) => warning.includes("unnamed"))).toBe(false);

    const buyback = importHangar(
      {
        pledges: [
          {
            id: "explore-bb",
            pledgeId: "explore-bb",
            name: "UEE Exploration 2948 Pack",
            shipName: "5 ships",
            value: null,
            priceStatus: "unknown",
            unknownHulls: true,
            hullCount: 5,
            buybackEligible: true,
            inBuyback: true,
            upgraded: false,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [],
      },
      bundledCatalog.ships,
    );
    expect(buyback.pledges[0]?.priceStatus).toBe("estimated");
    expect(buyback.pledges.find((item) => item.value !== null)?.value).toBe(69500);
    expect(buyback.pledges).toHaveLength(5);
  });

  it("leaves an unmatched CCU out of the CCU totals", () => {
    const parsed = parseTransfer(
      JSON.stringify({
        pledges: [{ ship: "Aurora Mk I MR", name: "Aurora", value: 264500, id: "hull" }],
        upgrades: [
          { from: "Aurora Mk I MR", to: "300i", paid: 39000, id: "kept" },
          { from: "Not A Real Hull", to: "Also Not Real", paid: 2500, id: "dropped" },
        ],
      }),
    );
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    const imported = importHangar(parsed.hangar, ships);
    expect(imported.owned.find((item) => item.id === "dropped")).toBeUndefined();
    expect(imported.warnings.some((warning) => warning.includes("Not A Real Hull"))).toBe(true);
    const rows = hangarRows(imported.pledges, imported.owned, ships);
    const totals = ccuTotals(rows.filter((row) => row.kind === "ccu"));
    const kept = rows.find((row) => row.id === "ccu-kept");
    expect(kept).toBeDefined();
    expect(totals.paid).toBe(kept?.value ?? 0);
    expect(totals.catalog).toBe(kept?.ccuValue ?? 0);
    expect(totals.paid).not.toBe((kept?.value ?? 0) + 2500);
  });

  it("matches official packs after store-title suffixes", () => {
    expect(findOfficialPack("Packs - Starlancer Twin Pack - Warbond - IAE 2954")?.ships).toEqual(["Starlancer MAX", "Starlancer TAC"]);
    expect(findOfficialPack("Combo pack - Roc & Brawl Pack - 10 Year 2954")?.ships).toEqual(["Cutlass Black", "ROC"]);
    expect(findOfficialPack("Mirai Complete Pack - ILW")?.ships).toContain("Fury MX");
    const imported = importHangar(
      {
        pledges: [
          {
            id: "twin",
            pledgeId: "twin",
            name: "Packs - Starlancer Twin Pack - Warbond",
            shipName: "2 ships",
            value: null,
            priceStatus: "unknown",
            unknownHulls: true,
            hullCount: 2,
            buybackEligible: true,
            inBuyback: true,
            upgraded: false,
            insurance: null,
            giftable: false,
            warbond: true,
          },
        ],
        upgrades: [],
      },
      bundledCatalog.ships,
    );
    expect(imported.pledges.map((item) => item.shipName).sort()).toEqual(["Starlancer MAX", "Starlancer TAC"]);
    expect(imported.pledges[0]?.priceStatus).toBe("estimated");
    expect(imported.warnings.some((warning) => warning.includes("unnamed"))).toBe(false);
  });
});
