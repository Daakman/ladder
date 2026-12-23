import { dropStaleNotices } from "./billing";
import { isPriceCatalog } from "./rsiCatalog";
import type { CustomOffer, HangarPledge, OwnedCcu, PriceCatalog } from "./types";

const KEY = "ladder.v1";

export type HangarSyncRecord = {
  at: string;
  ships: number;
  ccus: number;
  buybacks: number;
};

export type Persisted = {
  version: 1;
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  useBuybacks: boolean;
  /** When true, the planner may spend a store estimate for a buy-back CCU with no price you entered. */
  useStoreEstimates: boolean;
  ownedAsZero: boolean;
  optimizePledge: boolean;
  startId: string | null;
  startPledgeId: string | null;
  targetId: string | null;
  priceCache: PriceCatalog | null;
  hangarSync: HangarSyncRecord | null;
  /** Import warnings kept until the reader dismisses them. */
  notices: string[];
  /** When true, a hangar sync also reads paid billing line items for buy-back prices. */
  includeBilling: boolean;
  /** True after Clear hangar, so a cached extension snapshot is not imported again. */
  hangarCleared: boolean;
};

export function emptyPersisted(): Persisted {
  return {
    version: 1,
    custom: [],
    owned: [],
    pledges: [],
    useBuybacks: false,
    useStoreEstimates: true,
    ownedAsZero: true,
    optimizePledge: false,
    startId: null,
    startPledgeId: null,
    targetId: null,
    priceCache: null,
    hangarSync: null,
    notices: [],
    includeBilling: true,
    hangarCleared: false,
  };
}

function isSyncRecord(value: unknown): value is HangarSyncRecord {
  if (!value || typeof value !== "object") return false;
  const item = value as HangarSyncRecord;
  return (
    typeof item.at === "string" &&
    [item.ships, item.ccus, item.buybacks].every((count) => typeof count === "number" && Number.isFinite(count))
  );
}

function isOffer(value: unknown): value is CustomOffer {
  if (!value || typeof value !== "object") return false;
  const item = value as CustomOffer;
  return typeof item.id === "string" && typeof item.fromId === "string" && typeof item.toId === "string" && typeof item.price === "number" && typeof item.label === "string";
}

function isOwned(value: unknown): value is OwnedCcu {
  if (!value || typeof value !== "object") return false;
  const item = value as OwnedCcu;
  return typeof item.id === "string" && typeof item.fromId === "string" && typeof item.toId === "string" && typeof item.paid === "number" && (item.origin === "manual" || item.origin === "hangar");
}

function isPledge(value: unknown): value is HangarPledge {
  if (!value || typeof value !== "object") return false;
  const item = value as HangarPledge;
  return typeof item.id === "string" && typeof item.shipId === "string" && typeof item.name === "string";
}

export function loadPersisted(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyPersisted();
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    if (parsed.version !== 1) return emptyPersisted();
    return {
      version: 1,
      custom: Array.isArray(parsed.custom) ? parsed.custom.filter(isOffer) : [],
      owned: Array.isArray(parsed.owned) ? parsed.owned.filter(isOwned) : [],
      pledges: Array.isArray(parsed.pledges) ? parsed.pledges.filter(isPledge) : [],
      useBuybacks: parsed.useBuybacks === true,
      useStoreEstimates: parsed.useStoreEstimates !== false,
      ownedAsZero: parsed.ownedAsZero !== false,
      optimizePledge: parsed.optimizePledge === true,
      startId: typeof parsed.startId === "string" ? parsed.startId : null,
      startPledgeId: typeof parsed.startPledgeId === "string" ? parsed.startPledgeId : null,
      targetId: typeof parsed.targetId === "string" ? parsed.targetId : null,
      priceCache: isPriceCatalog(parsed.priceCache) ? parsed.priceCache : null,
      hangarSync: isSyncRecord(parsed.hangarSync) ? parsed.hangarSync : null,
      notices: dropStaleNotices(Array.isArray(parsed.notices) ? parsed.notices.filter((item): item is string => typeof item === "string") : []),
      includeBilling: parsed.includeBilling !== false,
      hangarCleared: parsed.hangarCleared === true,
    };
  } catch {
    return emptyPersisted();
  }
}

export function savePersisted(state: Persisted): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* Quota or blocked storage leaves the last saved copy in place. */
  }
}
