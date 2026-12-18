import { useEffect, useRef, useState } from "react";
import { pingExtension, requestHangarSync, cancelHangarSync } from "../hangar/syncClient";
import { diagnosticsReport } from "../hangar/syncCopy";
import { syncDiagnostics, type SyncBody, type SyncPhase } from "../hangar/syncTypes";

type OkSync = Extract<SyncBody, { status: "ok" }>;

export function useHangarSync(initial: SyncPhase, onImported: (result: OkSync) => void) {
  const [syncPhase, setSyncPhase] = useState<SyncPhase>(initial);
  const [installedVersion, setInstalledVersion] = useState<string | null | undefined>(undefined);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<string | null>(null);
  const syncing = useRef(false);
  const onImportedRef = useRef(onImported);
  onImportedRef.current = onImported;

  useEffect(() => {
    void pingExtension().then((found) => {
      if (found) setInstalledVersion(found.version);
    });
  }, []);

  async function onSyncHangar(includeBilling = true) {
    if (syncing.current) return;
    syncing.current = true;
    setSyncPhase({ phase: "syncing", progress: null });
    try {
      const result = await requestHangarSync({
        includeBilling,
        onProgress: (progress) => setSyncPhase({ phase: "syncing", progress }),
      });
      if (result.status === "missing") {
        setInstalledVersion(undefined);
        setSyncPhase({ phase: "missing" });
        return;
      }
      setInstalledVersion(result.extensionVersion);
      if (result.status === "cancelled") {
        setSyncPhase({ phase: "cancelled" });
        setDiagnostics(
          diagnosticsReport({
            extensionVersion: result.extensionVersion,
            outcome: "cancelled",
            message: "Sync cancelled.",
            diagnostics: syncDiagnostics(result),
            counts: null,
          }),
        );
        return;
      }
      const pages = result.status === "ok" ? result.pages ?? null : null;
      const report = (outcome: string, message: string, counts: { ships: number; ccus: number; buybacks: number } | null) =>
        diagnosticsReport({
          extensionVersion: result.extensionVersion,
          outcome,
          message,
          diagnostics: syncDiagnostics(result),
          counts,
          pages,
        });
      if (pages) {
        setCoverage(
          `Hangar seen ${pages.hangar.seen} of ${pages.hangar.last ?? "?"}. Buy-backs seen ${pages.buyback.seen} of ${pages.buyback.last ?? "?"}. Outcome ${result.status === "ok" ? result.outcome ?? "ok" : "error"}.`,
        );
      }
      if (result.status === "signed-out") {
        setSyncPhase({ phase: "signed-out" });
        setDiagnostics(report("signed-out", "You are not signed in to RSI.", null));
        return;
      }
      if (result.status === "error") {
        setSyncPhase({ phase: "error", message: result.message });
        setDiagnostics(report("error", result.message, null));
        return;
      }
      onImportedRef.current(result);
      const record = { at: result.syncedAt, ...result.counts };
      const outcome = result.outcome ?? "ok";
      const kept = result.counts.ships + result.counts.ccus + result.counts.buybacks;
      const note = result.warnings.join(" ") || "The hangar read looks incomplete.";
      if (outcome === "warning" && kept === 0) setSyncPhase({ phase: "error", message: note });
      else setSyncPhase({ phase: "synced", ...record });
      setDiagnostics(report(outcome, outcome === "warning" ? note : "Sync finished.", result.counts));
    } catch {
      setSyncPhase({ phase: "error", message: "Sync failed before a result came back." });
      setDiagnostics(
        diagnosticsReport({
          extensionVersion: null,
          outcome: "error",
          message: "Sync failed before a result came back.",
          diagnostics: [],
          counts: null,
        }),
      );
    } finally {
      syncing.current = false;
    }
  }

  return {
    syncPhase,
    setSyncPhase,
    installedVersion,
    diagnostics,
    setDiagnostics,
    coverage,
    setCoverage,
    onSyncHangar,
    onCancelSync: cancelHangarSync,
  };
}
