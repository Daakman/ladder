import { bundledCatalog } from "../bundledCatalog";
import { matchShip, preferLongerHull } from "../domain/shipMatch";
import type { Ship } from "../domain/types";
import type { ParsedHangar, ParsedPledge, ParsedUpgrade, PriceStatus } from "./parseHangar";

export type ShipIdSource = "item" | "catalog" | "unresolved";

const STORE_ESTIMATE_LABEL = "store estimate (not your paid price)";

type Resolved = { name: string; id: string | null; ship: Ship | null };

function listedStatus(value: number | null, current: PriceStatus | undefined): PriceStatus {
  if (current === "estimated" || current === "known" || current === "unknown") return current;
  return value === null ? "unknown" : "known";
}

/**
 * Hangar upgrade JSON ids are pledge-store item ids. One of them, 113, is also
 * the catalog id of MPUV Personnel. Only a buy-back button id is a catalog id,
 * and only when the name agrees.
 */
function resolveEndpoint(name: string, rawId: string | null, source: ShipIdSource | null | undefined, ships: Ship[], byId: Map<string, Ship>): Resolved {
  const named = matchShip(name, ships);
  if (source !== "catalog") {
    return named ? { name: named.name, id: named.id, ship: named } : { name, id: null, ship: null };
  }
  const identified = rawId ? byId.get(rawId) ?? null : null;
  if (identified && (!named || named.id === identified.id)) return { name: identified.name, id: identified.id, ship: identified };
  if (named) return { name: named.name, id: named.id, ship: named };
  return { name, id: null, ship: null };
}

function resolveUpgrade(upgrade: ParsedUpgrade, ships: Ship[], byId: Map<string, Ship>): ParsedUpgrade {
  const from = resolveEndpoint(upgrade.fromShip, upgrade.fromShipId, upgrade.shipIdSource, ships, byId);
  const to = resolveEndpoint(upgrade.toShip, upgrade.toShipId, upgrade.shipIdSource, ships, byId);
  let priceStatus = listedStatus(upgrade.value, upgrade.priceStatus);
  let estimate: number | null = upgrade.estimate ?? null;
  if (upgrade.value === null && upgrade.inBuyback && priceStatus !== "known" && from.ship && to.ship && to.ship.price > from.ship.price) {
    const difference = to.ship.price - from.ship.price;
    if (difference > 0) {
      priceStatus = "estimated";
      estimate = difference;
    }
  }
  if (priceStatus !== "estimated") estimate = null;
  return {
    ...upgrade,
    fromShip: from.name,
    toShip: to.name,
    fromShipId: from.id,
    toShipId: to.id,
    shipIdSource: from.id && to.id ? "catalog" : "unresolved",
    priceStatus,
    estimate,
    estimateLabel: priceStatus === "estimated" ? STORE_ESTIMATE_LABEL : null,
    value: priceStatus === "known" ? upgrade.value : null,
  };
}

/** Every CCU side that still has no catalog id, so a miss cannot pass as a clean read. */
export function unresolvedEndpointNames(hangar: ParsedHangar): string[] {
  const names: string[] = [];
  for (const upgrade of hangar.upgrades) {
    if (!upgrade.fromShipId) names.push(upgrade.fromShip);
    if (!upgrade.toShipId) names.push(upgrade.toShip);
  }
  return names;
}

export function unresolvedEndpointWarning(names: string[]): string | null {
  if (!names.length) return null;
  const unique = [...new Set(names)];
  const noun = names.length === 1 ? "endpoint is" : "endpoints are";
  return `${names.length} CCU ${noun} not in the catalog: ${unique.join(", ")}.`;
}

function resolvePledge(pledge: ParsedPledge, ships: Ship[], seenValue: Set<string>): ParsedPledge {
  const unnamed = pledge.unknownHulls || /^\d+\s+ships?$/i.test(pledge.shipName);
  const matched = unnamed || !pledge.shipName ? null : preferLongerHull(pledge.shipName, pledge.name, ships) ?? matchShip(pledge.shipName, ships);
  const key = pledge.pledgeId || pledge.id;
  const repeated = !unnamed && pledge.value !== null && seenValue.has(key);
  if (!unnamed && pledge.value !== null) seenValue.add(key);
  const priceStatus = unnamed ? listedStatus(pledge.value, pledge.priceStatus) : repeated ? "known" : listedStatus(pledge.value, pledge.priceStatus);
  return {
    ...pledge,
    shipName: unnamed ? "" : matched?.name ?? pledge.shipName,
    multiShip: pledge.multiShip || unnamed,
    unknownHulls: unnamed,
    value: repeated ? null : pledge.value,
    samePledge: repeated,
    priceStatus,
    estimate: null,
  };
}

/** Catalog names and ids, a labeled buy-back estimate, and one price per pledge. Item ids are dropped. */
export function catalogHangar(hangar: ParsedHangar, ships: Ship[] = bundledCatalog.ships): ParsedHangar {
  const byId = new Map(ships.map((ship) => [ship.id, ship]));
  const seenValue = new Set<string>();
  return {
    pledges: hangar.pledges.map((pledge) => resolvePledge(pledge, ships, seenValue)),
    upgrades: hangar.upgrades.map((upgrade) => resolveUpgrade(upgrade, ships, byId)),
  };
}
