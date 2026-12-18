import { buildGraph } from "./edges";
/** Older joint planner kept for tests. The builder screen uses planFleet. */
import type { ApplyPlan, PlanStep } from "./applyPlan";
import { edgeKey, shortestPath } from "./pathfind";
import type { CustomOffer, Edge, HangarPledge, OwnedCcu, Route, Ship, WarbondEdition } from "./types";

export type JointTarget = {
  id: string;
  targetId: string | null;
  /** Catalog ship to start from. Null, with no pledge, means any hangar ship. */
  startId: string | null;
  /** One hangar hull. Null lets the planner pick an unused hull. */
  pledgeId: string | null;
  /** The row is waiting for a catalog ship that is not already a hangar pledge. */
  manualStart?: boolean;
};

export type JointChain = {
  request: JointTarget;
  plan: ApplyPlan;
  melt: number;
  cash: number;
  credit: number;
};

export type JointPlan = {
  chains: JointChain[];
  missed: Array<{ request: JointTarget; note: string }>;
  spend: number;
  hops: number;
  melt: number;
  cash: number;
  credit: number;
  method: string;
};

export const JOINT_METHOD =
  "Greedy assignment, then a repair pass. Each owned CCU and each hangar ship is used in one chain. Lowest spend first, then fewest hops.";

type Resources = {
  banned: Set<string>;
  pledges: Set<string>;
};

type Library = {
  ships: Map<string, Ship>;
  names: Map<string, string>;
  graph: Map<string, Edge[]>;
  pledges: HangarPledge[];
};

function spendParts(steps: PlanStep[]): { melt: number; cash: number; credit: number } {
  let melt = 0;
  let cash = 0;
  let credit = 0;
  for (const step of steps) {
    if (step.kind === "owned") melt += step.paid ?? 0;
    else if (step.kind === "warbond") cash += step.cost;
    else credit += step.cost;
  }
  return { melt, cash, credit };
}

function toApply(route: Route, start: Ship, target: Ship, pledge: HangarPledge | null, names: Map<string, string>): ApplyPlan {
  const direct = target.price - start.price;
  return {
    startId: start.id,
    startName: start.name,
    targetId: target.id,
    targetName: target.name,
    pledge: pledge ? { id: pledge.id, name: pledge.name } : null,
    startSource: pledge?.inBuyback ? "buy-back" : pledge ? "hangar" : "catalog",
    steps: route.steps.map((step) => ({
      fromId: step.fromId,
      toId: step.toId,
      fromName: names.get(step.fromId) ?? step.fromId,
      toName: names.get(step.toId) ?? step.toId,
      kind: step.kind,
      label: step.label,
      cost: step.cost,
      buy: step.kind !== "owned",
      ownedId: step.kind === "owned" || step.kind === "buyback" || step.kind === "custom" ? step.refId : undefined,
      paid: step.paid,
    })),
    total: route.total,
    direct,
    savings: direct - route.total,
    newMoney: route.total,
    totalCost: route.total,
    credit: 0,
    hullCost: pledge?.value ?? 0,
    hullEstimated: false,
  };
}

function reserveKey(step: PlanStep): string | null {
  if ((step.kind !== "owned" && step.kind !== "buyback" && step.kind !== "custom") || !step.ownedId) return null;
  return edgeKey({ fromId: step.fromId, toId: step.toId, kind: step.kind, refId: step.ownedId });
}

function commit(plan: ApplyPlan, resources: Resources): void {
  if (plan.pledge) resources.pledges.add(plan.pledge.id);
  for (const step of plan.steps) {
    const key = reserveKey(step);
    if (key) resources.banned.add(key);
  }
}

function betterPlan(next: ApplyPlan, current: ApplyPlan): boolean {
  if (next.total !== current.total) return next.total < current.total;
  if (next.steps.length !== current.steps.length) return next.steps.length < current.steps.length;
  return (next.pledge?.id ?? "").localeCompare(current.pledge?.id ?? "") < 0;
}

function solve(request: JointTarget, resources: Resources, library: Library): ApplyPlan | null {
  const target = request.targetId ? library.ships.get(request.targetId) : undefined;
  if (!target) return null;
  const open = library.pledges.filter((pledge) => !resources.pledges.has(pledge.id));
  let candidates: Array<HangarPledge | null> = [];
  if (request.pledgeId) {
    const pinned = open.find((pledge) => pledge.id === request.pledgeId);
    if (!pinned) return null;
    candidates = [pinned];
  } else if (request.startId) {
    const ofShip = open.filter((pledge) => pledge.shipId === request.startId);
    candidates = ofShip.length ? ofShip : library.ships.has(request.startId) ? [null] : [];
  } else {
    candidates = open;
  }
  let best: ApplyPlan | null = null;
  for (const pledge of candidates) {
    const startId = pledge?.shipId ?? request.startId;
    const start = startId ? library.ships.get(startId) : undefined;
    if (!start || target.price <= start.price) continue;
    const route = shortestPath(library.graph, start.id, target.id, resources.banned);
    if (!route) continue;
    const plan = toApply(route, start, target, pledge, library.names);
    if (!best || betterPlan(plan, best)) best = plan;
  }
  return best;
}

function scoreOf(plans: Array<ApplyPlan | null>): { reached: number; spend: number; hops: number } {
  let reached = 0;
  let spend = 0;
  let hops = 0;
  for (const plan of plans) {
    if (!plan) continue;
    reached += 1;
    spend += plan.total;
    hops += plan.steps.length;
  }
  return { reached, spend, hops };
}

function betterScore(
  next: { reached: number; spend: number; hops: number },
  current: { reached: number; spend: number; hops: number },
): boolean {
  if (next.reached !== current.reached) return next.reached > current.reached;
  if (next.spend !== current.spend) return next.spend < current.spend;
  return next.hops < current.hops;
}

function assign(order: JointTarget[], library: Library): Map<string, ApplyPlan | null> {
  const resources: Resources = { banned: new Set(), pledges: new Set() };
  const plans = new Map<string, ApplyPlan | null>();
  for (const request of order) {
    const plan = solve(request, resources, library);
    plans.set(request.id, plan);
    if (plan) commit(plan, resources);
  }
  return plans;
}

function taken(plans: Map<string, ApplyPlan | null>, except: Set<string>): Resources {
  const resources: Resources = { banned: new Set(), pledges: new Set() };
  for (const [id, plan] of plans) {
    if (except.has(id) || !plan) continue;
    commit(plan, resources);
  }
  return resources;
}

function repair(plans: Map<string, ApplyPlan | null>, requests: JointTarget[], library: Library): void {
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const request of requests) {
      const next = solve(request, taken(plans, new Set([request.id])), library);
      const current = plans.get(request.id) ?? null;
      if (betterScore(scoreOf([next]), scoreOf([current]))) {
        plans.set(request.id, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (let round = 0; round < 2; round += 1) {
    let changed = false;
    for (let left = 0; left < requests.length; left += 1) {
      for (let right = left + 1; right < requests.length; right += 1) {
        const a = requests[left];
        const b = requests[right];
        const base = taken(plans, new Set([a.id, b.id]));
        const currentScore = scoreOf([plans.get(a.id) ?? null, plans.get(b.id) ?? null]);
        let winnerA = plans.get(a.id) ?? null;
        let winnerB = plans.get(b.id) ?? null;
        let winnerScore = currentScore;
        for (const [first, second] of [
          [a, b],
          [b, a],
        ] as const) {
          const resources: Resources = { banned: new Set(base.banned), pledges: new Set(base.pledges) };
          const firstPlan = solve(first, resources, library);
          if (firstPlan) commit(firstPlan, resources);
          const secondPlan = solve(second, resources, library);
          const pairA = first.id === a.id ? firstPlan : secondPlan;
          const pairB = first.id === a.id ? secondPlan : firstPlan;
          const pairScore = scoreOf([pairA, pairB]);
          if (betterScore(pairScore, winnerScore)) {
            winnerA = pairA;
            winnerB = pairB;
            winnerScore = pairScore;
          }
        }
        if (betterScore(winnerScore, currentScore)) {
          plans.set(a.id, winnerA);
          plans.set(b.id, winnerB);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

export function planJoint(input: {
  ships: Ship[];
  warbonds: WarbondEdition[];
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  targets: JointTarget[];
  ownedAsZero: boolean;
  useBuybacks: boolean;
  /** When true, buy-back CCUs with no price you entered may use the store estimate. */
  useEstimates?: boolean;
}): JointPlan {
  const targets = input.targets.filter((target) => target.targetId);
  const useEstimates = input.useEstimates === true;
  const ships = new Map(input.ships.map((ship) => [ship.id, ship]));
  const pledges = input.pledges.filter(
    (pledge) => pledge.ccuEligible !== false && ships.has(pledge.shipId) && (input.useBuybacks || !pledge.inBuyback),
  );
  const owned = input.owned.filter((item) => (input.useBuybacks || !item.inBuyback) && (!item.estimated || useEstimates) && !item.unpriced);
  const library: Library = {
    ships,
    names: new Map(input.ships.map((ship) => [ship.id, ship.name])),
    graph: buildGraph({ ships: input.ships, warbonds: input.warbonds, custom: input.custom, owned, ownedAsZero: input.ownedAsZero, useEstimates }),
    pledges,
  };
  const price = (id: string | null) => (id ? library.ships.get(id)?.price ?? 0 : 0);
  const byPrice = [...targets].sort((a, b) => price(b.targetId) - price(a.targetId) || a.id.localeCompare(b.id));
  let bestPlans = new Map<string, ApplyPlan | null>();
  let bestScore = { reached: -1, spend: Number.POSITIVE_INFINITY, hops: Number.POSITIVE_INFINITY };
  for (const order of [targets, byPrice, [...byPrice].reverse()]) {
    const plans = assign(order, library);
    repair(plans, order, library);
    const score = scoreOf(targets.map((target) => plans.get(target.id) ?? null));
    if (betterScore(score, bestScore)) {
      bestPlans = plans;
      bestScore = score;
    }
  }
  const chains: JointChain[] = [];
  const missed: JointPlan["missed"] = [];
  for (const request of input.targets.filter((target) => target.targetId)) {
    const plan = bestPlans.get(request.id) ?? null;
    if (!plan) {
      missed.push({ request, note: "No unused hangar ship and CCU reaches that target." });
      continue;
    }
    chains.push({ request, plan, ...spendParts(plan.steps) });
  }
  return {
    chains,
    missed,
    spend: chains.reduce((sum, chain) => sum + chain.plan.total, 0),
    hops: chains.reduce((sum, chain) => sum + chain.plan.steps.length, 0),
    melt: chains.reduce((sum, chain) => sum + chain.melt, 0),
    cash: chains.reduce((sum, chain) => sum + chain.cash, 0),
    credit: chains.reduce((sum, chain) => sum + chain.credit, 0),
    method: JOINT_METHOD,
  };
}
