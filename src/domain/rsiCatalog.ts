import { RSI_UPGRADE_ENDPOINT } from "./rsiQuery";
import { rsiImageUrl } from "./shipImage";
import type { PriceCatalog, Ship, WarbondEdition } from "./types";

const SOURCE = "RSI ship upgrade catalog (initShipUpgrade)";

type SkuRecord = {
  id?: unknown;
  title?: unknown;
  price?: unknown;
  available?: unknown;
};

type ShipRecord = {
  id?: unknown;
  name?: unknown;
  manufacturer?: { name?: unknown };
  focus?: unknown;
  flyableStatus?: unknown;
  msrp?: unknown;
  medias?: unknown;
  skus?: unknown;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function shipsFromPayload(payload: unknown): ShipRecord[] | null {
  const root = Array.isArray(payload) ? payload[0] : payload;
  const data = asRecord(asRecord(root)?.data);
  const ships = data?.ships;
  if (!Array.isArray(ships)) return null;
  return ships as ShipRecord[];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cents(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded <= 0) return null;
  return rounded;
}

function imageFromMedias(value: unknown): string | null {
  const medias = asRecord(value);
  if (!medias) return null;
  return rsiImageUrl(medias.productThumbMediumAndSmall);
}

function isWarbondTitle(title: string): boolean {
  return /warbond/i.test(title);
}

/**
 * Turn the upgrade catalog RSI returns into standard prices and the cheapest
 * available warbond edition for each ship. Historical standard SKUs priced
 * under the current value are left out: the upgrade value is `msrp`.
 */
export function normalizeRsiPayload(payload: unknown, retrievedAt: string): PriceCatalog {
  const records = shipsFromPayload(payload);
  if (!records) {
    throw new Error("RSI ship catalog did not include a ship list.");
  }

  const ships: Ship[] = [];
  const seen = new Set<string>();
  const warbonds: WarbondEdition[] = [];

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
      image: imageFromMedias(record.medias),
    });

    const skus = Array.isArray(record.skus) ? (record.skus as SkuRecord[]) : [];
    let best: WarbondEdition | null = null;
    for (const sku of skus) {
      if (sku.available !== true) continue;
      const label = text(sku.title);
      const edition = cents(sku.price);
      const skuId = text(String(sku.id ?? ""));
      if (!label || !skuId || skuId === "undefined" || edition === null) continue;
      if (!isWarbondTitle(label) || edition >= price) continue;
      const deal: WarbondEdition = { shipId: id, price: edition, label, skuId };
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
    warbonds,
  };
}

function preferDeal(next: WarbondEdition, current: WarbondEdition): boolean {
  if (next.price !== current.price) return next.price < current.price;
  const nextPlain = next.label.toLowerCase() === "warbond edition";
  const currentPlain = current.label.toLowerCase() === "warbond edition";
  if (nextPlain !== currentPlain) return nextPlain;
  return next.skuId < current.skuId;
}

export function isPriceCatalog(value: unknown): value is PriceCatalog {
  const record = asRecord(value);
  if (!record) return false;
  if (typeof record.retrievedAt !== "string" || Number.isNaN(Date.parse(record.retrievedAt))) return false;
  if (typeof record.source !== "string" || typeof record.sourceUrl !== "string") return false;
  if (!Array.isArray(record.ships) || record.ships.length === 0) return false;
  if (!Array.isArray(record.warbonds)) return false;
  return record.ships.every((ship) => {
    const item = asRecord(ship);
    if (
      !item ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.price !== "number" ||
      item.price <= 0
    ) {
      return false;
    }
    item.image = rsiImageUrl(item.image);
    return true;
  });
}
