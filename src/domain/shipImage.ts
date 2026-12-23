const RSI_ORIGIN = "https://robertsspaceindustries.com";

function rsiHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "robertsspaceindustries.com" || host.endsWith(".robertsspaceindustries.com");
}

/** Keep only https RSI media URLs. Relative /media paths resolve to the RSI origin. */
export function rsiImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = raw.startsWith("/") ? new URL(raw, RSI_ORIGIN) : new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !rsiHost(url.hostname)) return null;
  return url.toString();
}
