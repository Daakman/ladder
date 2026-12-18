import type { ChainGoal, PlanStep } from "./applyPlan";
import { buildGraph } from "./edges";
import { rememberPlan } from "./planCache";
import { edgeKey, routesFrom, shortestPath } from "./pathfind";
import { planningCosts } from "./packShare";
import { shipForSale } from "./sale";
import type { CustomOffer, HangarPledge, OwnedCcu, Route, Ship, WarbondEdition } from "./types";

export type StepOrigin = "Hangar" | "Buy-back" | "New purchase";

export function stepOrigin(kind: string): StepOrigin {
  if (kind === "owned") return "Hangar";
  if (kind === "buyback") return "Buy-back";
  return "New purchase";
}

export type FleetChain = {
  id: string;
  targetId: string;
  targetName: string;
  startId: string;
  startName: string;
  startSource: "hangar" | "buy-back" | "catalog";
  pledgeId: string | null;
  pledgeName: string | null;
  steps: PlanStep[];
  retail: number;
  hullCost: number;
  /** True when hullCost is a catalog estimate for a buy-back RSI did not price. */
  hullEstimated: boolean;
  newMoney: number;
  credit: number;
  totalCost: number;
  savings: number;
  offSale: boolean;
};

export type FleetPlan = {
  chains: FleetChain[];
  missed: Array<{ id: string; targetId: string; note: string }>;
  retail: number;
  totalCost: number;
  newMoney: number;
  credit: number;
  savings: number;
  savingsPercent: number | null;
  goal: ChainGoal;
};

export type FleetTarget = { id: string; targetId: string };

function moneyOf(steps: PlanStep[], hull: { source: FleetChain["startSource"]; cost: number }): Pick<FleetChain, "newMoney" | "credit" | "totalCost"> {
  let newMoney = hull.source === "catalog" ? hull.cost : 0;
  let credit = hull.source === "buy-back" ? hull.cost : 0;
  let ownedPaid = 0;
  for (const step of steps) {
    if (step.kind === "owned") ownedPaid += step.paid ?? step.cost;
    else if (step.kind === "buyback") credit += step.cost;
    else newMoney += step.cost;
  }
  const hangarMelt = hull.source === "hangar" ? hull.cost : 0;
  return { newMoney, credit, totalCost: newMoney + credit + ownedPaid + hangarMelt };
}

/** New money still has to count a buy-back you have not paid. Total cost counts the hull you already own too. */
function rankMoney(money: Pick<FleetChain, "newMoney" | "credit" | "totalCost">, goal: ChainGoal): number {
  return goal === "new-money" ? money.newMoney + money.credit : money.totalCost;
}

function fleetKey(input: {
  ships: Ship[];
  warbonds: WarbondEdition[];
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  targets: FleetTarget[];
  goal: ChainGoal;
  useEstimates?: boolean;
  useBuybacks?: boolean;
}): string {
  return [
    input.goal,
    input.useBuybacks === false ? "0" : "1",
    input.useEstimates === true ? "1" : "0",
    input.ships.map((ship) => `${ship.id}:${ship.price}`).join(","),
    input.pledges.map((pledge) => `${pledge.id}:${pledge.shipId}:${pledge.value ?? ""}:${pledge.inBuyback ? 1 : 0}:${pledge.ccuEligible === false ? 0 : 1}`).join(","),
    input.owned.map((item) => `${item.id}:${item.fromId}:${item.toId}:${item.paid}:${item.inBuyback ? 1 : 0}:${item.unpriced ? 1 : 0}:${item.estimated ? 1 : 0}`).join(","),
    input.targets.map((target) => `${target.id}:${target.targetId}`).join(","),
    input.warbonds.map((deal) => `${deal.shipId}:${deal.price}:${deal.skuId}`).join(","),
    input.custom.map((offer) => `${offer.id}:${offer.fromId}:${offer.toId}:${offer.price}`).join(","),
  ].join("\n");
}

export function planFleet(input: {
  ships: Ship[];
  warbonds: WarbondEdition[];
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  targets: FleetTarget[];
  goal: ChainGoal;
  useEstimates?: boolean;
  useBuybacks?: boolean;
}): FleetPlan {
  return rememberPlan(fleetKey(input), () => computeFleet(input));
}

function computeFleet(input: {
  ships: Ship[];
  warbonds: WarbondEdition[];
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  targets: FleetTarget[];
  goal: ChainGoal;
  useEstimates?: boolean;
  useBuybacks?: boolean;
}): FleetPlan {
  const ships = new Map(input.ships.map((ship) => [ship.id, ship]));
  const names = new Map(input.ships.map((ship) => [ship.id, ship.name]));
  const includeBuybacks = input.useBuybacks !== false;
  const ownedForGraph = includeBuybacks ? input.owned : input.owned.filter((item) => !item.inBuyback);
  const graph = buildGraph({
    ships: input.ships,
    warbonds: input.warbonds,
    custom: input.custom,
    owned: ownedForGraph,
    ownedAsZero: input.goal === "new-money",
    useEstimates: true,
  });
  const hullCosts = planningCosts(input.pledges, input.ships);
  const pledges = input.pledges.filter(
    (pledge) => pledge.ccuEligible !== false && ships.has(pledge.shipId) && (includeBuybacks || !pledge.inBuyback),
  );
  const usedPledges = new Set<string>();
  const banned = new Set<string>();
  const starters = [...ships.values()].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  const requests = input.targets
    .filter((target) => target.targetId)
    .sort((a, b) => (ships.get(b.targetId)?.price ?? 0) - (ships.get(a.targetId)?.price ?? 0) || a.id.localeCompare(b.id));

  const built = new Map<string, FleetChain>();
  const missed: FleetPlan["missed"] = [];

  for (const request of requests) {
    const target = ships.get(request.targetId);
    if (!target) {
      missed.push({ id: request.id, targetId: request.targetId, note: "That target ship is not in the price catalog." });
      continue;
    }
    let winner: { pledge: HangarPledge | null; start: Ship; source: FleetChain["startSource"]; steps: PlanStep[]; score: number } | null = null;
    const tables = new Map<string, Map<string, Route>>();
    const hulls = new Map<string, HangarPledge[]>();
    for (const pledge of pledges) {
      if (usedPledges.has(pledge.id)) continue;
      const group = hulls.get(pledge.shipId) ?? [];
      group.push(pledge);
      hulls.set(pledge.shipId, group);
    }
    for (const [shipId, group] of hulls) {
      const start = ships.get(shipId);
      if (!start || target.price <= start.price) continue;
      let table = tables.get(shipId);
      if (!table) {
        table = routesFrom(graph, shipId, banned);
        tables.set(shipId, table);
      }
      const route = table.get(target.id);
      if (!route) continue;
      for (const pledge of group) {
      const candidate = {
        pledge,
        start,
        source: pledge.inBuyback ? "buy-back" as const : "hangar" as const,
        steps: route.steps.map((step) => ({
          fromId: step.fromId,
          toId: step.toId,
          fromName: names.get(step.fromId) ?? step.fromId,
          toName: names.get(step.toId) ?? step.toId,
          kind: step.kind,
          label: step.label,
          cost: step.cost,
          buy: step.kind !== "owned",
          ownedId: step.refId,
          paid: step.paid,
        })),
      };
      const hullCost = hullCosts.get(pledge.id)?.cost ?? 0;
      const score = rankMoney(moneyOf(candidate.steps, { source: candidate.source, cost: hullCost }), input.goal);
      const bestHull = winner
        ? winner.source === "catalog"
          ? winner.start.price
          : winner.pledge
            ? hullCosts.get(winner.pledge.id)?.cost ?? 0
            : 0
        : 0;
      const bestScore = winner
        ? rankMoney(moneyOf(winner.steps, { source: winner.source, cost: bestHull }), input.goal)
        : Number.POSITIVE_INFINITY;
      if (score < bestScore) winner = { ...candidate, score };
      }
    }
    let catalogWinner: { start: Ship; steps: PlanStep[]; score: number } | null = null;
    for (const start of starters) {
      if (start.price >= target.price || start.id === target.id) continue;
      const route = shortestPath(graph, start.id, target.id, banned);
      if (!route) continue;
      const steps = route.steps.map((step) => ({
        fromId: step.fromId,
        toId: step.toId,
        fromName: names.get(step.fromId) ?? step.fromId,
        toName: names.get(step.toId) ?? step.toId,
        kind: step.kind,
        label: step.label,
        cost: step.cost,
        buy: step.kind !== "owned",
        ownedId: step.refId,
        paid: step.paid,
      }));
      const score = rankMoney(moneyOf(steps, { source: "catalog", cost: start.price }), input.goal);
      catalogWinner = { start, steps, score };
      break;
    }
    const estimatedBuyback = winner?.source === "buy-back" && winner.pledge ? hullCosts.get(winner.pledge.id)?.estimated === true : false;
    if (catalogWinner && (!winner || (estimatedBuyback && catalogWinner.score < winner.score))) {
      winner = { pledge: null, start: catalogWinner.start, source: "catalog", steps: catalogWinner.steps, score: catalogWinner.score };
    }
    if (!winner) {
      missed.push({ id: request.id, targetId: target.id, note: "No hangar ship, buy-back, or catalog starter reaches that target." });
      continue;
    }
    if (winner.pledge) usedPledges.add(winner.pledge.id);
    for (const step of winner.steps) {
      if ((step.kind === "owned" || step.kind === "buyback") && step.ownedId) {
        banned.add(edgeKey({ fromId: step.fromId, toId: step.toId, kind: step.kind, refId: step.ownedId }));
      }
    }
    const planned = winner.pledge ? hullCosts.get(winner.pledge.id) : undefined;
    const hullCost = winner.source === "catalog" ? winner.start.price : planned?.cost ?? 0;
    const hullEstimated = winner.source === "buy-back" && planned?.estimated === true;
    const money = moneyOf(winner.steps, { source: winner.source, cost: hullCost });
    const retail = target.price;
    built.set(request.id, {
      id: request.id,
      targetId: target.id,
      targetName: target.name,
      startId: winner.start.id,
      startName: winner.start.name,
      startSource: winner.source,
      pledgeId: winner.pledge?.id ?? null,
      pledgeName: winner.pledge?.name ?? null,
      steps: winner.steps,
      retail,
      hullCost,
      hullEstimated,
      ...money,
      savings: retail - money.totalCost,
      offSale: !shipForSale(target),
    });
  }

  const chains = input.targets.filter((target) => built.has(target.id)).map((target) => built.get(target.id) as FleetChain);
  const retail = chains.reduce((sum, chain) => sum + chain.retail, 0);
  const totalCost = chains.reduce((sum, chain) => sum + chain.totalCost, 0);
  const savings = retail - totalCost;
  return {
    chains,
    missed,
    retail,
    totalCost,
    newMoney: chains.reduce((sum, chain) => sum + chain.newMoney, 0),
    credit: chains.reduce((sum, chain) => sum + chain.credit, 0),
    savings,
    savingsPercent: retail > 0 ? Math.round((savings / retail) * 100) : null,
    goal: input.goal,
  };
}
