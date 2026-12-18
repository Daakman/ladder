import { parseMarkup, textContent, walk, type Markup } from "../hangar/markup";
import { referenceStandalonePrice } from "./referencePrices";
import { normalizeName } from "./shipMatch";
import type { HangarPledge, Ship } from "./types";

/**
 * A paid line item kept in memory only long enough to price a buy-back.
 * The parser never returns an address, payment method, card, order id, name, email, or phone.
 */
export type BillingLine = {
  title: string;
  /** Unit paid price in cents, from the line Total / Qty. Never the order Amount. */
  unitPaid: number;
  /** YYYY-MM-DD. Null when the order date was not a date. */
  orderedAt: string | null;
};

const PERSONAL =
  /@|\b(?:visa|mastercard|amex|american express|paypal|discover)\b|\bending\s+\d{2,4}\b|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b|\b\+?\d[\d\s().-]{8,}\d\b/i;

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function centsFromText(value: string): number | null {
  const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const amount = Number(match[0]);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

const MONTHS: Record<string, string> = {
  january: "01",
  jan: "01",
  february: "02",
  feb: "02",
  march: "03",
  mar: "03",
  april: "04",
  apr: "04",
  may: "05",
  june: "06",
  jun: "06",
  july: "07",
  jul: "07",
  august: "08",
  aug: "08",
  september: "09",
  sept: "09",
  sep: "09",
  october: "10",
  oct: "10",
  november: "11",
  nov: "11",
  december: "12",
  dec: "12",
};

function isoDate(value: string): string | null {
  const text = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const named =
    /^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(
      text,
    );
  if (!named) return null;
  const month = MONTHS[named[1]?.toLowerCase() ?? ""];
  const day = Number(named[2]);
  const year = Number(named[3]);
  if (!month || !Number.isInteger(day) || day < 1 || day > 31 || !Number.isInteger(year)) return null;
  return `${named[3]}-${month}-${String(day).padStart(2, "0")}`;
}

function classTokens(node: Markup): string[] {
  return (node.attrs.class ?? "").split(/\s+/).filter(Boolean);
}

function basicInfos(order: Markup): Markup | null {
  let found: Markup | null = null;
  walk(order, (node) => {
    if (!found && node.tag === "div" && classTokens(node).includes("basic-infos")) found = node;
  });
  return found;
}

/** Closed and paid, from class names on the status block only. The block's text is ignored. */
function paidClosed(infos: Markup): boolean {
  let status = false;
  let paid = false;
  walk(infos, (node) => {
    const tokens = classTokens(node);
    if (tokens.includes("status-C")) status = true;
    if (tokens.includes("payment-green")) paid = true;
  });
  return status && paid;
}

/** A date token from a time attribute or a node whose own text is only a date. */
function orderDate(infos: Markup): string | null {
  let found: string | null = null;
  walk(infos, (node) => {
    if (found) return;
    if (node.tag === "time") {
      found = isoDate(node.attrs.datetime || collapse(node.text));
      return;
    }
    const own = collapse(node.text);
    if (own) found = isoDate(own);
  });
  return found;
}

function pledgeTitle(cell: Markup): string | null {
  const title = collapse(textContent(cell));
  if (!title || /^item$/i.test(title)) return null;
  if (PERSONAL.test(title)) return null;
  return title;
}

function unitPaid(cells: Markup[]): number | null {
  const price = centsFromText(collapse(textContent(cells[1] ?? emptyCell())));
  const qty = Number(collapse(textContent(cells[2] ?? emptyCell())).replace(/[^\d.]/g, ""));
  const discount = centsFromText(collapse(textContent(cells[3] ?? emptyCell()))) ?? 0;
  const total = centsFromText(collapse(textContent(cells[4] ?? emptyCell())));
  if (total !== null && Number.isFinite(qty) && qty > 0) return Math.round(total / qty);
  if (price === null) return null;
  return Math.max(0, price - discount);
}

function emptyCell(): Markup {
  return { tag: "td", attrs: {}, children: [], text: "" };
}

function summaryRows(order: Markup): BillingLine[] {
  const lines: BillingLine[] = [];
  const infos = basicInfos(order);
  if (!infos || !paidClosed(infos)) return lines;
  const orderedAt = orderDate(infos);
  walk(order, (table) => {
    if (table.tag !== "table" || !classTokens(table).includes("billing-summary")) return;
    const rows = table.children.flatMap((body) => (body.tag === "tr" ? [body] : body.children));
    for (const row of rows) {
      if (row.tag !== "tr") continue;
      const cells = row.children.filter((cell) => cell.tag === "td");
      if (cells.length < 5) continue;
      const title = pledgeTitle(cells[0] ?? emptyCell());
      const paid = unitPaid(cells);
      if (!title || paid === null || paid < 0) continue;
      lines.push({ title, unitPaid: paid, orderedAt });
    }
  });
  return lines;
}

/**
 * Paid closed line items from billing HTML.
 * Only the summary table's title, price, quantity, discount, and total are read,
 * plus the closed/paid flags and a date token. The HTML is not returned.
 */
export function parseBillingHtml(html: string): BillingLine[] {
  const root = parseMarkup(html);
  const lines: BillingLine[] = [];
  walk(root, (node) => {
    if (node.tag !== "ul" || !classTokens(node).includes("orders-item")) return;
    for (const order of node.children) {
      if (order.tag !== "li") continue;
      lines.push(...summaryRows(order));
    }
  });
  return lines;
}

/** True when this page still has an order list, so another page may follow. The HTML is not kept. */
export function billingPageHasOrders(html: string): boolean {
  const root = parseMarkup(html);
  let found = false;
  walk(root, (node) => {
    if (found || node.tag !== "ul" || !classTokens(node).includes("orders-item")) return;
    found = node.children.some((child) => child.tag === "li");
  });
  return found;
}

function titleKey(value: string): string {
  return normalizeName(value)
    .replace(/^(?:standalone ships?|game packages?|packages?|packs?|pack|combo pack|combo)\s+/, "")
    .replace(/\s+(?:warbond|ilw|iae|lti|digital|package)$/g, "")
    .replace(/\s+10 year(?:\s+\d{4})?$/g, "")
    .replace(/\s+\d{4}$/g, "")
    .trim();
}

function titlesMatch(lineTitle: string, pledgeTitleText: string): boolean {
  const line = titleKey(lineTitle);
  const pledge = titleKey(pledgeTitleText);
  if (!line || !pledge) return false;
  return line === pledge || line.endsWith(` ${pledge}`) || pledge.endsWith(` ${line}`);
}

/** Most recent paid line on or before the reclaim date. A later order is not used. */
export function matchBillingPrice(title: string, lines: BillingLine[], reclaimAt: string | null): BillingLine | null {
  const hits = lines.filter((line) => titlesMatch(line.title, title));
  const dated = hits.filter((line) => line.orderedAt);
  const pool = reclaimAt ? dated.filter((line) => (line.orderedAt ?? "") <= reclaimAt) : dated.length ? dated : hits;
  if (!pool.length) return null;
  return [...pool].sort((left, right) => (right.orderedAt ?? "").localeCompare(left.orderedAt ?? ""))[0] ?? null;
}

type Billable = {
  name: string;
  shipName: string;
  inBuyback: boolean;
  value: number | null;
  priceStatus?: string;
  unknownHulls?: boolean;
  multiShip?: boolean;
  reclaimAt?: string | null;
  priceNote?: string | null;
  estimate?: number | null;
};

/** Copy the unit price onto a buy-back. The billing line itself is not attached. */
export function applyBillingPrices<T extends Billable>(pledges: T[], lines: BillingLine[]): T[] {
  return pledges.map((pledge) => {
    if (!pledge.inBuyback || pledge.priceStatus === "known") return pledge;
    const title = pledge.unknownHulls ? pledge.name : pledge.shipName || pledge.name;
    const match =
      matchBillingPrice(title, lines, pledge.reclaimAt ?? null) ??
      (title === pledge.name ? null : matchBillingPrice(pledge.name, lines, pledge.reclaimAt ?? null));
    if (!match) return pledge;
    const note = pledge.unknownHulls || pledge.multiShip ? "Pack · Billing price" : "Billing price";
    return { ...pledge, value: match.unitPaid, priceStatus: "known" as const, estimate: null, priceNote: note };
  });
}

export function dropStaleNotices(notices: string[]): string[] {
  return notices.filter((notice) => !/retail price difference|buy-back CCUs? use the current|store estimate \(not your paid price\)/i.test(notice));
}

/** Fill a saved buy-back that still has no price. A known or billing price is left as it is. */
export function refreshSavedBuybacks(pledges: HangarPledge[], ships: Ship[]): HangarPledge[] {
  let changed = false;
  const next = pledges.map((pledge) => {
    if (!pledge.inBuyback) return pledge;
    if (pledge.priceNote === "Billing price" || pledge.priceNote === "Pack · Billing price") return pledge;
    if (pledge.priceStatus === "known" && pledge.value !== null) return pledge;
    if (pledge.value !== null && pledge.priceStatus === "estimated") return pledge;
    const listed = ships.find((ship) => ship.id === pledge.shipId);
    const retail = listed && listed.price > 0 ? listed.price : referenceStandalonePrice(pledge.shipName);
    if (retail === null || retail <= 0) return pledge;
    changed = true;
    return { ...pledge, value: retail, priceStatus: "estimated" as const, estimate: retail, priceNote: null };
  });
  return changed ? next : pledges;
}
