import { writeFileSync } from "node:fs";
import { fetchRsiCatalog } from "../server/livePrices";

const catalog = await fetchRsiCatalog();
const file = new URL("../data/ships.json", import.meta.url);
writeFileSync(file, JSON.stringify(catalog, null, 2) + "\n");
console.log(
  `Wrote ${catalog.ships.length} ships and ${catalog.warbonds.length} warbond editions at ${catalog.retrievedAt}`,
);
