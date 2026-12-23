import { isSyncBody, type SyncBody, type SyncProgress } from "./syncTypes";

const REQUEST = "ladder";
const RESPONSE = "ladder-extension";

export function fromThisPage(
  event: { source: unknown; origin: string; data: unknown },
  page: { self: unknown; origin: string },
): { source?: string; type?: string; result?: unknown; version?: string | null; progress?: SyncProgress } | null {
  if (event.source !== page.self || event.origin !== page.origin) return null;
  const data = event.data as { source?: string; type?: string; result?: unknown; version?: unknown; progress?: unknown };
  if (!data || data.source !== RESPONSE) return null;
  return {
    type: data.type,
    result: data.result,
    version: typeof data.version === "string" ? data.version : null,
    progress: readProgress(data.progress),
  };
}

function readProgress(value: unknown): SyncProgress | undefined {
  if (!value || typeof value !== "object") return undefined;
  const progress = value as { section?: unknown; page?: unknown; last?: unknown };
  if (progress.section !== "hangar" && progress.section !== "buy-back" && progress.section !== "billing") return undefined;
  if (typeof progress.page !== "number") return undefined;
  return { section: progress.section, page: progress.page, last: typeof progress.last === "number" ? progress.last : null };
}

function readMessage(event: MessageEvent): { source?: string; type?: string; result?: unknown; version?: string | null; progress?: SyncProgress } | null {
  return fromThisPage(event, { self: window, origin: window.location.origin });
}

export function pingExtension(timeoutMs = 800): Promise<{ version: string | null } | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: { version: string | null } | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onMessage);
      resolve(value);
    };
    const onMessage = (event: MessageEvent) => {
      const data = readMessage(event);
      if (data?.type === "pong") finish({ version: data.version ?? null });
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ source: REQUEST, type: "ping" }, window.location.origin);
    window.setTimeout(() => finish(null), timeoutMs);
  });
}

export type HangarSyncResult = (SyncBody | { status: "missing" }) & { extensionVersion: string | null };

export function cancelHangarSync(): void {
  window.postMessage({ source: REQUEST, type: "cancel-sync" }, window.location.origin);
}

/** Ask the extension to drop its cached hangar. An older extension can ignore this. */
export function clearExtensionHangar(): void {
  window.postMessage({ source: REQUEST, type: "clear-snapshot" }, window.location.origin);
}

export function requestHangarSync(options?: {
  pingMs?: number;
  syncMs?: number;
  includeBilling?: boolean;
  onProgress?: (progress: SyncProgress) => void;
}): Promise<HangarSyncResult> {
  const pingMs = options?.pingMs ?? 800;
  const syncMs = options?.syncMs ?? 180_000;
  return pingExtension(pingMs).then((present) => {
    if (!present) return { status: "missing", extensionVersion: null };
    const extensionVersion = present.version;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value: SyncBody) => {
        if (settled) return;
        settled = true;
        window.removeEventListener("message", onMessage);
        resolve({ ...value, extensionVersion });
      };
      const onMessage = (event: MessageEvent) => {
        const data = readMessage(event);
        if (data?.type === "sync-progress" && data.progress) options?.onProgress?.(data.progress);
        if (data?.type !== "sync-result") return;
        if (isSyncBody(data.result)) finish(data.result);
        else finish({ status: "error", message: "The extension returned a hangar Ladder could not read." });
      };
      window.addEventListener("message", onMessage);
      window.postMessage(
        { source: REQUEST, type: "sync-hangar", includeBilling: options?.includeBilling !== false },
        window.location.origin,
      );
      window.setTimeout(
        () => finish({ status: "error", message: "The extension didn't finish the sync. Reload it, then try Sync hangar again." }),
        syncMs,
      );
    });
  });
}
