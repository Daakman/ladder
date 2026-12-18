import type { ParsedHangar, ParsedPledge, ParsedUpgrade } from "./parseHangar";

export type SyncCounts = {
  ships: number;
  ccus: number;
  buybacks: number;
};

/** A sync step safe to copy: no cookies, page HTML, or pledge names. */
export type SyncDiagnostic = {
  step: string;
  url: string | null;
  httpStatus: number | null;
  outcome: string;
};

export function syncDiagnostics(value: unknown): SyncDiagnostic[] {
  if (!value || typeof value !== "object") return [];
  const raw = (value as { diagnostics?: unknown }).diagnostics;
  if (!Array.isArray(raw)) return [];
  const steps: SyncDiagnostic[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const step = (item as { step?: unknown }).step;
    const outcome = (item as { outcome?: unknown }).outcome;
    if (typeof step !== "string" || typeof outcome !== "string") continue;
    const url = (item as { url?: unknown }).url;
    const httpStatus = (item as { httpStatus?: unknown }).httpStatus;
    steps.push({
      step,
      outcome,
      url: typeof url === "string" ? url : null,
      httpStatus: typeof httpStatus === "number" ? httpStatus : null,
    });
  }
  return steps;
}

export type SyncProgress = {
  section: "hangar" | "buy-back" | "billing";
  page: number;
  last: number | null;
};

export type SyncBody =
  | { status: "signed-out" }
  | { status: "cancelled" }
  | { status: "error"; message: string }
  | {
      status: "ok";
      syncedAt: string;
      pledges: ParsedPledge[];
      upgrades: ParsedUpgrade[];
      warnings: string[];
      counts: SyncCounts;
      /** Present when the read finished. "warning" means the pages or the kept items look incomplete. */
      outcome?: "ok" | "warning";
      pages?: {
        hangar: { seen: number; last: number | null };
        buyback: { seen: number; last: number | null };
      };
    };

export type SyncPhase =
  | { phase: "idle" }
  | { phase: "missing" }
  | { phase: "signed-out" }
  | { phase: "syncing"; progress?: SyncProgress | null }
  | { phase: "cancelled" }
  | { phase: "error"; message: string }
  | ({ phase: "synced" } & SyncCounts & { at: string });

function isShipHull(pledge: ParsedPledge): boolean {
  return !pledge.unknownHulls && !/^\d+\s+ships?$/i.test(pledge.shipName) && pledge.shipName.trim() !== "";
}

export function syncCounts(hangar: ParsedHangar, buyback: ParsedHangar): SyncCounts {
  return {
    ships: hangar.pledges.filter(isShipHull).length,
    ccus: hangar.upgrades.length,
    buybacks: buyback.pledges.length + buyback.upgrades.length,
  };
}

export function isSyncBody(value: unknown): value is SyncBody {
  if (!value || typeof value !== "object") return false;
  const body = value as { status?: unknown };
  if (body.status === "signed-out" || body.status === "cancelled") return true;
  if (body.status === "error") return typeof (body as { message?: unknown }).message === "string";
  if (body.status !== "ok") return false;
  const ok = body as {
    syncedAt?: unknown;
    pledges?: unknown;
    upgrades?: unknown;
    warnings?: unknown;
    counts?: { ships?: unknown; ccus?: unknown; buybacks?: unknown };
  };
  return (
    typeof ok.syncedAt === "string" &&
    Array.isArray(ok.pledges) &&
    Array.isArray(ok.upgrades) &&
    Array.isArray(ok.warnings) &&
    typeof ok.counts?.ships === "number" &&
    typeof ok.counts.ccus === "number" &&
    typeof ok.counts.buybacks === "number"
  );
}
