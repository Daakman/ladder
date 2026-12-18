import { buildGraph } from "./edges";
import { shortestPath } from "./pathfind";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

export type NextChain = {
  targetId: string;
  targetName: string;
  startName: string;
  /** Catalog gap minus new cash, in cents. */
  savings: number;
  newMoney: number;
};

export type PortfolioSuggestions = {
  /** Money an owned hangar CCU saves versus buying that hop at catalog. */
  ownedSavings: number;
  chains: NextChain[];
};

function eligibleStarts(pledges: HangarPledge[], ships: Map<string, Ship>): HangarPledge[] {
  return pledges.filter((pledge) => pledge.ccuEligible !== false && !pledge.inBuyback && ships.has(pledge.shipId) && pledge.shipName);
}

/** Up to three targets a hangar can reach for less new cash than a straight CCU, using CCUs already owned. */
export function suggestNextChains(input: {
  ships: Ship[];
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  limit?: number;
}): PortfolioSuggestions {
  const byId = new Map(input.ships.map((ship) => [ship.id, ship]));
  const owned = input.owned.filter((item) => !item.inBuyback && !item.unpriced && item.origin !== "manual");
  let ownedSavings = 0;
  for (const item of owned) {
    const from = byId.get(item.fromId);
    const to = byId.get(item.toId);
    if (!from || !to || to.price <= from.price) continue;
    ownedSavings += Math.max(0, to.price - from.price - item.paid);
  }
  const starts = eligibleStarts(input.pledges, byId);
  if (starts.length === 0 || owned.length === 0) return { ownedSavings, chains: [] };
  const graph = buildGraph({
    ships: input.ships,
    warbonds: [],
    custom: [],
    owned,
    ownedAsZero: true,
  });
  const floor = Math.min(...starts.map((pledge) => byId.get(pledge.shipId)?.price ?? Number.POSITIVE_INFINITY));
  const found: NextChain[] = [];
  for (const target of input.ships) {
    if (target.price <= floor) continue;
    let best: NextChain | null = null;
    for (const pledge of starts) {
      const start = byId.get(pledge.shipId);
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
