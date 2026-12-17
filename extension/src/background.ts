import { catalogHangar } from "../../src/hangar/catalogHangar";
import { isLadderExport, mergeExport, type HangarDiagnostics, type LadderExport } from "../../src/domain/transfer";

export { catalogHangar };
import type { SyncBody, SyncDiagnostic } from "../../src/hangar/syncTypes";
import type { PriceCatalog } from "../../src/domain/types";
import type { ParsedHangar } from "../../src/hangar/parseHangar";
import { createSyncGate, syncAllPledgePages } from "./pledgePages";
import { fetchRsiGet } from "./rsiFetch";

type MergeMessage = {
  type: "merge-snapshot";
  exportedAt: string;
  hangar?: ParsedHangar;
  buyback?: ParsedHangar;
  prices?: PriceCatalog | null;
  diagnostics?: HangarDiagnostics | null;
};

function safeDetail(error: unknown): string {
  if (!(error instanceof Error)) return "Error";
  const message = error.message.replace(/cookie/gi, "[redacted]").slice(0, 160);
  if (message.includes("<")) return error.name;
  return `${error.name}: ${message}`;
}

const syncHangar = createSyncGate(async (): Promise<SyncBody & { diagnostics: SyncDiagnostic[] }> => {
  try {
    const result = await syncAllPledgePages(fetchRsiGet);
    if (result.status === "signed-out") return { status: "signed-out", diagnostics: result.steps };
    if (result.status === "unreadable" || result.status === "failed") {
      return {
        status: "error",
        message: result.message ?? "RSI returned a page Ladder could not read as a hangar. That is a parse failure, not an empty hangar.",
        diagnostics: result.steps,
      };
    }
    const syncedAt = new Date().toISOString();
    const diagnostics: HangarDiagnostics = {
      outcome: result.outcome,
      message: result.message ?? `${result.counts.ships} ships, ${result.counts.ccus} CCUs, ${result.counts.buybacks} buy-backs.`,
      at: syncedAt,
      steps: result.steps,
      pages: result.pages,
      counts: result.counts,
      extensionVersion: chrome.runtime.getManifest().version,
    };
    const body: SyncBody & { diagnostics: SyncDiagnostic[] } = {
      status: "ok",
      outcome: result.outcome,
      syncedAt,
      pledges: [...result.hangar.pledges, ...result.buyback.pledges],
      upgrades: [...result.hangar.upgrades, ...result.buyback.upgrades],
      warnings: result.warnings,
      counts: result.counts,
      pages: result.pages,
      diagnostics: result.steps,
    };
    try {
      const stored = await chrome.storage.local.get("ladderSnapshot");
      const previous = isLadderExport(stored.ladderSnapshot) ? (stored.ladderSnapshot as LadderExport) : null;
      const next = mergeExport(previous, {
        exportedAt: syncedAt,
        hangar: result.hangar,
        buyback: result.buyback,
        diagnostics,
      });
      await chrome.storage.local.set({ ladderSnapshot: next });
    } catch {
      /* The page still receives the hangar if extension storage is unavailable. */
    }
    return body;
  } catch (error) {
    const detail = safeDetail(error);
    return {
      status: "error",
      message: `The extension failed before it could finish reading RSI (${detail}).`,
      diagnostics: [{ step: "sync", url: null, httpStatus: null, outcome: detail }],
    };
  }
});

chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
  if (message?.type === "get-snapshot") {
    chrome.storage.local.get("ladderSnapshot").then((stored) => {
      const snapshot = stored.ladderSnapshot;
      sendResponse({ snapshot: isLadderExport(snapshot) ? snapshot : null });
    });
    return true;
  }
  if (message?.type === "merge-snapshot") {
    const patch = message as MergeMessage;
    chrome.storage.local.get("ladderSnapshot").then((stored) => {
      const previous = isLadderExport(stored.ladderSnapshot) ? (stored.ladderSnapshot as LadderExport) : null;
      const next = mergeExport(previous, {
        exportedAt: patch.exportedAt,
        hangar: patch.hangar,
        buyback: patch.buyback,
        prices: patch.prices,
        diagnostics: patch.diagnostics,
      });
      chrome.storage.local.set({ ladderSnapshot: next }).then(() => sendResponse({ snapshot: next }));
    });
    return true;
  }
  if (message?.type === "sync-hangar") {
    void syncHangar().then(sendResponse);
    return true;
  }
  return undefined;
});
