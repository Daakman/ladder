import { formatUsd } from "../domain/money";
import { classifyReward, type RewardKind } from "./rewardKind";
import { allocateCents, describePackShare, fillMissingWeights, hullBasis, isPackPledge, type ShareBasis } from "../domain/packShare";
import { sumPledgeValues } from "../domain/pledgeValue";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";

export type HangarCategory = "all" | "ships" | "ccus" | "buybacks";
export type SortKey = "name" | "value" | "ccu" | "savings";
export type SortDirection = "asc" | "desc";

export type HangarRow = {
  id: string;
  category: Exclude<HangarCategory, "all">;
  kind?: "ship" | "ccu";
  name: string;
  pledge: string | null;
  /** Pledge or paid value in cents. Null means unknown, including an unpriced or estimated buy-back. */
  value: number | null;
  /** Current catalog gap, toPrice − fromPrice, in cents. Null when either ship is missing. */
  ccuValue?: number | null;
  /** Rounded savings percent. Null when the gap is not positive or the pledge value is unknown. */
  savings?: number | null;
  estimated: boolean;
  ownedId?: string;
  tags: string[];
  buyback?: boolean;
  warbond?: boolean;
  priceShifted?: boolean;
  multiShip?: boolean;
  /** True when value is this hull's share of a priced pack, shown with a ~ prefix. */
  packEstimate?: boolean;
  /** Tooltip for a pack share, such as the pack total and its savings. */
  packNote?: string | null;
  packBasis?: ShareBasis | null;
  /** Set when this hull is a reward. A known $0 melt shows this instead of 100% savings. */
  reward?: RewardKind | null;
};

function rowTags(item: { insurance?: string | null; giftable?: boolean; warbond?: boolean }): string[] {
  const tags: string[] = [];
  if (item.insurance) tags.push(item.insurance);
  if (item.giftable) tags.push("Giftable");
  if (item.warbond) tags.push("Warbond");
  return tags;
}

/** Melt value counted once per pledge, so a pack is not added again for every hull. */
export function pledgeValueTotal(pledges: HangarPledge[]): number {
  return sumPledgeValues(pledges);
}

/** Savings versus catalog value. A pack that costs more than the hull is negative. Unknown is null. */
export function savingsPercent(pledgeValue: number | null, ccuValue: number | null): number | null {
  if (pledgeValue === null || ccuValue === null || ccuValue <= 0) return null;
  const percent = ((ccuValue - pledgeValue) / ccuValue) * 100;
  if (!Number.isFinite(percent)) return null;
  return Math.round(percent);
}

export function pledgeValueLabel(row: HangarRow): string {
  if (row.value === null) return row.buyback || row.category === "buybacks" ? "Unknown" : "—";
  const text = formatUsd(row.value);
  return row.packEstimate ? `~${text}` : text;
}

export function ccuValueLabel(row: HangarRow): string {
  if (row.ccuValue === null || row.ccuValue === undefined) return "—";
  return formatUsd(row.ccuValue);
}

export function savingsLabel(row: HangarRow): string {
  if (row.reward && row.value === 0) return row.reward;
  if (row.savings === null || row.savings === undefined) return "—";
  return `${row.savings}%`;
}

type ShipShare = {
  value: number | null;
  packEstimate: boolean;
  packNote: string | null;
  packBasis: ShareBasis | null;
  catalog: number;
};

function sharesFor(pledges: HangarPledge[], ships: Ship[]): Map<string, ShipShare> {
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

export function hangarRows(pledges: HangarPledge[], owned: OwnedCcu[], ships: Ship[]): HangarRow[] {
  const nameOf = (id: string) => ships.find((ship) => ship.id === id)?.name ?? id;
  const shares = sharesFor(pledges, ships);
  const rows: HangarRow[] = [];
  for (const pledge of pledges) {
    const share = shares.get(pledge.id);
    const tags = rowTags(pledge);
    if (pledge.ccuEligible === false) tags.push("Not CCU-eligible");
    const catalog = share && share.catalog > 0 ? share.catalog : null;
    const value = share?.value ?? pledge.value;
    const pack = share?.packEstimate === true || pledge.multiShip === true || (pledge.hullCount ?? 0) > 1;
    const reward = classifyReward({ title: pledge.name, value, priceStatus: pledge.priceStatus, pack });
    const freeReward = reward !== null && value === 0;
    rows.push({
      id: `pledge-${pledge.id}`,
      category: pledge.inBuyback ? "buybacks" : "ships",
      kind: "ship",
      name: pledge.shipName,
      pledge: pledge.name,
      value,
      ccuValue: catalog,
      savings: freeReward ? null : savingsPercent(value, catalog),
      estimated: false,
      tags,
      buyback: pledge.inBuyback,
      warbond: pledge.warbond === true,
      priceShifted: false,
      multiShip: pledge.multiShip === true || pledge.unknownHulls === true,
      packEstimate: share?.packEstimate === true,
      packNote: share?.packNote ?? null,
      packBasis: share?.packBasis ?? null,
      reward,
    });
  }
  for (const item of owned) {
    if (item.origin !== "hangar") continue;
    const from = ships.find((ship) => ship.id === item.fromId);
    const to = ships.find((ship) => ship.id === item.toId);
    const priceShifted = Boolean(from && to && to.price <= from.price);
    const tags = rowTags(item);
    if (priceShifted) tags.push("Price shifted");
    const ccuValue = from && to ? to.price - from.price : null;
    const pledgeKnown = !item.unpriced && item.estimated !== true;
    const pledgeValue = pledgeKnown ? item.paid : null;
    rows.push({
      id: `ccu-${item.id}`,
      category: item.inBuyback ? "buybacks" : "ccus",
      kind: "ccu",
      name: `${nameOf(item.fromId)} → ${nameOf(item.toId)}`,
      pledge: null,
      value: pledgeValue,
      ccuValue,
      savings: savingsPercent(pledgeValue, ccuValue),
      estimated: item.estimated === true,
      ownedId: item.inBuyback ? item.id : undefined,
      tags,
      buyback: item.inBuyback,
      warbond: item.warbond === true,
      priceShifted,
      multiShip: false,
    });
  }
  return rows;
}

export function categoryCounts(rows: HangarRow[]): Record<HangarCategory, number> {
  const ships = rows.filter((row) => row.category === "ships").length;
  const ccus = rows.filter((row) => row.category === "ccus").length;
  const buybacks = rows.filter((row) => row.category === "buybacks").length;
  return { all: rows.length, ships, ccus, buybacks };
}

export function filterHangarRows(rows: HangarRow[], category: HangarCategory): HangarRow[] {
  if (category === "all") return rows;
  return rows.filter((row) => row.category === category);
}

export function isCcuRow(row: HangarRow): boolean {
  if (row.kind) return row.kind === "ccu";
  return row.category === "ccus" || (row.category === "buybacks" && row.pledge === null);
}

function matchesQuery(row: HangarRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${row.name} ${row.pledge ?? ""} ${row.tags.join(" ")}`.toLowerCase().includes(needle);
}

export function filterShipRows(rows: HangarRow[], options: { buybacks: boolean; packs: boolean; query: string }): HangarRow[] {
  return rows.filter((row) => {
    if (isCcuRow(row)) return false;
    if ((row.buyback || row.category === "buybacks") && !options.buybacks) return false;
    if (row.multiShip && !options.packs) return false;
    return matchesQuery(row, options.query);
  });
}

export function filterCcuRows(
  rows: HangarRow[],
  options: { buyback: boolean; warbond: boolean; standard: boolean; priceShifted: boolean; query: string },
): HangarRow[] {
  return rows.filter((row) => {
    if (!isCcuRow(row)) return false;
    const buyback = row.buyback === true || row.category === "buybacks";
    const warbond = row.warbond === true || row.tags.includes("Warbond");
    const priceShifted = row.priceShifted === true || row.tags.includes("Price shifted");
    const standard = !buyback && !warbond && !priceShifted;
    if (buyback && !options.buyback) return false;
    if (warbond && !options.warbond) return false;
    if (priceShifted && !options.priceShifted) return false;
    if (standard && !options.standard) return false;
    return matchesQuery(row, options.query);
  });
}

export function countShipBuybacks(rows: HangarRow[]): number {
  return rows.filter((row) => !isCcuRow(row) && (row.buyback === true || row.category === "buybacks")).length;
}

export function countCcuBuybacks(rows: HangarRow[]): number {
  return rows.filter((row) => isCcuRow(row) && (row.buyback === true || row.category === "buybacks")).length;
}

export function inventoryCounts(rows: HangarRow[]): { ships: number; ccus: number; buybacks: number } {
  return {
    ships: rows.filter((row) => !isCcuRow(row)).length,
    ccus: rows.filter((row) => isCcuRow(row)).length,
    buybacks: rows.filter((row) => row.buyback === true || row.category === "buybacks").length,
  };
}

function compareAmount(a: number | null | undefined, b: number | null | undefined, factor: number, tie: number): number {
  const aMissing = a === null || a === undefined;
  const bMissing = b === null || b === undefined;
  if (aMissing && bMissing) return tie;
  if (aMissing) return 1;
  if (bMissing) return -1;
  if (a !== b) return (a - b) * factor;
  return tie;
}

export function sortHangarRows(rows: HangarRow[], key: SortKey, direction: SortDirection): HangarRow[] {
  const factor = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const tie = a.name.localeCompare(b.name);
    if (key === "value") return compareAmount(a.value, b.value, factor, tie);
    if (key === "ccu") return compareAmount(a.ccuValue, b.ccuValue, factor, tie);
    if (key === "savings") return compareAmount(a.savings, b.savings, factor, tie);
    const byName = tie * factor;
    if (byName !== 0) return byName;
    return (a.value ?? 0) - (b.value ?? 0);
  });
}
