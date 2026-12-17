import { normalizeRsiPayload } from "../src/domain/rsiCatalog";
import { RSI_UPGRADE_ENDPOINT, rsiShipQueryBody } from "../src/domain/rsiQuery";
import type { PriceCatalog } from "../src/domain/types";

const USER_AGENT = "Ladder/1.0";

/** One read of the public ship-upgrade catalog. Callers cache the result. */
export async function fetchRsiCatalog(): Promise<PriceCatalog> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(RSI_UPGRADE_ENDPOINT, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      body: rsiShipQueryBody(),
    });
    if (!response.ok) {
      throw new Error(`RSI responded with ${response.status}`);
    }
    const payload: unknown = await response.json();
    return normalizeRsiPayload(payload, new Date().toISOString());
  } finally {
    clearTimeout(timer);
  }
}
