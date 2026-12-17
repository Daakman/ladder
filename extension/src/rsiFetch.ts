import type { FetchedPage } from "./pledgePages";

const RSI_ORIGINS = ["https://robertsspaceindustries.com/", "https://www.robertsspaceindustries.com/"];

/** GET the page the browser is already allowed to see. Ladder's server never calls this. */
export async function fetchRsiGet(url: string): Promise<FetchedPage> {
  if (!RSI_ORIGINS.some((origin) => url.startsWith(origin))) {
    throw new Error("Refusing a page outside RSI");
  }
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    redirect: "follow",
    headers: { Accept: "text/html" },
  });
  return {
    ok: response.ok,
    status: response.status,
    url: response.url,
    text: () => response.text(),
  };
}
