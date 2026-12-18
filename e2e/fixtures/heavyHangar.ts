import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchShip } from "../../src/domain/shipMatch";
import { referenceStandalonePrice } from "../../src/domain/referencePrices";
import type { Ship } from "../../src/domain/types";

type CatalogShip = Ship;

type PledgeFile = {
  id: string;
  pledgeId: string;
  ship: string;
  shipName: string;
  name: string;
  value: number | null;
  priceStatus: "known" | "unknown";
  insurance?: string;
  inBuyback?: boolean;
  samePledge?: boolean;
};

type UpgradeFile = {
  id: string;
  name: string;
  from: string;
  to: string;
  fromShipId: string;
  toShipId: string;
  value: number | null;
  priceStatus: "known" | "unknown";
  inBuyback?: boolean;
  warbond?: boolean;
};

function asCatalog(value: unknown): CatalogShip[] {
  if (!value || typeof value !== "object" || !("ships" in value) || !Array.isArray(value.ships)) {
    throw new Error("Catalog file has no ships.");
  }
  return value.ships.filter((item): item is CatalogShip => {
    if (!item || typeof item !== "object") return false;
    const ship = item as CatalogShip;
    return typeof ship.id === "string" && typeof ship.name === "string" && typeof ship.price === "number";
  });
}

const catalogFile: unknown = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../data/ships.json"), "utf8"));
const catalog = asCatalog(catalogFile);
const priced = [...catalog].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));

function partner(index: number): CatalogShip | null {
  const from = priced[index];
  if (!from) return null;
  for (let cursor = index + 1; cursor < priced.length; cursor += 1) {
    const to = priced[cursor];
    if (to && to.price > from.price) return to;
  }
  return null;
}

const rewardNames = [
  { id: "reward-referral", shipName: "Synthetic Referral Bonus", name: "Foundation Festival Referral Bonus" },
  { id: "reward-concierge", shipName: "Synthetic Concierge Hull", name: "VIP Wing Commander" },
  { id: "reward-generic", shipName: "Synthetic Promotional Hull", name: "Promotional Reward" },
  { id: "reward-club", shipName: "Synthetic Chairman Hull", name: "Chairman Club Reward" },
];

for (const reward of rewardNames) {
  if (matchShip(reward.shipName, catalog) || referenceStandalonePrice(reward.shipName) !== null) {
    throw new Error(`${reward.shipName} unexpectedly matches the catalog.`);
  }
}

const packA = priced[0];
const packB = priced[1];
if (!packA || !packB) throw new Error("Catalog is too small for a starter pack.");

const pledges: PledgeFile[] = [
  {
    id: "pack-a",
    pledgeId: "starter-pack",
    ship: packA.name,
    shipName: packA.name,
    name: "Starter bundle",
    value: Math.floor((packA.price + packB.price) * 0.4),
    priceStatus: "known",
    insurance: "6 Month",
  },
  {
    id: "pack-b",
    pledgeId: "starter-pack",
    ship: packB.name,
    shipName: packB.name,
    name: "Starter bundle",
    value: null,
    samePledge: true,
    priceStatus: "known",
    insurance: "6 Month",
  },
];

for (const reward of rewardNames) {
  pledges.push({
    id: reward.id,
    pledgeId: reward.id,
    ship: reward.shipName,
    shipName: reward.shipName,
    name: reward.name,
    value: 0,
    priceStatus: "known",
  });
}

const standalones = priced.slice(2, 16);
for (const [index, ship] of standalones.entries()) {
  pledges.push({
    id: `lti-${index}`,
    pledgeId: `lti-${index}`,
    ship: ship.name,
    shipName: ship.name,
    name: ship.name,
    value: ship.price,
    priceStatus: "known",
    insurance: "LTI",
  });
}

const insured = priced.slice(16, 24);
for (const [index, ship] of insured.entries()) {
  pledges.push({
    id: `term-${index}`,
    pledgeId: `term-${index}`,
    ship: ship.name,
    shipName: ship.name,
    name: ship.name,
    value: ship.price,
    priceStatus: "known",
    insurance: "120 Month",
  });
}

const buybackKnown = priced.slice(24, 30);
for (const [index, ship] of buybackKnown.entries()) {
  pledges.push({
    id: `bb-ship-${index}`,
    pledgeId: `bb-ship-${index}`,
    ship: ship.name,
    shipName: ship.name,
    name: ship.name,
    value: ship.price,
    priceStatus: "known",
    inBuyback: true,
  });
}

const buybackUnknown = priced.slice(30, 36);
for (const [index, ship] of buybackUnknown.entries()) {
  pledges.push({
    id: `bb-unknown-${index}`,
    pledgeId: `bb-unknown-${index}`,
    ship: ship.name,
    shipName: ship.name,
    name: ship.name,
    value: null,
    priceStatus: "unknown",
    inBuyback: true,
  });
}

const upgrades: UpgradeFile[] = [];

function pushUpgrade(kind: "owned" | "warbond" | "buyback" | "unpriced", index: number, from: CatalogShip, to: CatalogShip): void {
  const id = kind === "unpriced" ? `unpriced-bb-${index}` : `${kind}-${index}`;
  const pricedHop = kind === "unpriced" ? null : Math.max(100, Math.floor((to.price - from.price) / 2));
  upgrades.push({
    id,
    name: kind === "warbond" ? `Warbond hop ${index}` : `Upgrade - ${from.name} to ${to.name}`,
    from: from.name,
    to: to.name,
    fromShipId: from.id,
    toShipId: to.id,
    value: pricedHop,
    priceStatus: pricedHop === null ? "unknown" : "known",
    inBuyback: kind === "buyback" || kind === "unpriced",
    warbond: kind === "warbond",
  });
}

let cursor = 0;
function takePair(): [CatalogShip, CatalogShip] | null {
  while (cursor < priced.length) {
    const from = priced[cursor];
    cursor += 1;
    if (!from) return null;
    const to = partner(cursor - 1);
    if (to) return [from, to];
  }
  return null;
}

for (let index = 0; index < 30; index += 1) {
  const pair = takePair();
  if (!pair) break;
  pushUpgrade("owned", index, pair[0], pair[1]);
}
for (let index = 0; index < 15; index += 1) {
  const pair = takePair();
  if (!pair) break;
  pushUpgrade("warbond", index, pair[0], pair[1]);
}
for (let index = 0; index < 25; index += 1) {
  const pair = takePair();
  if (!pair) break;
  pushUpgrade("buyback", index, pair[0], pair[1]);
}
for (let index = 0; index < 10; index += 1) {
  const pair = takePair();
  if (!pair) break;
  pushUpgrade("unpriced", index, pair[0], pair[1]);
}

const unpriced = upgrades.find((item) => item.id === "unpriced-bb-0");
const chainTarget = priced[priced.length - 1];
const fleetA = priced[priced.length - 2];
const fleetB = priced[priced.length - 3];
if (!unpriced || !chainTarget || !fleetA || !fleetB) throw new Error("Could not build the heavy hangar.");

const buybackPledges = pledges.filter((item) => item.inBuyback).length;
const buybackUpgrades = upgrades.filter((item) => item.inBuyback).length;

export const heavyHangar = {
  json: JSON.stringify({ pledges, upgrades }),
  pledgeCount: pledges.length,
  upgradeCount: upgrades.length,
  buybackCount: buybackPledges + buybackUpgrades,
  catalogCount: catalog.length,
  ltiName: standalones[0]?.name ?? "",
  unpricedId: unpriced.id,
  unpricedFrom: unpriced.from,
  unpricedTo: unpriced.to,
  chainTarget: chainTarget.name,
  fleetTargets: [fleetA.name, fleetB.name] as const,
  buybackShip: buybackKnown[0]?.name ?? "",
};

if (heavyHangar.pledgeCount < 40) throw new Error(`Expected about 40 ships, got ${heavyHangar.pledgeCount}.`);
if (heavyHangar.upgradeCount < 80) throw new Error(`Expected about 80 CCUs, got ${heavyHangar.upgradeCount}.`);
