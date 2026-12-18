import { normalizeName } from "./shipMatch";

/**
 * Public RSI store standalone prices, in cents, for hulls the upgrade catalog
 * does not sell as CCU targets. Pack allocation uses these as weights only.
 * A hit here does not make the hull CCU-eligible.
 *
 * Prices are the standalone store amount, not a melt quote and not a CCU gap.
 */
const STANDALONE_PRICES: ReadonlyArray<readonly [string, number]> = [
  ["Carrack Expedition with Pisces Expedition", 64500],
  ["Carrack Expedition", 62500],
  ["Carrack with C8X", 62000],
  ["F8C Lightning", 30000],
  ["F8C Lightning Executive Edition", 30000],
  ["F7A Hornet Mk II", 17500],
  ["F7A Hornet Mk I", 17500],
  ["PTV", 1500],
  ["Idris-P Frigate", 150000],
  ["Idris-P", 150000],
  ["Idris-M", 100000],
  ["Kraken", 165000],
  ["Kraken Privateer", 200000],
  ["Javelin", 300000],
  ["890 Jump", 95000],
  ["Constellation Phoenix", 35000],
  ["Constellation Phoenix Emerald", 35000],
  ["Pioneer", 85000],
  ["Hull E", 75000],
  ["Sabre Raven", 20000],
  ["Mustang Omega", 5500],
  ["Pulse", 2500],
  ["Pulse LX", 3500],
  ["ATLS", 4000],
  ["ATLS GEO", 5500],
  ["MPUV Tractor", 4000],
  ["Ursa Medivac", 5000],
  ["Ursa Rover Fortuna", 5500],
  ["P-72 Archimedes Emerald", 4000],
];

/** Wording that is the same hull as a name above, after normalizeName. */
const PRICE_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["Carrack Expedition w/ Pisces Expedition", "Carrack Expedition with Pisces Expedition"],
  ["Carrack Expedition with C8X Pisces Expedition", "Carrack Expedition with Pisces Expedition"],
  ["Carrack Expedition w/C8X Pisces", "Carrack Expedition with Pisces Expedition"],
  ["F7A Mk II", "F7A Hornet Mk II"],
];

const BY_KEY = new Map<string, number>();
for (const [name, price] of STANDALONE_PRICES) BY_KEY.set(normalizeName(name), price);
for (const [alias, canonical] of PRICE_ALIASES) {
  const price = BY_KEY.get(normalizeName(canonical));
  if (price !== undefined) BY_KEY.set(normalizeName(alias), price);
}

/** Standalone store price in cents, or null when this name is not in the reference map. */
export function referenceStandalonePrice(name: string): number | null {
  const price = BY_KEY.get(normalizeName(name));
  return price === undefined ? null : price;
}
