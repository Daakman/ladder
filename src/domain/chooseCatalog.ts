import { normalizeName } from "./shipMatch";
import type { PriceCatalog, Ship, WarbondEdition } from "./types";

export type PriceVia = "rsi" | "extension" | "cache" | "bundled";

export function chooseCatalog(input: {
  live: PriceCatalog | null;
  extensionCatalog: PriceCatalog | null;
  cached: PriceCatalog | null;
  bundled: PriceCatalog;
}): { catalog: PriceCatalog; via: PriceVia } {
  const priority = { rsi: 0, extension: 1, cache: 2 } as const;
  const options: { catalog: PriceCatalog; via: keyof typeof priority }[] = [];
  if (input.live) options.push({ catalog: input.live, via: "rsi" });
  if (input.extensionCatalog) options.push({ catalog: input.extensionCatalog, via: "extension" });
  if (input.cached) options.push({ catalog: input.cached, via: "cache" });

  options.sort((a, b) => {
    const time = Date.parse(b.catalog.retrievedAt) - Date.parse(a.catalog.retrievedAt);
    if (time !== 0) return time;
    return priority[a.via] - priority[b.via];
  });
  if (options[0]) return options[0];
  return { catalog: input.bundled, via: "bundled" };
}

/**
 * Live RSI prices replace the bundled row for the same ship.
 * Ships that only the bundled file still lists stay, so an off-sale hull is not dropped on refresh.
 */
export function completeCatalog(chosen: PriceCatalog, bundled: PriceCatalog): PriceCatalog {
  const ships = new Map<string, Ship>();
  for (const ship of bundled.ships) ships.set(normalizeName(ship.name), ship);
  for (const ship of chosen.ships) ships.set(normalizeName(ship.name), ship);
  const warbonds = new Map<string, WarbondEdition>();
  for (const deal of bundled.warbonds) warbonds.set(`${deal.shipId}:${deal.skuId}`, deal);
  for (const deal of chosen.warbonds) warbonds.set(`${deal.shipId}:${deal.skuId}`, deal);
  return {
    ...chosen,
    ships: [...ships.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    warbonds: [...warbonds.values()],
  };
}
