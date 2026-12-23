import type { AppliedUpgrade } from "../domain/types";
import { first, hasClass, parseMarkup, textContent, walk, type Markup } from "./markup";

export type PriceStatus = "known" | "unknown" | "estimated";

export type ParsedPledge = {
  id: string;
  pledgeId: string;
  name: string;
  shipName: string;
  value: number | null;
  /** "known" includes a listed $0. "unknown" is not $0. "estimated" is unused on hulls. */
  priceStatus?: PriceStatus;
  /** Always null on a hull. Buy-back CCU estimates live on the upgrade. */
  estimate?: number | null;
  /** Several hulls, and the page did not name them. shipName is empty. */
  multiShip?: boolean;
  unknownHulls?: boolean;
  hullCount?: number | null;
  /** True when value was cleared because this pledgeId already recorded it. */
  samePledge?: boolean;
  buybackEligible: boolean | null;
  inBuyback: boolean;
  upgraded: boolean;
  /** "LTI" or a term in months, such as "120 Month". Null when the page has no insurance line. */
  insurance: string | null;
  giftable: boolean;
  warbond: boolean;
  /** Upgrade steps printed inside this pledge. Absent when the page only shows the current hull. */
  appliedUpgrades?: AppliedUpgrade[];
  /** YYYY-MM-DD from the buy-back card, when RSI printed a reclaim date. */
  reclaimAt?: string | null;
  /** "Billing price" or "Pack · Billing price" when a paid order supplied the melt. */
  priceNote?: string | null;
};

export type ParsedUpgrade = {
  id: string;
  name: string;
  fromShip: string;
  toShip: string;
  fromShipId: string | null;
  toShipId: string | null;
  /**
   * "item" ids come from hangar upgrade JSON and are not catalog ship ids.
   * "catalog" ids come from a buy-back button, and only when both sides resolved.
   * "unresolved" means at least one side has no catalog id.
   */
  shipIdSource?: "item" | "catalog" | "unresolved" | null;
  value: number | null;
  priceStatus?: PriceStatus;
  /** Store difference in cents when priceStatus is "estimated". Never 0. */
  estimate?: number | null;
  /** "store estimate (not your paid price)" when priceStatus is "estimated". */
  estimateLabel?: string | null;
  buybackEligible: boolean | null;
  inBuyback: boolean;
  insurance: string | null;
  giftable: boolean;
  warbond: boolean;
  /** YYYY-MM-DD from the buy-back card, when RSI printed a reclaim date. */
  reclaimAt?: string | null;
  /** "Billing price" when a paid order supplied this CCU's melt. */
  priceNote?: string | null;
};

export type ParsedHangar = {
  pledges: ParsedPledge[];
  upgrades: ParsedUpgrade[];
};

const UPGRADE_NAME = /^\s*upgrade\s*[-–—:]\s*(.+?)\s+to\s+(.+?)\s*$/i;
const INSURANCE_NAME = /insurance/i;

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cleanSide(value: string): string {
  return collapse(value)
    .replace(/\s+(?:bis\s+)?(?:warbond\s+|standard\s+)?edition\s*$/i, "")
    .replace(/\s+upgrade\s*$/i, "")
    .trim();
}

export function parseUpgradeName(name: string): { fromShip: string; toShip: string } | null {
  const match = collapse(name).match(UPGRADE_NAME);
  if (!match) return null;
  const fromShip = cleanSide(match[1] ?? "");
  const toShip = cleanSide(match[2] ?? "");
  if (!fromShip || !toShip) return null;
  return { fromShip, toShip };
}

function stripListingPrefix(name: string): string {
  let value = name.trim();
  let previous = "";
  while (value !== previous) {
    previous = value;
    value = value.replace(/^(?:standalone\s+ships?|game\s+packages?|packages?|packs?|warbonds?|pledges?|ship\s+upgrades?|upgrades?)\s*[-–—:]\s*/i, "").trim();
  }
  return value;
}

function cleanHullName(name: string): string {
  return collapse(stripListingPrefix(name))
    .replace(/\s+plus\s+.*\bpaint\b.*$/i, "")
    .replace(/\s+\+\s+.*\bpaint\b.*$/i, "")
    .replace(/\s+with\s+.*\bpaint\b.*$/i, "")
    .replace(/\s+[-–—]\s+upgraded\b.*$/i, "")
    .replace(/\s+upgraded$/i, "")
    .replace(/\s+[-–—]\s+\d+\s+years?\b.*$/i, "")
    .replace(/\s+[-–—]\s+lti\b.*$/i, "")
    .replace(/\s+[-–—]\s+(?:warbond|standard)\s+edition\b.*$/i, "")
    .replace(/\s+(?:warbond|standard)\s+edition$/i, "")
    .trim();
}

function isSkippableItem(name: string): boolean {
  return (
    /^(?:paints?|skins?|gear|fps|add[-\s]?ons?|hangar decorations?|posters?|coupons?|subscribers?|insurance|credits?|uec)\b/i.test(name) ||
    /\bpaint\b/i.test(name) ||
    /\binsurance\b/i.test(name) ||
    /\buec\b/i.test(name) ||
    /conversion kit/i.test(name) ||
    /digital download/i.test(name)
  );
}

/** One form everywhere: LTI, or a term in months. "10 Year" is 120 Month. */
function insuranceTerm(name: string): string | null {
  if (/\blifetime\b|\blti\b/i.test(name)) return "LTI";
  const months = name.match(/(\d+)\s*months?\b/i);
  if (months) return `${months[1]} Month`;
  const years = name.match(/(\d+)\s*years?\b/i);
  if (years) return `${Number(years[1]) * 12} Month`;
  return null;
}

export function normalizeInsurance(name: string | null | undefined): string | null {
  if (!name?.trim()) return null;
  return insuranceTerm(name) ?? name.trim();
}

function insuranceLabel(name: string): string | null {
  return insuranceTerm(name);
}

/** Insurance written on a buy-back title, such as "10 Year", when the card has no Insurance item. */
function insuranceFromText(name: string): string | null {
  return insuranceTerm(name);
}

function priceOf(value: number | null): { value: number | null; priceStatus: PriceStatus; estimate: null } {
  return { value, priceStatus: value === null ? "unknown" : "known", estimate: null };
}

function chooseInsurance(labels: string[]): string | null {
  if (labels.includes("LTI")) return "LTI";
  const unique = [...new Set(labels)];
  return unique.length ? unique.join(", ") : null;
}

function listingShipName(name: string): string {
  return stripListingPrefix(name)
    .replace(/\s+-\s+\d+\s+year\b.*$/i, "")
    .replace(/\s+-\s+lti\b.*$/i, "")
    .trim();
}

function isIgnoredListing(name: string): boolean {
  const cleaned = stripListingPrefix(name);
  return /^(?:paints?|skins?|gear|fps|add[-\s]?ons?|hangar decorations?|posters?|coupons?|subscribers?|conversion kits?)\b/i.test(cleaned) || /conversion kit/i.test(name);
}

function isGiftable(root: Markup): boolean {
  return Boolean(first(root, (node) => hasClass(node, "js-gift-v2")));
}

function isWarbondName(name: string): boolean {
  return /warbond/i.test(name);
}

function labeledValue(root: Markup, label: string): string {
  let found = "";
  walk(root, (node) => {
    if (found || node.tag !== "dl") return;
    const rows = node.children.filter((child) => child.tag === "dt" || child.tag === "dd");
    for (let index = 0; index < rows.length - 1; index += 1) {
      const term = rows[index];
      const value = rows[index + 1];
      if (term.tag === "dt" && value.tag === "dd" && collapse(textContent(term)).toLowerCase() === label.toLowerCase()) {
        found = collapse(textContent(value));
      }
    }
  });
  return found;
}

function insuranceFromCard(root: Markup): string | null {
  const labels: string[] = [];
  walk(root, (item) => {
    if (!hasClass(item, "item")) return;
    const kind = first(item, (node) => hasClass(node, "kind"));
    if (!kind || collapse(textContent(kind)).toLowerCase() !== "insurance") return;
    const title = first(item, (node) => hasClass(node, "title"));
    const label = insuranceLabel(title ? collapse(textContent(title)) : "");
    if (label) labels.push(label);
  });
  return chooseInsurance(labels);
}

function unnamedShipCount(text: string): number | null {
  const match = text.match(/^(\d+)\s+ships?(?:\s+and\s+\d+\s+items?)?$/i);
  if (!match) return null;
  const count = Number(match[1]);
  return Number.isInteger(count) && count > 0 ? count : null;
}

function hullsFromContained(text: string): { hulls: string[]; unnamed: number | null } {
  let body = collapse(text);
  if (!body || /^upgrade\b/i.test(body)) return { hulls: [], unnamed: null };
  const summary = unnamedShipCount(body);
  if (summary !== null) return { hulls: [], unnamed: summary };
  body = body.replace(/\s+and\s+\d+\s+items?$/i, "");
  const leftover = unnamedShipCount(body);
  if (leftover !== null) return { hulls: [], unnamed: leftover };
  const hulls: string[] = [];
  for (const part of body.split(/\s*,\s*|\s+\band\b\s+/i)) {
    const name = cleanHullName(part);
    if (!name || isSkippableItem(name) || /^\d+\s+items?$/i.test(name) || unnamedShipCount(name) !== null) continue;
    hulls.push(name);
  }
  return { hulls, unnamed: null };
}

function parseDollarText(value: string): number | null {
  const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const amount = Number(match[0]);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

function inputByClass(root: Markup, className: string): string {
  const element = first(root, (node) => node.tag === "input" && hasClass(node, className));
  return (element?.attrs.value ?? "").trim();
}

function readMarkedCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  return parseDollarText(trimmed);
}

function readValue(root: Markup): number | null {
  const hidden = inputByClass(root, "js-pledge-value");
  if (hidden) return parseDollarText(hidden);
  const marked = first(root, (node) => hasClass(node, "js-buyback-price") || "data-buyback-price" in node.attrs);
  if (marked) {
    const attribute = marked.attrs["data-buyback-price"]?.trim() ?? "";
    if (attribute) return readMarkedCents(attribute);
    const text = collapse(textContent(marked));
    if (text) return parseDollarText(text);
  }
  const finalPrice = first(root, (node) => hasClass(node, "final-price") && "data-value" in node.attrs);
  const cents = finalPrice?.attrs["data-value"]?.trim() ?? "";
  if (/^-?\d+$/.test(cents)) return Number(cents);
  const price = first(root, (node) => hasClass(node, "price"));
  const text = price ? collapse(textContent(price)) : "";
  return text ? parseDollarText(text) : null;
}

function buybackFlag(root: Markup): boolean | null {
  const flag = inputByClass(root, "js-pledge-not-buybackable");
  if (flag === "") return null;
  return flag === "0";
}

function shipNamesFromItems(root: Markup): string[] {
  const names: string[] = [];
  walk(root, (item) => {
    if (!hasClass(item, "item")) return;
    const kind = first(item, (node) => hasClass(node, "kind"));
    const kindText = kind ? collapse(textContent(kind)).toLowerCase() : "";
    if (kindText !== "ship" && kindText !== "vehicle") return;
    const title = first(item, (node) => hasClass(node, "title"));
    const name = cleanHullName(title ? collapse(textContent(title)) : "");
    if (name && !isSkippableItem(name)) names.push(name);
  });
  return names;
}

function hasAnyItem(root: Markup): boolean {
  return Boolean(first(root, (node) => hasClass(node, "item")));
}

type UpgradeShip = { name: string; id: string | null };

function storedItemId(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function shipsFromUpgradeJson(raw: string): { from: UpgradeShip; to: UpgradeShip; insurance: string | null } | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const body = parsed as { match_items?: unknown; target_items?: unknown };
  const insurance: string[] = [];
  const side = (value: unknown): UpgradeShip | null => {
    if (!Array.isArray(value)) return null;
    let ship: UpgradeShip | null = null;
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const name = collapse(String((item as { name?: unknown }).name ?? ""));
      if (!name) continue;
      if (INSURANCE_NAME.test(name)) {
        const label = insuranceLabel(name);
        if (label) insurance.push(label);
        continue;
      }
      // These ids are the pledge-store item ids. Buy-back buttons use catalog ship ids instead.
      if (!ship) ship = { name, id: storedItemId((item as { id?: unknown }).id) };
    }
    return ship;
  };
  const from = side(body.match_items);
  const to = side(body.target_items);
  if (!from || !to) return null;
  return { from, to, insurance: chooseInsurance(insurance) };
}

function headingName(card: Markup): string {
  const hidden = inputByClass(card, "js-pledge-name");
  if (hidden) return collapse(hidden);
  const heading = first(card, (node) => node.tag === "h3" || node.tag === "h1");
  return heading ? collapse(textContent(heading)) : "";
}

function directListItems(root: Markup, className: string): Markup[] {
  const items: Markup[] = [];
  walk(root, (node) => {
    if (node.tag !== "ul" || !hasClass(node, className)) return;
    for (const child of node.children) {
      if (child.tag === "li" && !hasClass(child, "no-buy-backs")) items.push(child);
    }
  });
  return items;
}

function itemPrice(item: Markup): number | null {
  const marked = item.attrs["data-upgrade-price"]?.trim() || item.attrs["data-value"]?.trim() || "";
  if (marked) {
    const cents = readMarkedCents(marked);
    if (cents !== null) return cents;
  }
  const price = first(item, (node) => hasClass(node, "price") || hasClass(node, "js-price") || hasClass(node, "final-price"));
  if (!price) return null;
  const attribute = price.attrs["data-value"]?.trim() ?? "";
  if (/^-?\d+$/.test(attribute)) return Number(attribute);
  const text = collapse(textContent(price));
  return text ? parseDollarText(text) : null;
}

/** Upgrade lines RSI prints inside a pack. A CCU pledge is handled separately and is not one of these. */
function appliedUpgradesFromCard(card: Markup): AppliedUpgrade[] {
  const found: AppliedUpgrade[] = [];
  const push = (fromShip: string, toShip: string, paid: number | null) => {
    if (!fromShip || !toShip) return;
    const key = `${fromShip}\n${toShip}\n${paid ?? ""}`;
    if (found.some((step) => `${step.fromShip}\n${step.toShip}\n${step.paid ?? ""}` === key)) return;
    found.push({ fromShip, toShip, paid });
  };
  walk(card, (node) => {
    if (hasClass(node, "item")) {
      const kindNode = first(node, (child) => hasClass(child, "kind"));
      const kind = kindNode ? collapse(textContent(kindNode)).toLowerCase() : "";
      if (/upgrade|^ccu$/.test(kind)) {
        const titleNode = first(node, (child) => hasClass(child, "title"));
        const named = parseUpgradeName(titleNode ? collapse(textContent(titleNode)) : "");
        if (named) push(named.fromShip, named.toShip, itemPrice(node));
      }
      const original = node.attrs["data-original-ship"]?.trim() || node.attrs["data-from-ship"]?.trim() || "";
      if (original) {
        const titleNode = first(node, (child) => hasClass(child, "title"));
        const current = cleanHullName(titleNode ? collapse(textContent(titleNode)) : "");
        if (current) push(original, current, itemPrice(node));
      }
      return;
    }
    if (hasClass(node, "upgrade-log") || hasClass(node, "js-upgrade-log") || hasClass(node, "applied-upgrade")) {
      const named = parseUpgradeName(collapse(textContent(node)));
      if (named) push(named.fromShip, named.toShip, itemPrice(node));
    }
  });
  return found;
}

function parseHangarCard(card: Markup, pledges: ParsedPledge[], upgrades: ParsedUpgrade[]): void {
  const pledgeId = inputByClass(card, "js-pledge-id");
  const name = headingName(card);
  if (!pledgeId && !name) return;
  const fromJson = shipsFromUpgradeJson(inputByClass(card, "js-upgrade-data"));
  const named = parseUpgradeName(name);
  const upgrade = fromJson ?? (named ? { from: { name: named.fromShip, id: null }, to: { name: named.toShip, id: null }, insurance: null } : null);
  const value = readValue(card);
  const eligible = buybackFlag(card);
  const giftable = isGiftable(card);
  const warbond = isWarbondName(name);
  if (upgrade) {
    const priced = priceOf(value);
    upgrades.push({
      id: pledgeId || `${upgrade.from.name}->${upgrade.to.name}`,
      name: name || `Upgrade - ${upgrade.from.name} to ${upgrade.to.name}`,
      fromShip: upgrade.from.name,
      toShip: upgrade.to.name,
      // The JSON id is a pledge-store item id. Leave it null so it cannot be read as a catalog id.
      fromShipId: null,
      toShipId: null,
      shipIdSource: "item",
      ...priced,
      buybackEligible: eligible,
      inBuyback: false,
      insurance: upgrade.insurance ?? insuranceFromCard(card) ?? insuranceFromText(name),
      giftable,
      warbond,
    });
    return;
  }
  if (isIgnoredListing(name)) return;
  const found = shipNamesFromItems(card);
  const shipNames = found.length
    ? found
    : !hasAnyItem(card) && /^(?:standalone ships?|game packages?|packages?|packs?|package)\b/i.test(name)
      ? [cleanHullName(listingShipName(name))].filter(Boolean)
      : [];
  if (!shipNames.length) return;
  const upgraded = Boolean(first(card, (node) => (node.tag === "h3" || node.tag === "span") && hasClass(node, "upgraded")));
  const insurance = insuranceFromCard(card) ?? insuranceFromText(name);
  const priced = priceOf(value);
  const appliedUpgrades = appliedUpgradesFromCard(card);
  shipNames.forEach((shipName, index) => {
    const id = shipNames.length > 1 ? `${pledgeId || name}#${index + 1}` : pledgeId || name;
    pledges.push({
      id,
      pledgeId: pledgeId || id,
      name: name || shipName,
      shipName,
      ...priced,
      multiShip: shipNames.length > 1,
      unknownHulls: false,
      hullCount: shipNames.length > 1 ? shipNames.length : null,
      samePledge: false,
      buybackEligible: eligible,
      inBuyback: false,
      upgraded,
      insurance,
      giftable,
      warbond,
      ...(appliedUpgrades.length ? { appliedUpgrades } : {}),
    });
  });
}

function buybackIdentity(card: Markup): { id: string; fromShipId: string | null; toShipId: string | null } {
  let id = card.attrs["data-pledgeid"]?.trim() ?? "";
  let fromShipId = card.attrs["data-fromshipid"]?.trim() || null;
  let toShipId = card.attrs["data-toshipid"]?.trim() || null;
  walk(card, (node) => {
    if (!id) {
      const marked = node.attrs["data-pledgeid"]?.trim() ?? "";
      const href = node.attrs.href ?? "";
      const fromHref = href.match(/\/pledge\/buyback\/(\d+)/i);
      id = marked || fromHref?.[1] || "";
    }
    fromShipId = fromShipId || node.attrs["data-fromshipid"]?.trim() || null;
    toShipId = toShipId || node.attrs["data-toshipid"]?.trim() || null;
  });
  return { id, fromShipId, toShipId };
}

function parseBuybackCard(card: Markup, pledges: ParsedPledge[], upgrades: ParsedUpgrade[]): void {
  const identity = buybackIdentity(card);
  const name = headingName(card);
  if (!identity.id && !name) return;
  const upgrade = parseUpgradeName(name);
  const listedValue = readValue(card);
  if (upgrade) {
    upgrades.push({
      id: identity.id || `${upgrade.fromShip}->${upgrade.toShip}`,
      name,
      fromShip: upgrade.fromShip,
      toShip: upgrade.toShip,
      fromShipId: identity.fromShipId,
      toShipId: identity.toShipId,
      shipIdSource: identity.fromShipId || identity.toShipId ? "catalog" : null,
      ...priceOf(listedValue),
      buybackEligible: true,
      inBuyback: true,
      insurance: insuranceFromCard(card) ?? insuranceFromText(name),
      giftable: isGiftable(card),
      warbond: isWarbondName(name),
      reclaimAt: reclaimIso(labeledValue(card, "Reclaim Date") || labeledValue(card, "Reclaim")),
    });
    return;
  }
  if (isIgnoredListing(name) || /conversion kit/i.test(name)) return;
  const containedText = labeledValue(card, "Contained");
  const contained = hullsFromContained(containedText);
  const fallback = cleanHullName(name);
  const hulls = contained.hulls.length ? contained.hulls : contained.unnamed === null && fallback && !isSkippableItem(fallback) ? [fallback] : [];
  const insurance = insuranceFromCard(card) ?? insuranceFromText(name) ?? insuranceFromText(containedText);
  const giftable = isGiftable(card);
  const warbond = isWarbondName(name);
  const upgraded = /upgraded/i.test(name);
  const priced = priceOf(listedValue);
  const appliedUpgrades = appliedUpgradesFromCard(card);
  const applied = appliedUpgrades.length ? { appliedUpgrades } : {};
  const reclaimAt = reclaimIso(labeledValue(card, "Reclaim Date") || labeledValue(card, "Reclaim"));
  const dated = reclaimAt ? { reclaimAt } : {};
  if (!hulls.length && contained.unnamed !== null) {
    const id = identity.id || name;
    pledges.push({
      id,
      pledgeId: identity.id || id,
      name: name || id,
      shipName: "",
      ...priced,
      multiShip: true,
      unknownHulls: true,
      hullCount: contained.unnamed,
      samePledge: false,
      buybackEligible: true,
      inBuyback: true,
      upgraded,
      insurance,
      giftable,
      warbond,
      ...applied,
      ...dated,
    });
    return;
  }
  if (!hulls.length) return;
  hulls.forEach((shipName, index) => {
    const id = hulls.length > 1 ? `${identity.id || name}#${index + 1}` : identity.id || shipName;
    pledges.push({
      id,
      pledgeId: identity.id || id,
      name: name || shipName,
      shipName,
      ...priced,
      multiShip: hulls.length > 1,
      unknownHulls: false,
      hullCount: hulls.length > 1 ? hulls.length : null,
      samePledge: false,
      buybackEligible: true,
      inBuyback: true,
      upgraded,
      insurance,
      giftable,
      warbond,
      ...applied,
      ...dated,
    });
  });
}

function reclaimIso(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const named =
    /^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(
      text,
    );
  if (!named) return null;
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const token = (named[1] ?? "").toLowerCase().slice(0, 3);
  const month = months.indexOf(token);
  const day = Number(named[2]);
  if (month < 0 || !Number.isInteger(day) || day < 1 || day > 31) return null;
  return `${named[3]}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseHangarHtml(html: string): ParsedHangar {
  const root = parseMarkup(html);
  const pledges: ParsedPledge[] = [];
  const upgrades: ParsedUpgrade[] = [];
  const hangarRows = directListItems(root, "list-items");
  const cards = hangarRows.length
    ? hangarRows
    : (() => {
        const rows: Markup[] = [];
        walk(root, (node) => {
          if (!hasClass(node, "row")) return;
          if (inputByClass(node, "js-pledge-name") || first(node, (child) => child.tag === "h3")) rows.push(node);
        });
        return rows;
      })();
  for (const card of cards) {
    try {
      parseHangarCard(card, pledges, upgrades);
    } catch {
      /* One unreadable card does not discard the rest of the page. */
    }
  }
  const buybacks = directListItems(root, "pledges");
  const buybackCards = buybacks.length
    ? buybacks
    : (() => {
        const articles: Markup[] = [];
        walk(root, (node) => {
          if (node.tag === "article" && (hasClass(node, "pledge") || node.attrs["data-pledgeid"])) articles.push(node);
        });
        return articles;
      })();
  for (const card of buybackCards) {
    try {
      parseBuybackCard(card, pledges, upgrades);
    } catch {
      /* Same as a hangar card: skip the bad one. */
    }
  }
  return { pledges, upgrades };
}

export function parseHangarDocument(doc: { documentElement?: { outerHTML?: string } | null }): ParsedHangar {
  return parseHangarHtml(doc.documentElement?.outerHTML ?? "");
}

function withoutNotes(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

function pageNumberFromLink(value: string | undefined): number | null {
  if (!value) return null;
  const match = /(?:\?|&)page=(\d+)/i.exec(value);
  if (!match) return null;
  const page = Number(match[1]);
  return Number.isInteger(page) && page >= 1 ? page : null;
}

/** The highest page number in RSI's pager, such as the last-page link. */
export function lastPagerPage(html: string): number | null {
  const root = parseMarkup(html);
  const pagers: Markup[] = [];
  walk(root, (node) => {
    if (hasClass(node, "pager") || hasClass(node, "js-pager") || hasClass(node, "js-pager-ajax")) pagers.push(node);
  });
  let max: number | null = null;
  for (const pager of pagers) {
    walk(pager, (node) => {
      if (node.tag !== "a") return;
      for (const page of [pageNumberFromLink(node.attrs.href), pageNumberFromLink(node.attrs.rel)]) {
        if (page !== null) max = max === null ? page : Math.max(max, page);
      }
    });
  }
  return max;
}

/** Rows in the list before paints, gear, and other non-ship items are filtered out. */
export function rawListRowCount(html: string, listClass: string): number {
  const root = parseMarkup(html);
  let count = 0;
  walk(root, (node) => {
    if (node.tag !== "ul" || !hasClass(node, listClass)) return;
    for (const child of node.children) {
      if (child.tag === "li" && !hasClass(child, "no-buy-backs")) count += 1;
    }
  });
  return count;
}

/** True when the downloaded HTML itself was rewritten by Hangar XPLORer. */
export function hangarPageWasRewritten(html: string): boolean {
  const source = withoutNotes(html);
  return /js-inventory|js-buyback-inventory|melt-col|pledge-col|HangarXPLOR|js-custom-controls|js-custom-pager/.test(source);
}

/** What an RSI response is, before treating an empty parse as an empty hangar. */
export function classifyHangarHtml(html: string): "hangar" | "sign-in" | "unreadable" | "blank" {
  const source = withoutNotes(html);
  if (/class\s*=\s*["'][^"']*\blist-items\b/i.test(source) || /<ul\b[^>]*\bpledges\b/i.test(source) || /js-pledge-id\b/.test(source) || /js-pledge-name\b/.test(source) || /data-pledgeid\s*=/.test(source)) {
    return "hangar";
  }
  const action = source.match(/<form\b[^>]*\baction\s*=\s*["']([^"']*)/i)?.[1] ?? "";
  const title = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const heading = source.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "";
  const label = `${title} ${heading}`.replace(/<[^>]+>/g, " ").toLowerCase();
  if (/<input\b[^>]*\btype\s*=\s*["']password["']/i.test(source) || /sign-in|\/login/i.test(action) || /\bsign in\b|\blog in\b/.test(label)) {
    return "sign-in";
  }
  if (/not found|access denied|bad gateway|error|just a moment/.test(label)) return "unreadable";
  return "blank";
}
