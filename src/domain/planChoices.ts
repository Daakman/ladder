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
  return ships.filter((ship) => ship.price > floor).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
