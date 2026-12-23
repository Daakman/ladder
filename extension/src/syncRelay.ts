/** Turns a page message into a runtime message, then the reply the page is waiting for. */
export async function relayPageMessage(
  data: unknown,
  sendRuntime: (message: { type: string; includeBilling?: boolean }) => Promise<unknown>,
  info?: { version?: string },
): Promise<Record<string, unknown> | null> {
  if (!data || typeof data !== "object") return null;
  const message = data as { source?: unknown; type?: unknown; includeBilling?: unknown };
  if (message.source !== "ladder" || typeof message.type !== "string") return null;
  if (message.type === "ping") {
    return { source: "ladder-extension", type: "pong", version: info?.version ?? null };
  }
  if (message.type === "cancel-sync") {
    await sendRuntime({ type: "cancel-sync" });
    return { source: "ladder-extension", type: "cancel-ack" };
  }
  if (message.type === "sync-hangar") {
    const result = await sendRuntime({ type: "sync-hangar", includeBilling: message.includeBilling !== false });
    return { source: "ladder-extension", type: "sync-result", result };
  }
  if (message.type === "clear-snapshot") {
    await sendRuntime({ type: "clear-snapshot" });
    return { source: "ladder-extension", type: "clear-ack" };
  }
  if (message.type === "request-snapshot") {
    const response = await sendRuntime({ type: "get-snapshot" });
    const snapshot =
      response && typeof response === "object" ? ((response as { snapshot?: unknown }).snapshot ?? null) : null;
    return { source: "ladder-extension", type: "snapshot", snapshot };
  }
  return null;
}
