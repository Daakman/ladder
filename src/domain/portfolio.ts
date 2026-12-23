import { normalizeName } from "./shipMatch";
import type { HangarPledge, OwnedCcu, Ship } from "./types";

const HULL_LIMITED = new Set([
  "idris p",
  "idris m",
  "javelin",
  "kraken",
  "kraken privateer",
  "pioneer",
  "890 jump",
  "constellation phoenix",
  "constellation phoenix emerald",
  "constellation mk iv phoenix",
  "hull e",
  "f8c lightning",
  "f7a hornet mk ii",
  "sabre raven",
  "sabre raven ex",
  "mustang omega",
]);

/** Hull-limited ships that cannot be a CCU destination. Exact normalized names only. */
export function isCcuTarget(ship: { name: string }): boolean {
  return !HULL_LIMITED.has(normalizeName(ship.name));
}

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

type OwnedHop = { fromId: string; toId: string; fromPrice: number; toPrice: number };

function eligibleStarts(pledges: HangarPledge[], ships: Map<string, Ship>): HangarPledge[] {
  return pledges.filter((pledge) => pledge.ccuEligible !== false && !pledge.inBuyback && ships.has(pledge.shipId) && pledge.shipName);
}

/**
 * Best catalog altitude reachable from `start` when owned CCUs cost nothing
 * and every rising pair has a standard hop. Altitude is price minus new money.
 * A standard climb preserves altitude, so only an owned hop can raise it.
 */
function altitudesFrom(start: Ship, ordered: readonly Ship[], ownedEdges: readonly OwnedHop[]): Map<string, number> {
  const alt = new Map<string, number>();
  alt.set(start.id, start.price);
  const limit = ordered.length + ownedEdges.length + 2;
  for (let pass = 0; pass < limit; pass += 1) {
    let changed = false;
    let bestAlt = Number.NEGATIVE_INFINITY;
    let bestPrice = Number.NEGATIVE_INFINITY;
    for (const ship of ordered) {
      const known = alt.get(ship.id);
      if (ship.price > bestPrice && bestAlt > (known ?? Number.NEGATIVE_INFINITY)) {
        alt.set(ship.id, bestAlt);
        changed = true;
      }
      const current = alt.get(ship.id);
      if (current !== undefined && current > bestAlt) {
        bestAlt = current;
        bestPrice = ship.price;
      }
    }
    for (const edge of ownedEdges) {
      const fromAlt = alt.get(edge.fromId);
      if (fromAlt === undefined) continue;
      const gained = fromAlt + edge.toPrice - edge.fromPrice;
      const prev = alt.get(edge.toId);
      if (prev === undefined || gained > prev) {
        alt.set(edge.toId, gained);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return alt;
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
  const ownedEdges: OwnedHop[] = [];
  for (const item of owned) {
    const from = byId.get(item.fromId);
    const to = byId.get(item.toId);
    if (!from || !to || from.id === to.id) continue;
    if (to.price > from.price) ownedSavings += Math.max(0, to.price - from.price - item.paid);
    ownedEdges.push({ fromId: from.id, toId: to.id, fromPrice: from.price, toPrice: to.price });
  }
  const seenStart = new Set<string>();
  const starts: Ship[] = [];
  for (const pledge of eligibleStarts(input.pledges, byId)) {
    if (seenStart.has(pledge.shipId)) continue;
    seenStart.add(pledge.shipId);
    const start = byId.get(pledge.shipId);
    if (start) starts.push(start);
  }
  if (starts.length === 0 || ownedEdges.length === 0) return { ownedSavings, chains: [] };

  const ordered = [...input.ships].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  const bestByTarget = new Map<string, NextChain>();
  for (const start of starts) {
    const alt = altitudesFrom(start, ordered, ownedEdges);
    for (const target of input.ships) {
      if (target.id === start.id || target.price <= start.price || !isCcuTarget(target)) continue;
      const height = alt.get(target.id);
      if (height === undefined || height <= start.price) continue;
      const newMoney = target.price - height;
      const savings = height - start.price;
      if (savings <= 0 || newMoney < 0) continue;
      const candidate: NextChain = {
        targetId: target.id,
        targetName: target.name,
        startName: start.name,
        savings,
        newMoney,
      };
      const current = bestByTarget.get(target.id);
      if (
        !current ||
        candidate.savings > current.savings ||
        (candidate.savings === current.savings && candidate.newMoney < current.newMoney)
      ) {
        bestByTarget.set(target.id, candidate);
      }
    }
  }
  const found = [...bestByTarget.values()];
  found.sort((a, b) => b.savings - a.savings || a.newMoney - b.newMoney || a.targetName.localeCompare(b.targetName));
  return { ownedSavings, chains: found.slice(0, input.limit ?? 3) };
}
