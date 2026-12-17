import type { PriceCatalog } from "./types";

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
