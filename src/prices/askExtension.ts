const REQUEST = "ladder";
const RESPONSE = "ladder-extension";

export type ExtensionSnapshot = {
  prices?: unknown;
  pledges?: unknown;
  upgrades?: unknown;
  exportedAt?: unknown;
};

export function askExtension(timeoutMs = 700): Promise<ExtensionSnapshot | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: ExtensionSnapshot | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onMessage);
      resolve(value);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string; snapshot?: ExtensionSnapshot | null };
      if (!data || data.source !== RESPONSE || data.type !== "snapshot") return;
      finish(data.snapshot ?? null);
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ source: REQUEST, type: "request-snapshot" }, window.location.origin);
    window.setTimeout(() => finish(null), timeoutMs);
  });
}
