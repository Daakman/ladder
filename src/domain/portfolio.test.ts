import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { buildGraph } from "./edges";
import { shortestPath } from "./pathfind";
import { suggestNextChains, type NextChain, type PortfolioSuggestions } from "./portfolio";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

function ship(id: string, price: number): Ship {
  return { id, name: id, manufacturer: "Test", focus: null, status: "Flyable", price };
}

function pledge(id: string, shipId: string, shipName = shipId): HangarPledge {
  return {
    id,
    name: id,
    shipId,
    shipName,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: 10000,
    priceStatus: "known",
  };
}

function ownedCcu(id: string, fromId: string, toId: string, paid = 1000): OwnedCcu {
  return { id, fromId, toId, paid, origin: "hangar", inBuyback: false, label: "Owned" };
}

/** The previous per-target search, kept here so the fast pass can be checked against it. */
function referenceSuggestions(input: {
  ships: Ship[];
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  limit?: number;
}): PortfolioSuggestions {
  const byId = new Map(input.ships.map((item) => [item.id, item]));
  const owned = input.owned.filter((item) => !item.inBuyback && !item.unpriced && item.origin !== "manual");
  let ownedSavings = 0;
  for (const item of owned) {
    const from = byId.get(item.fromId);
    const to = byId.get(item.toId);
    if (!from || !to || to.price <= from.price) continue;
    ownedSavings += Math.max(0, to.price - from.price - item.paid);
  }
  const starts = input.pledges.filter((item) => item.ccuEligible !== false && !item.inBuyback && byId.has(item.shipId) && item.shipName);
  if (starts.length === 0 || owned.length === 0) return { ownedSavings, chains: [] };
  const graph = buildGraph({ ships: input.ships, warbonds: [], custom: [], owned, ownedAsZero: true });
  const found: NextChain[] = [];
  for (const target of input.ships) {
    let best: NextChain | null = null;
    const seen = new Set<string>();
    for (const item of starts) {
      if (seen.has(item.shipId)) continue;
      seen.add(item.shipId);
      const start = byId.get(item.shipId);
      if (!start || target.price <= start.price || target.id === start.id) continue;
      const route = shortestPath(graph, start.id, target.id);
      if (!route || !route.steps.some((step) => step.kind === "owned")) continue;
      const savings = target.price - start.price - route.total;
      if (savings <= 0) continue;
      const candidate: NextChain = {
        targetId: target.id,
        targetName: target.name,
        startName: start.name,
        savings,
        newMoney: route.total,
      };
      if (!best || candidate.savings > best.savings || (candidate.savings === best.savings && candidate.newMoney < best.newMoney)) {
        best = candidate;
      }
    }
    if (best) found.push(best);
  }
  found.sort((a, b) => b.savings - a.savings || a.newMoney - b.newMoney || a.targetName.localeCompare(b.targetName));
  return { ownedSavings, chains: found.slice(0, input.limit ?? 3) };
}

describe("portfolio suggestions", () => {
  const ships = [ship("A", 10000), ship("B", 16000), ship("C", 20000), ship("D", 28000)];
  const owned = [ownedCcu("ab", "A", "B")];

  it("sums owned CCU savings and ranks reachable targets", () => {
    const result = suggestNextChains({ ships, pledges: [pledge("hull", "A")], owned });
    expect(result.ownedSavings).toBe(5000);
    expect(result.chains.length).toBeGreaterThan(0);
    expect(result.chains.length).toBeLessThanOrEqual(3);
    expect(result.chains.every((chain) => chain.savings > 0)).toBe(true);
    expect(result.chains[0]?.savings).toBeGreaterThanOrEqual(result.chains.at(-1)?.savings ?? 0);
    expect(result.chains.map((chain) => chain.targetId)).toContain("B");
  });

  it("does not suggest a hull-limited ship such as Idris-P", () => {
    const limited = [...ships, ship("Idris-P", 190000)];
    const result = suggestNextChains({
      ships: limited,
      pledges: [pledge("hull", "A")],
      owned: [ownedCcu("ab", "A", "B"), ownedCcu("bi", "B", "Idris-P", 1000)],
    });
    expect(result.chains.some((chain) => chain.targetName === "Idris-P")).toBe(false);
  });

  it("excludes hull-limited targets by exact name", () => {
    const blocked = ["Pioneer", "Javelin", "Kraken", "Kraken Privateer", "890 Jump", "Constellation Phoenix", "Hull E", "F8C Lightning", "F7A Hornet Mk II", "Sabre Raven", "Sabre Raven EX", "Mustang Omega"];
    for (const name of blocked) {
      const result = suggestNextChains({
        ships: [...ships, { id: name, name, manufacturer: "Test", focus: null, status: "Flyable", price: 190000 }],
        pledges: [pledge("hull", "A")],
        owned: [ownedCcu("ab", "A", "B"), ownedCcu("bx", "B", name, 1000)],
      });
      expect(result.chains.some((chain) => chain.targetName === name), name).toBe(false);
    }
    expect(suggestNextChains({ ships, pledges: [pledge("hull", "A")], owned }).chains.some((chain) => chain.targetName === "B")).toBe(true);
  });

  it("stays empty when the hangar has no owned CCU to apply", () => {
    expect(suggestNextChains({ ships, pledges: [pledge("hull", "A")], owned: [] })).toEqual({ ownedSavings: 0, chains: [] });
  });

  it("matches a full shortest-path search, including a downward owned CCU and duplicate hulls", () => {
    const sample = {
      ships,
      pledges: [pledge("hull", "A"), pledge("again", "A"), pledge("other", "C")],
      owned: [ownedCcu("down", "C", "A", 500), ownedCcu("up", "A", "B", 1000)],
    };
    expect(suggestNextChains(sample)).toEqual(referenceSuggestions(sample));
  });

  it("finishes a 245-ship catalog well under 50 ms", () => {
    const catalog = bundledCatalog.ships;
    expect(catalog.length).toBeGreaterThanOrEqual(245);
    const pledges = catalog.slice(0, 30).map((item, index) => pledge(`p${index}`, item.id, item.name));
    const ownedLinks: OwnedCcu[] = [];
    for (let index = 0; index < 50; index += 1) {
      const from = catalog[index % 30];
      const to = catalog[(index * 7 + 11) % catalog.length];
      if (!from || !to || from.id === to.id) continue;
      ownedLinks.push(ownedCcu(`o${index}`, from.id, to.id, 500));
    }
    const started = performance.now();
    const result = suggestNextChains({ ships: catalog, pledges, owned: ownedLinks });
    const elapsed = performance.now() - started;
    expect(result.chains.length).toBeLessThanOrEqual(3);
    expect(elapsed).toBeLessThan(50);
  });
});
