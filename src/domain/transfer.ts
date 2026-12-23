import { normalizeInsurance, type ParsedHangar, type ParsedPledge, type ParsedUpgrade, type PriceStatus } from "../hangar/parseHangar";
import { findOfficialPack } from "./packCatalog";
import { collapsePledgeValues } from "./pledgeValue";
import { referenceStandalonePrice } from "./referencePrices";
import { isPriceCatalog } from "./rsiCatalog";
import { matchShip, normalizeName, preferLongerHull } from "./shipMatch";
import type { AppliedUpgrade, HangarPledge, OwnedCcu, PriceCatalog, Ship } from "./types";

export type HangarDiagnostics = {
  outcome: string;
  message: string;
  /** When this diagnostics block was written. The same instant as the export's exportedAt. */
  at?: string;
  steps: Array<{ step: string; url: string | null; httpStatus: number | null; outcome: string }>;
  pages?: {
    hangar: { seen: number; last: number | null };
    buyback: { seen: number; last: number | null };
  };
  counts?: { ships: number; ccus: number; buybacks: number };
  extensionVersion?: string;
};

export type LadderExport = {
  kind: "ladder-hangar";
  exportedAt: string;
  pledges: ParsedPledge[];
  upgrades: ParsedUpgrade[];
  prices: PriceCatalog | null;
  /** Kept when a later price refresh merges into the same snapshot. */
  diagnostics?: HangarDiagnostics | null;
  /** Wallet store credit, in cents, when the page actually showed it. */
  storeCredit?: number | null;
};

export function isLadderExport(value: unknown): value is LadderExport {
  if (!value || typeof value !== "object") return false;
  const body = value as Record<string, unknown>;
  return body.kind === "ladder-hangar" && Array.isArray(body.pledges) && Array.isArray(body.upgrades);
}

export function emptyExport(exportedAt: string): LadderExport {
  return { kind: "ladder-hangar", exportedAt, pledges: [], upgrades: [], prices: null };
}

export function hangarExport(hangar: ParsedHangar, prices: PriceCatalog | null, exportedAt: string): LadderExport {
  return {
    kind: "ladder-hangar",
    exportedAt,
    pledges: hangar.pledges,
    upgrades: hangar.upgrades,
    prices,
  };
}

export function mergeExport(
  previous: LadderExport | null,
  patch: {
    hangar?: ParsedHangar;
    buyback?: ParsedHangar;
    prices?: PriceCatalog | null;
    exportedAt: string;
    diagnostics?: HangarDiagnostics | null;
    storeCredit?: number | null;
  },
): LadderExport {
  const base = previous ?? emptyExport(patch.exportedAt);
  let pledges = base.pledges;
  let upgrades = base.upgrades;
  if (patch.hangar) {
    pledges = [...patch.hangar.pledges.filter((item) => !item.inBuyback), ...pledges.filter((item) => item.inBuyback)];
    upgrades = [...patch.hangar.upgrades.filter((item) => !item.inBuyback), ...upgrades.filter((item) => item.inBuyback)];
  }
  if (patch.buyback) {
    pledges = [...pledges.filter((item) => !item.inBuyback), ...patch.buyback.pledges.filter((item) => item.inBuyback)];
    upgrades = [...upgrades.filter((item) => !item.inBuyback), ...patch.buyback.upgrades.filter((item) => item.inBuyback)];
  }
  return {
    kind: "ladder-hangar",
    exportedAt: patch.exportedAt,
    pledges,
    upgrades,
    prices: patch.prices === undefined ? base.prices : patch.prices,
    diagnostics: patch.diagnostics === undefined ? base.diagnostics ?? null : patch.diagnostics,
    storeCredit: patch.storeCredit === undefined ? base.storeCredit ?? null : patch.storeCredit,
  };
}

export type ImportResult = {
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  warnings: string[];
};

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function centsField(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value);
}

function priceStatusField(value: unknown, amount: number | null): PriceStatus {
  if (value === "known" || value === "unknown" || value === "estimated") return value;
  return amount === null ? "unknown" : "known";
}

function pledgeFromRaw(value: unknown): ParsedPledge | null {
  const item = record(value);
  if (!item) return null;
  const shipName = text(item.shipName) || text(item.ship);
  const name = text(item.name) || shipName;
  if (!shipName && !name) return null;
  const id = text(item.id) || name;
  return {
    id,
    pledgeId: text(item.pledgeId) || id,
    name,
    shipName: shipName || name,
    value: centsField(item.value),
    priceStatus: priceStatusField(item.priceStatus, centsField(item.value)),
    estimate: centsField(item.estimate),
    multiShip: item.multiShip === true,
    unknownHulls: item.unknownHulls === true || /^\d+\s+ships?$/i.test(shipName),
    hullCount: typeof item.hullCount === "number" ? item.hullCount : null,
    samePledge: item.samePledge === true,
    buybackEligible: typeof item.buybackEligible === "boolean" ? item.buybackEligible : null,
    inBuyback: item.inBuyback === true,
    upgraded: item.upgraded === true,
    insurance: normalizeInsurance(text(item.insurance) || null),
    giftable: item.giftable === true,
    warbond: item.warbond === true || /warbond/i.test(name),
    appliedUpgrades: appliedFromRaw(item.appliedUpgrades),
    reclaimAt: /^\d{4}-\d{2}-\d{2}$/.test(text(item.reclaimAt)) ? text(item.reclaimAt) : null,
    priceNote: text(item.priceNote) === "Billing price" || text(item.priceNote) === "Pack · Billing price" ? text(item.priceNote) : null,
  };
}

function appliedFromRaw(value: unknown): AppliedUpgrade[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const steps: AppliedUpgrade[] = [];
  for (const entry of value) {
    const item = record(entry);
    if (!item) continue;
    const fromShip = text(item.fromShip) || text(item.from);
    const toShip = text(item.toShip) || text(item.to);
    if (!fromShip || !toShip) continue;
    steps.push({ fromShip, toShip, paid: centsField(item.paid) ?? centsField(item.value) });
  }
  return steps.length ? steps : undefined;
}

function upgradeFromRaw(value: unknown): ParsedUpgrade | null {
  const item = record(value);
  if (!item) return null;
  const fromShip = text(item.fromShip) || text(item.from);
  const toShip = text(item.toShip) || text(item.to);
  if (!fromShip || !toShip) return null;
  const paid = centsField(item.paid) ?? centsField(item.value);
  const id = text(item.id) || `${fromShip}->${toShip}`;
  return {
    id,
    name: text(item.name) || `Upgrade - ${fromShip} to ${toShip}`,
    fromShip,
    toShip,
    fromShipId: text(item.fromShipId) || null,
    toShipId: text(item.toShipId) || null,
    shipIdSource: item.shipIdSource === "item" || item.shipIdSource === "catalog" || item.shipIdSource === "unresolved" ? item.shipIdSource : null,
    value: paid,
    priceStatus: priceStatusField(item.priceStatus, paid),
    estimate: centsField(item.estimate),
    buybackEligible: typeof item.buybackEligible === "boolean" ? item.buybackEligible : null,
    inBuyback: item.inBuyback === true,
    insurance: normalizeInsurance(text(item.insurance) || null),
    giftable: item.giftable === true,
    warbond: item.warbond === true || /warbond/i.test(text(item.name) || `${fromShip} ${toShip}`),
    reclaimAt: /^\d{4}-\d{2}-\d{2}$/.test(text(item.reclaimAt)) ? text(item.reclaimAt) : null,
    priceNote: text(item.priceNote) === "Billing price" ? "Billing price" : null,
  };
}

export function parseTransfer(textValue: string): { hangar: ParsedHangar; prices: PriceCatalog | null } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textValue);
  } catch {
    return { error: "That text is not JSON." };
  }
  const body = record(parsed);
  if (!body) return { error: "The file needs an object with pledges and upgrades." };
  const pledgeList = Array.isArray(body.pledges) ? body.pledges : [];
  const upgradeList = Array.isArray(body.upgrades) ? body.upgrades : [];
  const pledges = pledgeList.map(pledgeFromRaw).filter((item): item is ParsedPledge => item !== null);
  const upgrades = upgradeList.map(upgradeFromRaw).filter((item): item is ParsedUpgrade => item !== null);
  if (!pledges.length && !upgrades.length && !isPriceCatalog(body.prices)) {
    return { error: "No pledges, upgrades, or prices were found in that file." };
  }
  return {
    hangar: { pledges, upgrades },
    prices: isPriceCatalog(body.prices) ? body.prices : null,
  };
}

function resolveShip(name: string, explicitId: string | null, ships: Ship[], byId: Map<string, Ship>): Ship | null {
  const exact = ships.find((ship) => normalizeName(ship.name) === normalizeName(name)) ?? null;
  if (referenceStandalonePrice(name) !== null && !exact) return null;
  const named = matchShip(name, ships);
  if (explicitId && byId.has(explicitId)) {
    const identified = byId.get(explicitId) ?? null;
    // Buy-back buttons carry catalog ship ids. Hangar upgrade JSON carries pledge-store item ids.
    // Trust the id when it agrees with the name, or when the name does not match a catalog ship.
    if (identified && (!named || named.id === identified.id)) return identified;
  }
  return named;
}

export function importHangar(hangar: ParsedHangar, ships: Ship[]): ImportResult {
  const byId = new Map(ships.map((ship) => [ship.id, ship]));
  const warnings: string[] = [];
  const pledges: HangarPledge[] = [];
  const owned: OwnedCcu[] = [];
  let unknownBuybackShips = 0;
  const unnamedPacks: string[] = [];

  for (const pledge of hangar.pledges) {
    if (pledge.unknownHulls || /^\d+\s+ships?$/i.test(pledge.shipName)) {
      const pack = findOfficialPack(pledge.name) ?? findOfficialPack(pledge.shipName);
      const expanded = pack ? expandOfficialPack(pledge, pack.ships, pack.retail, ships) : [];
      if (expanded.length) {
        pledges.push(...expanded);
        continue;
      }
      unnamedPacks.push(pledge.name || pledge.pledgeId);
      continue;
    }
    let listed = pledge.value;
    let priceStatus = pledge.priceStatus ?? (listed === null ? "unknown" : "known");
    if (listed !== null && listed < 0) {
      warnings.push(`“${pledge.shipName || pledge.name}” had a negative price. Ladder ignored that price.`);
      listed = null;
      priceStatus = "unknown";
    }
    const ship = preferLongerHull(pledge.shipName, pledge.name, ships) ?? resolveShip(pledge.shipName, null, ships, byId);
    if (pledge.inBuyback && (listed === null || priceStatus === "unknown")) {
      const retail = ship && ship.price > 0 ? ship.price : referenceStandalonePrice(pledge.shipName);
      if (retail !== null && retail > 0) {
        listed = retail;
        priceStatus = "estimated";
      }
    }
    if (pledge.inBuyback && priceStatus === "unknown") unknownBuybackShips += 1;
    if (!ship) {
      pledges.push({
        id: pledge.id,
        pledgeId: pledge.pledgeId,
        name: pledge.name,
        shipId: "",
        shipName: pledge.shipName,
        inBuyback: pledge.inBuyback,
        buybackEligible: pledge.buybackEligible,
        upgraded: pledge.upgraded,
        value: pledge.samePledge ? null : listed,
        priceStatus: pledge.samePledge ? "known" : priceStatus,
        estimate: priceStatus === "estimated" ? listed : null,
        multiShip: pledge.multiShip,
        unknownHulls: false,
        hullCount: pledge.hullCount,
        samePledge: pledge.samePledge,
        insurance: pledge.insurance,
        giftable: pledge.giftable,
        warbond: pledge.warbond,
        ccuEligible: false,
        appliedUpgrades: pledge.appliedUpgrades,
        reclaimAt: pledge.reclaimAt ?? null,
        priceNote: pledge.priceNote ?? null,
      });
      continue;
    }
    pledges.push({
      id: pledge.id,
      pledgeId: pledge.pledgeId,
      name: pledge.name,
      shipId: ship.id,
      shipName: ship.name,
      inBuyback: pledge.inBuyback,
      buybackEligible: pledge.buybackEligible,
      upgraded: pledge.upgraded,
      value: pledge.samePledge ? null : listed,
      priceStatus: pledge.samePledge ? "known" : priceStatus,
      estimate: priceStatus === "estimated" ? listed : null,
      multiShip: pledge.multiShip,
      unknownHulls: false,
      hullCount: pledge.hullCount,
      samePledge: pledge.samePledge,
      insurance: pledge.insurance,
      giftable: pledge.giftable,
      warbond: pledge.warbond,
      appliedUpgrades: pledge.appliedUpgrades,
      reclaimAt: pledge.reclaimAt ?? null,
      priceNote: pledge.priceNote ?? null,
    });
  }

  for (const upgrade of hangar.upgrades) {
    const from = resolveShip(upgrade.fromShip, upgrade.shipIdSource === "item" ? null : upgrade.fromShipId, ships, byId);
    const to = resolveShip(upgrade.toShip, upgrade.shipIdSource === "item" ? null : upgrade.toShipId, ships, byId);
    if (!from || !to) {
      warnings.push(`Could not match the CCU “${upgrade.name}” to catalog ships.`);
      continue;
    }
    if (from.id === to.id) continue;
    let paid: number | null = upgrade.priceStatus === "estimated" ? upgrade.estimate ?? null : upgrade.value;
    if (paid !== null && paid < 0) {
      warnings.push(`CCU “${upgrade.name}” had a negative price. Ladder left it out.`);
      continue;
    }
    let estimated = upgrade.priceStatus === "estimated";
    let unpriced = false;
    if (paid === null) {
      if (!upgrade.inBuyback || upgrade.priceStatus === "known") {
        warnings.push(`CCU “${upgrade.name}” has no price. Ladder left it out rather than use $0.`);
        continue;
      }
      const gap = Math.max(0, to.price - from.price);
      paid = gap;
      estimated = true;
      unpriced = false;
    }
    if (paid < 0) continue;
    owned.push({
      id: upgrade.id,
      fromId: from.id,
      toId: to.id,
      paid,
      origin: "hangar",
      inBuyback: upgrade.inBuyback,
      label: upgrade.name,
      estimated,
      estimate: estimated ? paid : null,
      unpriced,
      warbond: upgrade.warbond,
      giftable: upgrade.giftable,
      priceNote: upgrade.priceNote ?? null,
    });
  }

  if (unknownBuybackShips > 0) {
    warnings.push(
      `${unknownBuybackShips} buy-back ${unknownBuybackShips === 1 ? "ship has" : "ships have"} no price on RSI's list. ${unknownBuybackShips === 1 ? "Its value stays" : "Their values stay"} unknown.`,
    );
  }
  if (unnamedPacks.length > 0) {
    warnings.push(
      `${unnamedPacks.length} ${unnamedPacks.length === 1 ? "pack lists" : "packs list"} several hulls without naming them (${unnamedPacks.join(", ")}). Ladder did not import ${unnamedPacks.length === 1 ? "it" : "them"} as ships.`,
    );
  }

  return { pledges: collapsePledgeValues(pledges), owned, warnings };
}

function expandOfficialPack(pledge: ParsedPledge, shipNames: string[], retail: number, ships: Ship[]): HangarPledge[] {
  const hulls = shipNames.map((name) => ({ name, ship: matchShip(name, ships) }));
  if (!hulls.some((hull) => hull.ship)) return [];
  let listed = pledge.value;
  let priceStatus = pledge.priceStatus ?? (listed === null ? "unknown" : "known");
  if (listed !== null && listed < 0) {
    listed = null;
    priceStatus = "unknown";
  }
  if (listed === null || priceStatus === "unknown") {
    const catalogSum = hulls.reduce((total, hull) => total + (hull.ship?.price ?? 0), 0);
    listed = retail > 0 ? retail : catalogSum;
    priceStatus = "estimated";
  }
  return hulls.map((hull, index) => ({
    id: `${pledge.id}#${index + 1}`,
    pledgeId: pledge.pledgeId || pledge.id,
    name: pledge.name,
    shipId: hull.ship?.id ?? "",
    shipName: hull.ship?.name ?? hull.name,
    inBuyback: pledge.inBuyback,
    buybackEligible: pledge.buybackEligible,
    upgraded: pledge.upgraded,
    value: index === 0 ? listed : null,
    priceStatus,
    estimate: priceStatus === "estimated" ? listed : null,
    multiShip: true,
    unknownHulls: false,
    hullCount: hulls.length,
    samePledge: index > 0,
    insurance: pledge.insurance,
    giftable: pledge.giftable,
    warbond: pledge.warbond,
    ccuEligible: Boolean(hull.ship),
    appliedUpgrades: pledge.appliedUpgrades,
    reclaimAt: pledge.reclaimAt ?? null,
    priceNote: pledge.priceNote ?? null,
  }));
}
