import { formatUsd } from "./money";
import { matchShip } from "./shipMatch";
import type { AppliedUpgrade, HangarPledge, Ship } from "./types";

export type ShareBasis = "upgrade-log" | "catalog";

export type HullBasis = {
  weight: number;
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
 * Largest fractional remainders get the leftover cents. When the pack can
 * afford it, no hull is left at zero.
 */
export function allocateCents(total: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  if (total <= 0) return weights.map(() => 0);
  const positive = weights.map((weight) => (weight > 0 ? weight : 0));
  const base = positive.some((weight) => weight > 0) ? positive : weights.map(() => 1);
  const sum = base.reduce((totalWeight, weight) => totalWeight + weight, 0);
  const exact = base.map((weight) => (total * weight) / sum);
  const shares = exact.map((value) => Math.floor(value));
  let left = total - shares.reduce((totalShare, share) => totalShare + share, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const item of order) {
    if (left <= 0) break;
    shares[item.index] += 1;
    left -= 1;
  }
  if (total >= count) {
    for (let index = 0; index < count; index += 1) {
      if (shares[index] > 0) continue;
      let donor = 0;
      for (let other = 1; other < count; other += 1) {
        if (shares[other] > shares[donor]) donor = other;
      }
      if (shares[donor] <= 1) break;
      shares[donor] -= 1;
      shares[index] += 1;
    }
  }
  return shares;
}

function shipByName(name: string, ships: Ship[]): Ship | null {
  return matchShip(name, ships);
}

/** Catalog price of the hull as it is now. The upgrade log can replace this as the melt weight. */
export function hullBasis(pledge: HangarPledge, ships: Ship[]): HullBasis {
  const current = (pledge.shipId ? ships.find((ship) => ship.id === pledge.shipId) : undefined) ?? shipByName(pledge.shipName, ships);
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
