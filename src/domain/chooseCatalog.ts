import { rsiImageUrl } from "./shipImage";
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
function catalogKey(name: string): string {
  return normalizeName(name).replace(/^hm6\s+/, "");
}

function canonicalShip(ship: Ship): Ship {
  const name = ship.name.replace(/^HM6\s+/i, "").trim();
  const next = name && name !== ship.name ? { ...ship, name } : { ...ship };
  return { ...next, image: rsiImageUrl(next.image) };
}

export function completeCatalog(chosen: PriceCatalog, bundled: PriceCatalog): PriceCatalog {
  const ships = new Map<string, Ship>();
  for (const ship of bundled.ships) ships.set(catalogKey(ship.name), canonicalShip(ship));
  for (const ship of chosen.ships) {
    const key = catalogKey(ship.name);
    const current = ships.get(key);
    if (current && /^hm6\s+/i.test(ship.name) && !/^hm6\s+/i.test(current.name)) {
      ships.set(key, {
        ...current,
        price: ship.price,
        status: ship.status ?? current.status,
        image: rsiImageUrl(ship.image) || current.image || null,
      });
      continue;
    }
    const next = canonicalShip(ship);
    ships.set(key, { ...next, image: next.image || current?.image || null });
  }
  const warbonds = new Map<string, WarbondEdition>();
  for (const deal of bundled.warbonds) warbonds.set(`${deal.shipId}:${deal.skuId}`, deal);
  for (const deal of chosen.warbonds) warbonds.set(`${deal.shipId}:${deal.skuId}`, deal);
  return {
    ...chosen,
    ships: [...ships.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    warbonds: [...warbonds.values()],
  };
}
