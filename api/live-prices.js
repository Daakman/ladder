// src/domain/rsiQuery.ts
var RSI_UPGRADE_ENDPOINT = "https://robertsspaceindustries.com/pledge-store/api/upgrade/graphql";
var RSI_SHIP_QUERY = `query initShipUpgrade {
  ships {
    id
    name
    manufacturer { name }
    focus
    flyableStatus
    msrp
    medias { productThumbMediumAndSmall slideShow }
    skus { id title price available }
  }
}`;
function rsiShipQueryBody() {
  return JSON.stringify([
    {
      operationName: "initShipUpgrade",
      variables: {},
      query: RSI_SHIP_QUERY
    }
  ]);
}

// src/domain/shipImage.ts
var RSI_ORIGIN = "https://robertsspaceindustries.com";
function rsiHost(hostname) {
  const host = hostname.toLowerCase();
  return host === "robertsspaceindustries.com" || host.endsWith(".robertsspaceindustries.com");
}
function rsiImageUrl(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  let url;
  try {
    url = raw.startsWith("/") ? new URL(raw, RSI_ORIGIN) : new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !rsiHost(url.hostname)) return null;
  return url.toString();
}

// src/domain/rsiCatalog.ts
var SOURCE = "RSI ship upgrade catalog (initShipUpgrade)";
function asRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}
function shipsFromPayload(payload) {
  const root = Array.isArray(payload) ? payload[0] : payload;
  const data = asRecord(asRecord(root)?.data);
  const ships = data?.ships;
  if (!Array.isArray(ships)) return null;
  return ships;
}
function text(value) {
  return typeof value === "string" ? value.trim() : "";
}
function cents(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded <= 0) return null;
  return rounded;
}
function imageFromMedias(value) {
  const medias = asRecord(value);
  if (!medias) return null;
  return rsiImageUrl(medias.productThumbMediumAndSmall);
}
function isWarbondTitle(title) {
  return /warbond/i.test(title);
}
function normalizeRsiPayload(payload, retrievedAt) {
  const records = shipsFromPayload(payload);
  if (!records) {
    throw new Error("RSI ship catalog did not include a ship list.");
  }
  const ships = [];
  const seen = /* @__PURE__ */ new Set();
  const warbonds = [];
  for (const record of records) {
    const id = text(String(record.id ?? ""));
    const name = text(record.name);
    const price = cents(record.msrp);
    if (!id || id === "undefined" || !name || price === null || seen.has(id)) continue;
    seen.add(id);
    const manufacturer = text(record.manufacturer?.name);
    const focus = text(record.focus);
    const status = text(record.flyableStatus);
    ships.push({
      id,
      name,
      manufacturer,
      focus: focus || null,
      status: status || null,
      price,
      image: imageFromMedias(record.medias)
    });
    const skus = Array.isArray(record.skus) ? record.skus : [];
    let best = null;
    for (const sku of skus) {
      if (sku.available !== true) continue;
      const label = text(sku.title);
      const edition = cents(sku.price);
      const skuId = text(String(sku.id ?? ""));
      if (!label || !skuId || skuId === "undefined" || edition === null) continue;
      if (!isWarbondTitle(label) || edition >= price) continue;
      const deal = { shipId: id, price: edition, label, skuId };
      if (!best || preferDeal(deal, best)) best = deal;
    }
    if (best) warbonds.push(best);
  }
  ships.sort((a, b) => a.name.localeCompare(b.name));
  warbonds.sort((a, b) => {
    const left = ships.find((ship) => ship.id === a.shipId)?.name ?? a.shipId;
    const right = ships.find((ship) => ship.id === b.shipId)?.name ?? b.shipId;
    return left.localeCompare(right);
  });
  return {
    source: SOURCE,
    sourceUrl: RSI_UPGRADE_ENDPOINT,
    retrievedAt,
    ships,
    warbonds
  };
}
function preferDeal(next, current) {
  if (next.price !== current.price) return next.price < current.price;
  const nextPlain = next.label.toLowerCase() === "warbond edition";
  const currentPlain = current.label.toLowerCase() === "warbond edition";
  if (nextPlain !== currentPlain) return nextPlain;
  return next.skuId < current.skuId;
}

// server/livePrices.ts
var USER_AGENT = "Ladder/1.0";
async function fetchRsiCatalog() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2e4);
  try {
    const response = await fetch(RSI_UPGRADE_ENDPOINT, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": USER_AGENT
      },
      body: rsiShipQueryBody()
    });
    if (!response.ok) {
      throw new Error(`RSI responded with ${response.status}`);
    }
    const payload = await response.json();
    return normalizeRsiPayload(payload, (/* @__PURE__ */ new Date()).toISOString());
  } finally {
    clearTimeout(timer);
  }
}

// server/priceCache.ts
var TEN_MINUTES = 10 * 60 * 1e3;
var RETRY_GAP = 15e3;
var cached = null;
var failedAt = 0;
var pending = null;
function lastRsiCatalog() {
  return cached?.body ?? null;
}
async function loadRsiCatalog(force) {
  const now = Date.now();
  if (cached && now - cached.at < TEN_MINUTES && (!force || now - cached.at < RETRY_GAP)) {
    return cached.body;
  }
  if (!cached && now - failedAt < RETRY_GAP) {
    throw new Error("RSI price fetch failed");
  }
  if (!pending) {
    pending = fetchRsiCatalog().then((body) => {
      cached = { at: Date.now(), body };
      failedAt = 0;
      return body;
    }).catch((error) => {
      failedAt = Date.now();
      throw error;
    }).finally(() => {
      pending = null;
    });
  }
  return pending;
}

// server/livePricesHandler.ts
function fallbackBody() {
  const last = lastRsiCatalog();
  if (last) return { ...last, fallback: true };
  return {
    fallback: true,
    source: "RSI price fetch failed",
    sourceUrl: RSI_UPGRADE_ENDPOINT,
    retrievedAt: (/* @__PURE__ */ new Date()).toISOString(),
    ships: [],
    warbonds: []
  };
}
function reply(res, status, body) {
  const json = JSON.stringify(body);
  if (res && typeof res.status === "function") {
    try {
      res.status(status).json(body);
      return new Response(json, { status });
    } catch {
    }
  }
  if (res && typeof res.setHeader === "function" && typeof res.end === "function") {
    try {
      res.statusCode = status;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.setHeader("cache-control", "private, max-age=0");
      res.end(json);
      return new Response(json, { status });
    } catch {
    }
  }
  return new Response(json, {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, max-age=0" }
  });
}
async function handler(req, res) {
  try {
    const method = req?.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      return reply(res, 405, { error: "Method not allowed" });
    }
    const refresh = new URL(req?.url ?? "/", "https://ladder.local").searchParams.get("refresh") === "1";
    const body = await loadRsiCatalog(refresh);
    return reply(res, 200, body);
  } catch {
    return reply(res, 200, fallbackBody());
  }
}
export default handler;
