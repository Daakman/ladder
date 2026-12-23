import { buildGraph } from "./edges";
import { rememberPlan } from "./planCache";
import { findRoutes, shortestPath } from "./pathfind";
import { planningCosts, type PlanningCost } from "./packShare";
import { OFF_SALE_NOTE, shipForSale } from "./sale";
import type { CustomOffer, HangarPledge, OwnedCcu, Route, Ship, Step, WarbondEdition } from "./types";

/** New money ignores hangar CCUs you already paid for. Total cost counts that price. */
export type ChainGoal = "new-money" | "total";

export type PlanStep = {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  kind: Step["kind"];
  label: string;
  cost: number;
  buy: boolean;
  ownedId?: string;
  paid?: number;
};

export type ApplyPlan = {
  startId: string;
  startName: string;
  targetId: string;
  targetName: string;
  pledge: { id: string; name: string } | null;
  /** Where the starting hull comes from. Hangar wins a tie against a buy-back. */
  startSource: "hangar" | "buy-back" | "catalog";
  steps: PlanStep[];
  total: number;
  direct: number;
  savings: number;
  /** Cash still to pay: new CCUs, plus a catalog starter you do not own yet. */
  newMoney: number;
  /** Starting hull, owned CCUs you already paid for, buy-back repurchase, and new CCUs. */
  totalCost: number;
  /** Buy-back hull and buy-back CCUs. A missing scraped price uses the catalog, not $0. */
  credit: number;
  hullCost: number;
  hullEstimated: boolean;
};

export type PlanResult = {
  best: ApplyPlan | null;
  alternatives: ApplyPlan[];
  note: string | null;
  /** The target is not currently for sale. The chain is still computed. */
  offSale?: boolean;
};

export type PlanInput = {
  ships: Ship[];
  warbonds: WarbondEdition[];
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  targetId: string | null;
  /** Ship to upgrade. Null asks Ladder to try every hangar pledge. */
  startId: string | null;
  /** One hangar pledge, when the owner picked that pledge instead of a ship. */
  pledgeId?: string | null;
  ownedAsZero: boolean;
  useBuybacks: boolean;
  /** When set, this chooses whether owned hangar CCUs cost nothing new or the price you paid. */
  goal?: ChainGoal;
  /** A catalog start is a ship you do not own yet. It does not attach a hangar pledge. */
  catalogStart?: boolean;
  /** When true, buy-back CCUs with no price you entered may use the store estimate. */
  useEstimates?: boolean;
};

function usablePledge(pledge: HangarPledge, useBuybacks: boolean): boolean {
  return useBuybacks || !pledge.inBuyback;
}

function pickPledge(pledges: HangarPledge[], shipId: string): HangarPledge | null {
  const matches = pledges.filter((pledge) => pledge.shipId === shipId);
  matches.sort((a, b) => Number(a.inBuyback) - Number(b.inBuyback) || a.id.localeCompare(b.id));
  return matches[0] ?? null;
}

function toPlan(
  route: Route,
  start: Ship,
  target: Ship,
  pledge: HangarPledge | null,
  names: Map<string, string>,
  hull: PlanningCost | null,
): ApplyPlan {
  const direct = target.price - start.price;
  const steps = route.steps.map((step) => ({
    fromId: step.fromId,
    toId: step.toId,
    fromName: names.get(step.fromId) ?? step.fromId,
    toName: names.get(step.toId) ?? step.toId,
    kind: step.kind,
    label: step.label,
    cost: step.cost,
    buy: step.kind !== "owned",
    ownedId: step.kind === "owned" || step.kind === "buyback" ? step.refId : undefined,
    paid: step.paid,
  }));
  const hullCost = hull ? hull.cost : start.price;
  const buybackHull = pledge?.inBuyback ? hullCost : 0;
  const hangarHull = pledge && !pledge.inBuyback ? hullCost : 0;
  const catalogHull = pledge ? 0 : start.price;
  let newMoney = catalogHull;
  let credit = buybackHull;
  let ownedPaid = 0;
  for (const step of steps) {
    if (step.kind === "owned") ownedPaid += step.paid ?? step.cost;
    else if (step.kind === "buyback") credit += step.cost;
    else newMoney += step.cost;
  }
  const totalCost = newMoney + credit + ownedPaid + hangarHull;
  return {
    startId: start.id,
    startName: start.name,
    targetId: target.id,
    targetName: target.name,
    pledge: pledge ? { id: pledge.id, name: pledge.name } : null,
    startSource: pledge?.inBuyback ? "buy-back" : pledge ? "hangar" : "catalog",
    steps,
    total: route.total,
    direct,
    savings: target.price - totalCost,
    newMoney,
    totalCost,
    credit,
    hullCost,
    hullEstimated: hull?.estimated === true,
  };
}

function planScore(plan: ApplyPlan, goal: ChainGoal): number {
  return goal === "new-money" ? plan.newMoney : plan.totalCost;
}

function startRank(plan: ApplyPlan): number {
  if (plan.startSource === "hangar") return 0;
  if (plan.startSource === "buy-back") return 1;
  return 2;
}

/** Equal new-money routes take the lower total cost, then an active hangar start over a buy-back. */
function betterPlan(next: ApplyPlan, current: ApplyPlan, goal: ChainGoal): boolean {
  const nextScore = planScore(next, goal);
  const currentScore = planScore(current, goal);
  if (nextScore !== currentScore) return nextScore < currentScore;
  if (next.totalCost !== current.totalCost) return next.totalCost < current.totalCost;
  if (startRank(next) !== startRank(current)) return startRank(next) < startRank(current);
  if (next.total !== current.total) return next.total < current.total;
  const nextBuys = next.steps.filter((step) => step.buy).length;
  const currentBuys = current.steps.filter((step) => step.buy).length;
  if (nextBuys !== currentBuys) return nextBuys < currentBuys;
  if (next.steps.length !== current.steps.length) return next.steps.length < current.steps.length;
  return (next.pledge?.id ?? "").localeCompare(current.pledge?.id ?? "") < 0;
}

function upgradeKey(input: PlanInput): string {
  return [
    input.goal ?? "",
    input.ownedAsZero ? "1" : "0",
    input.useBuybacks ? "1" : "0",
    input.catalogStart ? "1" : "0",
    input.useEstimates ? "1" : "0",
    input.targetId ?? "",
    input.startId ?? "",
    input.pledgeId ?? "",
    input.ships.map((ship) => `${ship.id}:${ship.price}`).join(","),
    input.pledges.map((pledge) => `${pledge.id}:${pledge.shipId}:${pledge.value ?? ""}:${pledge.inBuyback ? 1 : 0}`).join(","),
    input.owned.map((item) => `${item.id}:${item.fromId}:${item.toId}:${item.paid}:${item.inBuyback ? 1 : 0}:${item.estimated ? 1 : 0}`).join(","),
    input.warbonds.map((deal) => `${deal.shipId}:${deal.price}`).join(","),
    input.custom.map((offer) => `${offer.id}:${offer.price}`).join(","),
  ].join("\n");
}

export function planUpgrade(input: PlanInput): PlanResult {
  const result = rememberPlan(upgradeKey(input), () => computeUpgrade(input));
  const best = result.best;
  if (!best || best.targetId !== input.targetId) return result;
  if (!input.useBuybacks && (best.startSource === "buy-back" || best.steps.some((step) => step.kind === "buyback"))) {
    return computeUpgrade(input);
  }
  const alternatives = result.alternatives.filter((alt) => sameRouteScope(alt, best, input.useBuybacks));
  return alternatives.length === result.alternatives.length ? result : { ...result, alternatives };
}

function computeUpgrade(input: PlanInput): PlanResult {
  const ships = new Map(input.ships.map((ship) => [ship.id, ship]));
  const names = new Map(input.ships.map((ship) => [ship.id, ship.name]));
  if (!input.targetId) return { best: null, alternatives: [], note: null };
  const target = ships.get(input.targetId);
  if (!target) {
    return { best: null, alternatives: [], note: "That target ship is not in the price catalog." };
  }

  const pledges = input.pledges.filter((pledge) => {
    if (pledge.ccuEligible === false || !ships.has(pledge.shipId)) return false;
    return usablePledge(pledge, input.useBuybacks);
  });
  const starts = new Map<string, Array<HangarPledge | null>>();
  const addStart = (shipId: string, pledge: HangarPledge | null) => {
    const group = starts.get(shipId) ?? [];
    if (pledge === null) {
      starts.set(shipId, [null]);
      return;
    }
    if (!group.some((item) => item?.id === pledge.id)) group.push(pledge);
    starts.set(shipId, group);
  };
  if (input.catalogStart && input.startId) {
    if (!ships.has(input.startId)) return { best: null, alternatives: [], note: "That starting ship is not in the price catalog." };
    addStart(input.startId, null);
  } else if (input.pledgeId) {
    const chosen = pledges.find((pledge) => pledge.id === input.pledgeId);
    if (chosen) addStart(chosen.shipId, chosen);
    else if (pledges.length) {
      for (const pledge of pledges) addStart(pledge.shipId, pledge);
    } else if (input.startId && ships.has(input.startId) && input.catalogStart) addStart(input.startId, null);
    else return { best: null, alternatives: [], note: "That starting ship is not in the price catalog." };
  } else if (input.startId) {
    if (!ships.has(input.startId)) {
      return { best: null, alternatives: [], note: "That starting ship is not in the price catalog." };
    }
    const pledge = pickPledge(pledges, input.startId);
    if (pledge) addStart(input.startId, pledge);
    else if (input.catalogStart || pledges.length === 0) addStart(input.startId, null);
    else {
      for (const item of pledges) addStart(item.shipId, item);
    }
  } else if (pledges.length) {
    for (const pledge of pledges) addStart(pledge.shipId, pledge);
  } else {
    return { best: null, alternatives: [], note: "Pick the ship you have, or import a hangar." };
  }

  const useEstimates = input.useEstimates === true;
  const goal: ChainGoal = input.goal ?? (input.ownedAsZero ? "new-money" : "total");
  const hullCosts = planningCosts(input.pledges, input.ships);
  const ownedAsZero = input.goal === "new-money" ? true : input.goal === "total" ? false : input.ownedAsZero;
  const owned = input.owned.filter((item) => (input.useBuybacks || !item.inBuyback) && (!item.estimated || useEstimates) && !item.unpriced);
  const graph = buildGraph({
    ships: input.ships,
    warbonds: input.warbonds,
    custom: input.custom,
    owned,
    ownedAsZero,
    useEstimates,
  });

  let best: ApplyPlan | null = null;
  let winner: { start: Ship; pledge: HangarPledge | null } | null = null;
  let sawTooExpensive = false;

  for (const [startId, group] of starts) {
    const start = ships.get(startId);
    if (!start) continue;
    if (target.price <= start.price) {
      sawTooExpensive = true;
      continue;
    }
    const route = shortestPath(graph, start.id, target.id);
    if (!route) continue;
    for (const pledge of group) {
      const plan = toPlan(route, start, target, pledge, names, pledge ? hullCosts.get(pledge.id) ?? null : null);
      if (!best || betterPlan(plan, best, goal)) {
        best = plan;
        winner = { start, pledge };
      }
    }
  }

  if (!best || !winner) {
    const note = sawTooExpensive
      ? "A CCU only goes to a ship with a higher pledge price."
      : "No upgrade path reaches that ship.";
    return { best: null, alternatives: [], note };
  }

  const routes = findRoutes(graph, winner.start.id, target.id, 2).filter(
    (route) => route.steps[0]?.fromId === winner.start.id && route.steps[route.steps.length - 1]?.toId === target.id,
  );
  const winnerHull = winner.pledge ? hullCosts.get(winner.pledge.id) ?? null : null;
  const primary = routes[0] ? toPlan(routes[0], winner.start, target, winner.pledge, names, winnerHull) : best;
  const alternatives = routes
    .slice(1)
    .map((route) => toPlan(route, winner.start, target, winner.pledge, names, winnerHull))
    .filter((alt) => sameRouteScope(alt, primary, input.useBuybacks));
  const offSale = !shipForSale(target);
  return { best: primary, alternatives, note: offSale ? OFF_SALE_NOTE : null, offSale };
}

function sameRouteScope(alt: ApplyPlan, best: ApplyPlan, useBuybacks: boolean): boolean {
  if (alt.targetId !== best.targetId || alt.startId !== best.startId) return false;
  const first = alt.steps[0];
  const last = alt.steps[alt.steps.length - 1];
  if (!first || first.fromId !== best.startId || !last || last.toId !== best.targetId) return false;
  if (!useBuybacks && (alt.startSource === "buy-back" || alt.steps.some((step) => step.kind === "buyback"))) return false;
  return true;
}
