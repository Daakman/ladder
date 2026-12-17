import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { parseHangarHtml } from "../hangar/parseHangar";
import { catalogHangar } from "../hangar/catalogHangar";
import { matchShip } from "./shipMatch";
import { importHangar } from "./transfer";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("hangar CCU names", () => {
  it("resolves synthetic hangar names and the sample CCUs", () => {
    const pairs = [
      ["Aurora Mk I MR", "300i"],
      ["RAFT", "Vulture"],
      ["Hercules Starlifter M2", "Nova Tank"],
      ["600i Exploration Module", "X1 - VELOCITY"],
      ["Reliant Mako - News Van", "Retaliator Bomber"],
      ["F7C-M Hornet Heartseeker Mk I", "325a Fighter"],
      ["Reliant Kore - Mini Hauler", "Ursa Rover Fortuna"],
      ["Vanduul Glaive", "315p Explorer"],
    ];
    const misses = pairs.flatMap(([from, to]) => [from, to].filter((name) => !matchShip(name, bundledCatalog.ships)));
    expect(misses).toEqual([]);

    const sample = parseHangarHtml(readFileSync(join(root, "fixtures/rsi-pledges-native.html"), "utf8"));
    const imported = importHangar(sample, bundledCatalog.ships);
    expect(sample.upgrades).toHaveLength(6);
    expect(imported.owned).toHaveLength(6);
    expect(imported.warnings.filter((warning) => warning.includes("Could not match"))).toEqual([]);
    for (const name of ["Hercules Starlifter M2", "Nova Tank", "600i Exploration Module", "X1 - VELOCITY"]) {
      expect(matchShip(name, bundledCatalog.ships)?.name, name).toBeTruthy();
    }
    expect(matchShip("Hercules Starlifter M2", bundledCatalog.ships)?.name).toBe("M2 Hercules");
    expect(matchShip("Nova Tank", bundledCatalog.ships)?.name).toBe("Nova");
    expect(matchShip("600i Exploration Module", bundledCatalog.ships)?.name).toBe("600i Explorer");
    expect(matchShip("X1 - VELOCITY", bundledCatalog.ships)?.name).toBe("X1 Velocity");
    expect(matchShip("Standalone Ship - Origin G12", bundledCatalog.ships)?.name).toBe("G12");
    expect(matchShip("Retaliator Bomber", bundledCatalog.ships)?.name).toBe("Retaliator");

    const resolved = catalogHangar({
      pledges: [],
      upgrades: [
        {
          id: "900000001",
          name: "Upgrade - F7C-M Super Hornet Mk I to Sabre Raven EX",
          fromShip: "F7C-M Super Hornet Mk I",
          toShip: "Sabre Raven EX",
          fromShipId: "113",
          toShipId: "999001",
          shipIdSource: "item",
          value: 500,
          priceStatus: "known",
          estimate: null,
          buybackEligible: true,
          inBuyback: false,
          insurance: null,
          giftable: false,
          warbond: false,
        },
        {
          id: "bb",
          name: "Upgrade - Retaliator Bomber to Sabre Raven EX",
          fromShip: "Retaliator Bomber",
          toShip: "Sabre Raven EX",
          fromShipId: null,
          toShipId: null,
          shipIdSource: null,
          value: null,
          priceStatus: "unknown",
          estimate: null,
          buybackEligible: true,
          inBuyback: true,
          insurance: null,
          giftable: false,
          warbond: false,
        },
      ],
    });
    const hornet = resolved.upgrades.find((item) => item.id === "900000001");
    expect(hornet?.fromShipId).toBe("15");
    expect(hornet?.fromShipId).not.toBe("113");
    expect(hornet?.toShipId).toBe("328");
    expect(hornet?.toShip).toBe("Sabre Raven EX");
    const bomber = resolved.upgrades.find((item) => item.id === "bb");
    expect(bomber?.fromShip).toBe("Retaliator");
    expect(bomber?.fromShipId).toBe(matchShip("Retaliator", bundledCatalog.ships)?.id ?? null);
    expect(bomber?.priceStatus).toBe("estimated");
    expect(bomber?.estimate).toBeGreaterThan(0);
    expect(bomber?.estimateLabel).toBe("store estimate (not your paid price)");
    expect(bomber?.value).toBeNull();
    expect(bomber?.shipIdSource).toBe("catalog");
    expect(hornet?.shipIdSource).toBe("catalog");

    const missed = catalogHangar({
      pledges: [],
      upgrades: [
        {
          id: "miss",
          name: "Upgrade - Not A Real Ship to Also Missing",
          fromShip: "Not A Real Ship",
          toShip: "Also Missing",
          fromShipId: "113",
          toShipId: "113",
          shipIdSource: "item",
          value: 500,
          priceStatus: "known",
          estimate: null,
          buybackEligible: null,
          inBuyback: false,
          insurance: null,
          giftable: false,
          warbond: false,
        },
      ],
    }).upgrades[0];
    expect(missed?.fromShipId).toBeNull();
    expect(missed?.toShipId).toBeNull();
    expect(missed?.shipIdSource).toBe("unresolved");
    expect(missed?.shipIdSource).not.toBe("catalog");
  });
});
