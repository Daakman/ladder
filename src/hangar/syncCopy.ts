import type { SyncCounts, SyncDiagnostic, SyncPhase } from "./syncTypes";

export type SyncView = {
  title: string;
  tone: "idle" | "busy" | "ok" | "problem";
  showEmpty: boolean;
  showSteps: boolean;
};

export function formatSyncTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** Text for Copy diagnostics. Counts and step names only; no cookies or pledge names. */
export function diagnosticsReport(input: {
  extensionVersion: string | null;
  outcome: string;
  message: string;
  diagnostics: SyncDiagnostic[];
  counts: SyncCounts | null;
  pages?: { hangar: { seen: number; last: number | null }; buyback: { seen: number; last: number | null } } | null;
}): string {
  const lines = [
    "Ladder hangar sync",
    `extension: ${input.extensionVersion ?? "unknown"}`,
    `outcome: ${input.outcome}`,
    `message: ${input.message}`,
    input.counts
      ? `counts: ships ${input.counts.ships}, ccus ${input.counts.ccus}, buybacks ${input.counts.buybacks}`
      : "counts: none",
  ];
  if (input.pages) {
    lines.push(`hangar pages: seen ${input.pages.hangar.seen} of ${input.pages.hangar.last ?? "unknown"}`);
    lines.push(`buy-back pages: seen ${input.pages.buyback.seen} of ${input.pages.buyback.last ?? "unknown"}`);
  }
  if (!input.diagnostics.length) lines.push("steps: extension did not send step detail");
  else {
    lines.push("steps:");
    for (const step of input.diagnostics) {
      lines.push(`- ${step.step} | HTTP ${step.httpStatus ?? "none"} | ${step.url ?? "no url"} | ${step.outcome}`);
    }
  }
  return lines.join("\n");
}

export function describeSync(phase: SyncPhase, shown: number): SyncView {
  if (phase.phase === "syncing") {
    const progress = phase.progress;
    const where = progress
      ? `Reading ${progress.section} page ${progress.page}${progress.last ? ` of ${progress.last}` : ""}…`
      : "Syncing hangar…";
    return { title: where, tone: "busy", showEmpty: false, showSteps: false };
  }
  if (phase.phase === "cancelled") {
    return { title: "Sync cancelled. The last hangar is unchanged.", tone: "idle", showEmpty: false, showSteps: false };
  }
  if (phase.phase === "missing") {
    return { title: "The extension is not reachable in this browser.", tone: "problem", showEmpty: false, showSteps: true };
  }
  if (phase.phase === "signed-out") return { title: "You are not signed in to RSI.", tone: "problem", showEmpty: false, showSteps: false };
  if (phase.phase === "error") return { title: phase.message, tone: "problem", showEmpty: false, showSteps: false };
  if (phase.phase === "synced") {
    const read = phase.ships + phase.ccus + phase.buybacks;
    if (read === 0) {
      return {
        title: "Sync finished. RSI returned no ships, CCUs, or buy-backs.",
        tone: "problem",
        showEmpty: false,
        showSteps: false,
      };
    }
    if (shown === 0) {
      return { title: "Sync finished, but nothing matched the price catalog.", tone: "problem", showEmpty: false, showSteps: false };
    }
    return { title: `Last synced ${formatSyncTime(phase.at)}`, tone: "ok", showEmpty: false, showSteps: false };
  }
  if (shown === 0) return { title: "Not synced yet", tone: "idle", showEmpty: true, showSteps: false };
  return { title: "Imported from a file", tone: "ok", showEmpty: false, showSteps: false };
}
