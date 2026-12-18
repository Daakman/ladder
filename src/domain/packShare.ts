import { formatUsd } from "./money";
import { referenceStandalonePrice } from "./referencePrices";
import { matchShip, normalizeName } from "./shipMatch";
import type { AppliedUpgrade, HangarPledge, Ship } from "./types";

export type ShareBasis = "upgrade-log" | "catalog" | "reference" | "fallback";

export type HullBasis = {
  weight: number;
  /** Price used for savings. Zero when the weight is only a pack average. */
  catalog: number;
  basis: ShareBasis;
  /** Set when this hull's weight includes an applied upgrade's paid cost. */
  upgradeNote: string | null;
};

/** A game package or a pledge that lists more than one hull. */
export function isPackPledge(pledge: { name: string; multiShip?: boolean; hullCount?: number | null }, groupSize: number): boolean {
  if (groupSize > 1 || pledge.multiShip === true || (pledge.hullCount ?? 0) > 1) return true;
  return /\b(game\s+packages?|packages?|packs?)\b/i.test(pledge.name);
}

/**
 * Split a pack's melt into integer cents that add back to `total`.
 * Largest fractional remainders get the leftover cents.
 * A zero weight stays zero. Callers replace a missing price before this runs.
 * Giving that hull one leftover cent is what showed up as ~$0.01.
 */
export function allocateCents(total: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  if (total <= 0) return weights.map(() => 0);
  const base = weights.map((weight) => (weight > 0 ? weight : 0));
  const sum = base.reduce((totalWeight, weight) => totalWeight + weight, 0);
  if (sum <= 0) return allocateCents(total, weights.map(() => 1));
  const exact = base.map((weight) => (total * weight) / sum);
  const shares = exact.map((value) => Math.floor(value));
  let left = total - shares.reduce((totalShare, share) => totalShare + share, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  let cursor = 0;
  while (left > 0 && order.length > 0) {
    shares[order[cursor % order.length].index] += 1;
    left -= 1;
    cursor += 1;
  }
  return shares;
}

/** Missing prices take the average of the known weights, or an equal share when none are known. */
export function fillMissingWeights(bases: HullBasis[]): HullBasis[] {
  const known = bases.filter((basis) => basis.weight > 0);
  const average = known.length > 0 ? Math.round(known.reduce((sum, basis) => sum + basis.weight, 0) / known.length) : 1;
  return bases.map((basis) => {
    if (basis.weight > 0) return basis;
    return { ...basis, weight: Math.max(average, 1), basis: "fallback", catalog: 0, upgradeNote: null };
  });
}

function shipByName(name: string, ships: Ship[]): Ship | null {
  return matchShip(name, ships);
}

function exactCatalogShip(name: string, ships: Ship[]): Ship | null {
  const key = normalizeName(name);
  return ships.find((ship) => normalizeName(ship.name) === key) ?? null;
}

/** Catalog price of the hull as it is now. The upgrade log can replace this as the melt weight. */
export function hullBasis(pledge: HangarPledge, ships: Ship[]): HullBasis {
  const reference = referenceStandalonePrice(pledge.shipName);
  const exact = exactCatalogShip(pledge.shipName, ships);
  if (reference !== null && !exact) {
    return {
      weight: reference,
      catalog: reference,
      basis: "reference",
      upgradeNote: `${pledge.shipName} uses its ${formatUsd(reference)} standalone price`,
    };
  }
  const current = exact ?? (pledge.shipId ? ships.find((ship) => ship.id === pledge.shipId) : undefined) ?? shipByName(pledge.shipName, ships);
  const catalog = current?.price ?? 0;
  const steps = pledge.appliedUpgrades ?? [];
  if (!current || steps.length === 0) return { weight: catalog, catalog, basis: "catalog", upgradeNote: null };
  const priced = steps.filter((step) => step.paid !== null);
  if (priced.length === 0) return { weight: catalog, catalog, basis: "catalog", upgradeNote: null };

  let cursor = current;
  let paid = 0;
  const used = new Set<number>();
  for (let guard = 0; guard < priced.length; guard += 1) {
    const index = priced.findIndex((step, stepIndex) => {
      if (used.has(stepIndex)) return false;
      return shipByName(step.toShip, ships)?.id === cursor.id;
    });
    if (index < 0) break;
    used.add(index);
    const step = priced[index] as AppliedUpgrade;
    paid += step.paid ?? 0;
    const from = shipByName(step.fromShip, ships);
    if (!from) return { weight: catalog, catalog, basis: "catalog", upgradeNote: null };
    cursor = from;
  }
  if (used.size === 0) return { weight: catalog, catalog, basis: "catalog", upgradeNote: null };
  return {
    weight: cursor.price + paid,
    catalog,
    basis: "upgrade-log",
    upgradeNote: `${current.name} keeps ${formatUsd(paid)} from ${cursor.name}`,
  };
}

export function packSavingsPercent(melt: number, weightSum: number): number | null {
  if (weightSum <= 0) return null;
  const percent = ((weightSum - melt) / weightSum) * 100;
  if (!Number.isFinite(percent)) return null;
  return Math.round(percent);
}

export type ShipShare = {
  value: number | null;
  packEstimate: boolean;
  packNote: string | null;
  packBasis: ShareBasis | null;
  catalog: number;
};

/** One melt share per hull. Pack hulls split the pledge; other hulls keep the listed value. */
export function shipShares(pledges: HangarPledge[], ships: Ship[]): Map<string, ShipShare> {
  const groups = new Map<string, HangarPledge[]>();
  for (const pledge of pledges) {
    const key = pledge.pledgeId || pledge.id;
    const group = groups.get(key) ?? [];
    group.push(pledge);
    groups.set(key, group);
  }
  const shares = new Map<string, ShipShare>();
  for (const group of groups.values()) {
    const melt = group.find((pledge) => pledge.value !== null)?.value ?? null;
    const pack = group.some((pledge) => isPackPledge(pledge, group.length));
    const bases = fillMissingWeights(group.map((pledge) => hullBasis(pledge, ships)));
    const starter = group.length === 1 && /\b(starter|game\s+package)\b/i.test(group[0]?.name ?? "");
    if (pack && melt !== null) {
      const split = allocateCents(melt, bases.map((basis) => basis.weight));
      const weightSum = bases.reduce((sum, basis) => sum + Math.max(0, basis.weight), 0);
      const note = describePackShare({
        melt,
        catalogValues: bases.map((basis) => basis.catalog),
        weightSum,
        starter,
        upgradeNotes: bases.flatMap((basis) => (basis.upgradeNote ? [basis.upgradeNote] : [])),
      });
      group.forEach((pledge, index) => {
        shares.set(pledge.id, {
          value: split[index] ?? 0,
          packEstimate: melt > 0,
          packNote: melt > 0 ? note : "Promotional pack with $0 melt",
          packBasis: bases[index]?.basis ?? "catalog",
          catalog: bases[index]?.catalog ?? 0,
        });
      });
      continue;
    }
    for (const pledge of group) {
      const basis = bases[group.indexOf(pledge)];
      shares.set(pledge.id, {
        value: pledge.value,
        packEstimate: false,
        packNote: null,
        packBasis: null,
        catalog: basis?.catalog ?? 0,
      });
    }
  }
  return shares;
}

export type PlanningCost = {
  /** Cents to count for this hull. Never the whole pack when the hull is one share of it. */
  cost: number;
  /** True when a buy-back had no scraped price and cost is the current catalog price. */
  estimated: boolean;
  /** True when cost is a proportional pack share. */
  pack: boolean;
};

function listedMelt(pledge: HangarPledge): number | null {
  if (pledge.priceStatus === "unknown" || pledge.priceStatus === "estimated") return null;
  if (pledge.value === null || pledge.value === undefined) return null;
  return pledge.value;
}

/**
 * Cost of starting from a hangar or buy-back hull.
 * Pack ships use their share of the pack. A buy-back with no scraped price uses the catalog price.
 * A known $0 stays $0.
 */
export function planningCosts(pledges: HangarPledge[], ships: Ship[]): Map<string, PlanningCost> {
  const shares = shipShares(pledges, ships);
  const costs = new Map<string, PlanningCost>();
  for (const pledge of pledges) {
    const share = shares.get(pledge.id);
    const catalog = ships.find((ship) => ship.id === pledge.shipId)?.price ?? share?.catalog ?? 0;
    if (share?.packEstimate && share.value !== null) {
      costs.set(pledge.id, { cost: share.value, estimated: pledge.priceStatus === "estimated", pack: true });
      continue;
    }
    const listed = listedMelt(pledge);
    if (pledge.inBuyback && listed === null) {
      costs.set(pledge.id, { cost: catalog, estimated: catalog > 0, pack: false });
      continue;
    }
    costs.set(pledge.id, { cost: listed ?? 0, estimated: false, pack: false });
  }
  return costs;
}

export function formatPlanningPrice(cost: PlanningCost): string {
  const text = formatUsd(cost.cost);
  if (cost.estimated) return `~${text} est.`;
  if (cost.pack && cost.cost > 0) return `~${text}`;
  return text;
}

export function describePackShare(input: {
  melt: number;
  catalogValues: number[];
  weightSum: number;
  starter: boolean;
  upgradeNotes: string[];
}): string {
  const meltLabel = formatUsd(input.melt);
  const hull = input.catalogValues.length === 1 ? input.catalogValues[0] : null;
  const savings = packSavingsPercent(input.melt, input.weightSum);
  let note: string;
  if (hull !== null && hull > 0 && input.melt !== hull) {
    note = `Full ${input.starter ? "starter " : ""}pack cost (${meltLabel} for ${formatUsd(hull)} hull)`;
  } else if (savings === null) {
    note = `Estimated share of ${meltLabel} pack`;
  } else {
    note = `Estimated share of ${meltLabel} pack (${savings}% pack savings)`;
  }
  const extra = input.upgradeNotes.filter(Boolean);
  return extra.length ? `${note}. ${extra.join(". ")}` : note;
}
