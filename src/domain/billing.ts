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

const NAMED_DATE =
  /(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i;

function isoFromParts(year: string, month: string, day: string): string | null {
  const named = MONTHS[month.toLowerCase()];
  const numeric = Number(month);
  const monthNumber = named ?? (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12 ? String(numeric).padStart(2, "0") : null);
  const dayNumber = Number(day);
  const yearNumber = Number(year);
  if (!monthNumber || !Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 31 || !Number.isInteger(yearNumber) || yearNumber < 1000) return null;
  return `${year}-${monthNumber}-${String(dayNumber).padStart(2, "0")}`;
}

/** A calendar date, or null. The rest of the text is discarded. */
function dateFromText(value: string): string | null {
  const text = collapse(value);
  if (!text) return null;
  const iso = /(\d{4})-(\d{2})-(\d{2})(?:$|T|\b)/.exec(text);
  if (iso && iso[1] && iso[2] && iso[3]) return isoFromParts(iso[1], iso[2], iso[3]);
  const named = NAMED_DATE.exec(text);
  if (named && named[1] && named[2] && named[3]) return isoFromParts(named[3], named[1], named[2]);
  const slash = /\b(\d{4})\/(\d{1,2})\/(\d{1,2})\b/.exec(text) ?? /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(text);
  if (!slash) return null;
  if (slash[1] && slash[1].length === 4) return isoFromParts(slash[1], slash[2] ?? "", slash[3] ?? "");
  return isoFromParts(slash[3] ?? "", slash[1] ?? "", slash[2] ?? "");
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

/** A date from a time tag or a date-marked node. Only YYYY-MM-DD is kept. */
function orderDate(infos: Markup): string | null {
  let found: string | null = null;
  walk(infos, (node) => {
    if (found) return;
    const marked = node.tag === "time" || classTokens(node).some((token) => /date|time/i.test(token));
    if (node.tag === "time") {
      found = dateFromText(node.attrs.datetime || textContent(node));
      return;
    }
    if (marked) {
      found = dateFromText(textContent(node));
      return;
    }
    const own = collapse(node.text);
    if (own) found = dateFromText(own);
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

/** Orders on this page. A shell list with no summary table counts as zero. The HTML is not kept. */
export function billingOrderCount(html: string): number {
  const root = parseMarkup(html);
  let count = 0;
  walk(root, (node) => {
    if (node.tag !== "li") return;
    let summary = false;
    walk(node, (child) => {
      if (child.tag === "table" && classTokens(child).includes("billing-summary")) summary = true;
    });
    if (summary) count += 1;
  });
  return count;
}

/** True when a link points at a later billing page. The link itself is not kept. */
export function billingHasNextPage(html: string, currentPage: number): boolean {
  const root = parseMarkup(html);
  let found = false;
  walk(root, (node) => {
    if (found || node.tag !== "a") return;
    const href = node.attrs.href ?? "";
    const page = /[?&]page=(\d+)/i.exec(href);
    const tokens = classTokens(node);
    const later = page ? Number(page[1]) > currentPage : false;
    if (later || tokens.includes("raquo") || tokens.includes("next") || (node.attrs.rel ?? "").toLowerCase() === "next") found = true;
  });
  return found;
}

/** Stop on an empty page, a short page, or a page with no later link. A full page of unpaid orders still continues. */
export function billingShouldContinue(input: { priced: number; orderRows: number; pageSize: number; hasNext: boolean }): boolean {
  if (input.orderRows <= 0) return false;
  if (input.orderRows < input.pageSize) return false;
  return input.hasNext;
}

const LISTING_PREFIX = /^(?:standalone ships?|game packages?|packages?|packs?|combo packs?|add ons?|extras|pledges?|ship upgrades?|upgrades?)\s+/;
const TRAILING_TAG = /\s+(?:warbond|ilw|iae|invictus|lti|digital|package|bis|edition|standard|insurance|\d+\s+years?|\d+\s+months?)$/;

/** Category prefixes removed. Dashes and spacing are already flattened by normalizeName. */
export function billingTitleKey(value: string): string {
  let key = normalizeName(value);
  for (let pass = 0; pass < 4; pass += 1) {
    const next = key.replace(LISTING_PREFIX, "").trim();
    if (next === key) break;
    key = next;
  }
  return key;
}

/** Exact key with trailing insurance and event tags removed. */
export function looseBillingKey(value: string): string {
  let key = billingTitleKey(value);
  for (let pass = 0; pass < 6; pass += 1) {
    const next = key.replace(TRAILING_TAG, "").trim();
    if (next === key) break;
    key = next;
  }
  return key;
}

function newest(lines: BillingLine[], reclaimAt: string | null): BillingLine | null {
  if (!lines.length) return null;
  const dated = lines.filter((line) => line.orderedAt);
  let pool = lines;
  if (reclaimAt && dated.length > 0) {
    pool = dated.filter((line) => (line.orderedAt ?? "") <= reclaimAt);
    if (!pool.length) return null;
  }
  return [...pool].sort((left, right) => (right.orderedAt ?? "").localeCompare(left.orderedAt ?? ""))[0] ?? null;
}

/**
 * Most recent paid line on or before the reclaim date.
 * A line with no readable date still matches, so a missing date does not drop the price.
 * A dated line after the reclaim date is not used.
 * A looser tag-stripped match is used only when every hit is the same title.
 */
export function matchBillingPrice(title: string, lines: BillingLine[], reclaimAt: string | null): BillingLine | null {
  const exactKey = billingTitleKey(title);
  if (!exactKey) return null;
  const exact = lines.filter((line) => billingTitleKey(line.title) === exactKey);
  const exactHit = newest(exact, reclaimAt);
  if (exactHit) return exactHit;
  const loose = looseBillingKey(title);
  if (!loose) return null;
  const looseHits = lines.filter((line) => looseBillingKey(line.title) === loose);
  const distinct = new Set(looseHits.map((line) => billingTitleKey(line.title)));
  if (distinct.size !== 1) return null;
  return newest(looseHits, reclaimAt);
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

type BillableCcu = {
  name: string;
  fromShip: string;
  toShip: string;
  inBuyback: boolean;
  value: number | null;
  priceStatus?: string;
  reclaimAt?: string | null;
  priceNote?: string | null;
  estimate?: number | null;
  estimateLabel?: string | null;
};

function upgradeKeys(upgrade: BillableCcu): string[] {
  const keys = [upgrade.name, `${upgrade.fromShip} to ${upgrade.toShip}`, `Upgrade - ${upgrade.fromShip} to ${upgrade.toShip}`];
  return keys;
}

/** Copy a paid billing amount onto a buy-back CCU. The billing line itself is not attached. */
export function applyBillingCcus<T extends BillableCcu>(upgrades: T[], lines: BillingLine[]): T[] {
  return upgrades.map((upgrade) => {
    if (!upgrade.inBuyback || upgrade.priceStatus === "known") return upgrade;
    let match: BillingLine | null = null;
    for (const key of upgradeKeys(upgrade)) {
      match = matchBillingPrice(key, lines, upgrade.reclaimAt ?? null);
      if (match) break;
    }
    if (!match) return upgrade;
    return {
      ...upgrade,
      value: match.unitPaid,
      priceStatus: "known" as const,
      estimate: null,
      estimateLabel: null,
      priceNote: "Billing price",
    };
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
