import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { matchShip, shipAliases } from "./shipMatch";

describe("ship names", () => {
  it("maps old hangar names onto the bundled catalog and does not guess", () => {
    for (const [alias, target] of Object.entries(shipAliases)) {
      expect(matchShip(alias, bundledCatalog.ships)?.name, alias).toBe(target);
    }
    expect(matchShip("Aurora Mk I MR", bundledCatalog.ships)?.id).toBe("4");
    expect(matchShip("Hornet", bundledCatalog.ships)).toBeNull();
    expect(matchShip("F7C-M Super Hornet", bundledCatalog.ships)?.name).toBe("F7C-M Super Hornet Mk I");
  });

  it("resolves the round-4 hangar names and does not merge distinct hulls", () => {
    const resolved: Array<[string, string]> = [
      ["Reliant Mako - News Van", "Reliant Mako"],
      ["F7C-M Hornet Heartseeker Mk I", "F7C-M Super Hornet Heartseeker Mk I"],
      ["Reliant Kore - Mini Hauler", "Reliant Kore"],
      ["325a Fighter", "325a"],
      ["Ursa Rover Fortuna", "Ursa Fortuna"],
      ["Vanduul Glaive", "Glaive"],
      ["315p Explorer", "315p"],
    ];
    for (const [input, name] of resolved) {
      expect(matchShip(input, bundledCatalog.ships)?.name, input).toBe(name);
    }
    expect(resolved).toHaveLength(7);
    expect(matchShip("M2 Hercules", bundledCatalog.ships)?.name).toBe("M2 Hercules");
    expect(matchShip("C2 Hercules", bundledCatalog.ships)?.name).toBe("C2 Hercules");
    expect(matchShip("A2 Hercules", bundledCatalog.ships)?.name).toBe("A2 Hercules");
    expect(matchShip("600i Explorer", bundledCatalog.ships)?.name).toBe("600i Explorer");
    expect(matchShip("600i Touring", bundledCatalog.ships)?.name).toBe("600i Touring");
    expect(matchShip("600i", bundledCatalog.ships)).toBeNull();
    expect(matchShip("Hercules", bundledCatalog.ships)).toBeNull();
    expect(matchShip("M2", bundledCatalog.ships)?.name).toBe("M2 Hercules");
    expect(matchShip("C2", bundledCatalog.ships)?.name).toBe("C2 Hercules");
    expect(matchShip("A2", bundledCatalog.ships)?.name).toBe("A2 Hercules");
  });

  it("maps HM6 platform names onto Spartan, Centurion, and Ballista", () => {
    expect(matchShip("HM6 Spartan", bundledCatalog.ships)?.name).toBe("Spartan");
    expect(matchShip("HM6 Centurion", bundledCatalog.ships)?.name).toBe("Centurion");
    expect(matchShip("HM6 Ballista", bundledCatalog.ships)?.name).toBe("Ballista");
  });
});
