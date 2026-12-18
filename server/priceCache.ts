import type { PriceCatalog } from "../src/domain/types";
import { fetchRsiCatalog } from "./livePrices";

const TEN_MINUTES = 10 * 60 * 1000;
const RETRY_GAP = 15_000;

let cached: { at: number; body: PriceCatalog } | null = null;
let failedAt = 0;
let pending: Promise<PriceCatalog> | null = null;

/** Last successful catalog, if this process has one. */
export function lastRsiCatalog(): PriceCatalog | null {
  return cached?.body ?? null;
}

/** One in-flight RSI read. A warm result lasts 10 minutes; a manual refresh waits 15 seconds. */
export async function loadRsiCatalog(force: boolean): Promise<PriceCatalog> {
  const now = Date.now();
  if (cached && now - cached.at < TEN_MINUTES && (!force || now - cached.at < RETRY_GAP)) {
    return cached.body;
  }
  if (!cached && now - failedAt < RETRY_GAP) {
    throw new Error("RSI price fetch failed");
  }
  if (!pending) {
    pending = fetchRsiCatalog()
      .then((body) => {
        cached = { at: Date.now(), body };
        failedAt = 0;
        return body;
      })
      .catch((error: unknown) => {
        failedAt = Date.now();
        throw error;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}
