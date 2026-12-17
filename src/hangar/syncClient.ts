import { isSyncBody, type SyncBody } from "./syncTypes";

const REQUEST = "ladder";
const RESPONSE = "ladder-extension";

export function fromThisPage(
  event: { source: unknown; origin: string; data: unknown },
  page: { self: unknown; origin: string },
): { source?: string; type?: string; result?: unknown; version?: string | null } | null {
  if (event.source !== page.self || event.origin !== page.origin) return null;
  const data = event.data as { source?: string; type?: string; result?: unknown; version?: unknown };
  if (!data || data.source !== RESPONSE) return null;
  return {
    type: data.type,
    result: data.result,
    version: typeof data.version === "string" ? data.version : null,
  };
}

function readMessage(event: MessageEvent): { source?: string; type?: string; result?: unknown; version?: string | null } | null {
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

export function requestHangarSync(options?: { pingMs?: number; syncMs?: number }): Promise<HangarSyncResult> {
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
        if (data?.type !== "sync-result") return;
        if (isSyncBody(data.result)) finish(data.result);
        else finish({ status: "error", message: "The extension returned a hangar Ladder could not read." });
      };
      window.addEventListener("message", onMessage);
      window.postMessage({ source: REQUEST, type: "sync-hangar" }, window.location.origin);
      window.setTimeout(
        () => finish({ status: "error", message: "The extension didn't finish the sync. Reload it, then try Sync hangar again." }),
        syncMs,
      );
    });
  });
}
