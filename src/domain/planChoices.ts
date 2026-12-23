import type { HangarPledge, Ship } from "./types";

export function usablePledges(pledges: HangarPledge[], useBuybacks: boolean): HangarPledge[] {
  return pledges.filter(
    (pledge) => pledge.shipId && pledge.ccuEligible !== false && !pledge.unknownHulls && (useBuybacks || !pledge.inBuyback),
  );
}

export function startFloor(shipId: string | null, pledges: HangarPledge[], ships: Ship[], useBuybacks: boolean): number | null {
  const prices = new Map(ships.map((ship) => [ship.id, ship.price]));
  if (shipId) return prices.get(shipId) ?? null;
  const floors = usablePledges(pledges, useBuybacks)
    .map((pledge) => prices.get(pledge.shipId))
    .filter((price): price is number => typeof price === "number");
  if (!floors.length) return null;
  return Math.min(...floors);
}

export function shipsPricedAbove(ships: Ship[], floor: number | null): Ship[] {
  if (floor === null) return [];
  const seen = new Set<string>();
  const unique: Ship[] = [];
  for (const ship of [...ships].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))) {
    if (ship.price <= floor) continue;
    const key = ship.name.trim().toLowerCase().replace(/^hm6\s+/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(ship.name.toLowerCase().startsWith("hm6 ") ? { ...ship, name: ship.name.replace(/^HM6\s+/i, "") } : ship);
  }
  return unique;
}
