import raw from "../data/ships.json";
import { isPriceCatalog } from "./domain/rsiCatalog";
import type { PriceCatalog } from "./domain/types";

if (!isPriceCatalog(raw)) {
  throw new Error("data/ships.json is not a price catalog. Run npm run refresh-ships.");
}

export const bundledCatalog: PriceCatalog = raw;
