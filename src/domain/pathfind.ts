import type { Edge, Route, Step } from "./types";

type Metrics = {
  total: number;
  hops: number;
  rank: number;
};

type QueueItem = Metrics & {
  shipId: string;
};

type CameFrom = {
  edge: Edge;
};

class MinHeap<T> {
  private items: T[] = [];

  constructor(private readonly before: (left: T, right: T) => boolean) {}

  get size(): number {
    return this.items.length;
  }

  push(value: T): void {
    this.items.push(value);
    this.up(this.items.length - 1);
  }

  pop(): T | undefined {
    const items = this.items;
    if (!items.length) return undefined;
    const top = items[0];
    const last = items.pop();
    if (items.length && last !== undefined) {
      items[0] = last;
      this.down(0);
    }
    return top;
  }

  private up(index: number): void {
    const items = this.items;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.before(items[index], items[parent])) break;
      [items[index], items[parent]] = [items[parent], items[index]];
      index = parent;
    }
  }

  private down(index: number): void {
    const items = this.items;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      let best = index;
      if (left < items.length && this.before(items[left], items[best])) best = left;
      if (right < items.length && this.before(items[right], items[best])) best = right;
      if (best === index) break;
      [items[index], items[best]] = [items[best], items[index]];
      index = best;
    }
  }
}

function betterMetrics(next: Metrics, current: Metrics): boolean {
  if (next.total !== current.total) return next.total < current.total;
  if (next.hops !== current.hops) return next.hops < current.hops;
  return next.rank < current.rank;
}

function beforeQueue(left: QueueItem, right: QueueItem): boolean {
  return betterMetrics(left, right);
}

export function edgeKey(edge: { fromId: string; toId: string; kind: string; refId?: string }): string {
  return `${edge.fromId}>${edge.toId}:${edge.kind}:${edge.refId ?? ""}`;
}

function toStep(edge: Edge): Step {
  return {
    fromId: edge.fromId,
    toId: edge.toId,
    cost: edge.cost,
    kind: edge.kind,
    label: edge.label,
    refId: edge.refId,
    paid: edge.paid,
  };
}

function shipsOnPath(came: Map<string, CameFrom>, shipId: string, startId: string): Set<string> {
  const seen = new Set<string>();
  let cursor: string | undefined = shipId;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    if (cursor === startId) break;
    cursor = came.get(cursor)?.edge.fromId;
  }
  return seen;
}

/**
 * Cheapest route, then fewest hops, then prefer a CCU you already own.
 * Standard hops telescope, so fewer hops makes a straight upgrade win
 * over a chain that does not use a discount.
 * Owned CCUs may sit at the same price or step down. Those edges cost
 * nothing new, so a ship is settled the first time it is reached at its
 * best cost, and an edge back onto the path is never taken.
 */
export function shortestPath(
  graph: Map<string, Edge[]>,
  startId: string,
  targetId: string,
  banned: Set<string> = new Set(),
  blocked: Set<string> = new Set(),
): Route | null {
  if (startId === targetId || !graph.has(startId) || !graph.has(targetId)) return null;

  const best = new Map<string, Metrics>();
  const came = new Map<string, CameFrom>();
  const settled = new Set<string>();
  const heap = new MinHeap<QueueItem>(beforeQueue);
  const start = { total: 0, hops: 0, rank: 0 };
  best.set(startId, start);
  heap.push({ shipId: startId, ...start });

  while (heap.size) {
    const current = heap.pop();
    if (!current) break;
    const known = best.get(current.shipId);
    if (
      !known ||
      current.total !== known.total ||
      current.hops !== known.hops ||
      current.rank !== known.rank
    ) {
      continue;
    }
    if (settled.has(current.shipId)) continue;
    settled.add(current.shipId);
    if (current.shipId === targetId) {
      const steps: Step[] = [];
      const seen = new Set<string>();
      let cursor = targetId;
      while (cursor !== startId) {
        if (seen.has(cursor)) return null;
        seen.add(cursor);
        const link = came.get(cursor);
        if (!link) return null;
        steps.push(toStep(link.edge));
        cursor = link.edge.fromId;
      }
      steps.reverse();
      return { steps, total: current.total, hops: current.hops, rank: current.rank };
    }

    const onPath = shipsOnPath(came, current.shipId, startId);
    for (const edge of graph.get(current.shipId) ?? []) {
      if (edge.toId === edge.fromId || onPath.has(edge.toId)) continue;
      if (banned.has(edgeKey(edge)) || blocked.has(edge.toId)) continue;
      const next = {
        total: current.total + edge.cost,
        hops: current.hops + 1,
        rank: current.rank + edge.rank,
      };
      const previous = best.get(edge.toId);
      if (previous && !betterMetrics(next, previous)) continue;
      best.set(edge.toId, next);
      came.set(edge.toId, { edge });
      heap.push({ shipId: edge.toId, ...next });
    }
  }
  return null;
}

/** Every cheapest route from one start. One pass replaces a search per target. */
export function routesFrom(graph: Map<string, Edge[]>, startId: string, banned: Set<string> = new Set()): Map<string, Route> {
  const found = new Map<string, Route>();
  if (!graph.has(startId)) return found;
  const best = new Map<string, Metrics>();
  const came = new Map<string, CameFrom>();
  const settled = new Set<string>();
  const heap = new MinHeap<QueueItem>(beforeQueue);
  const start = { total: 0, hops: 0, rank: 0 };
  best.set(startId, start);
  heap.push({ shipId: startId, ...start });

  while (heap.size) {
    const current = heap.pop();
    if (!current) break;
    const known = best.get(current.shipId);
    if (!known || current.total !== known.total || current.hops !== known.hops || current.rank !== known.rank) continue;
    if (settled.has(current.shipId)) continue;
    settled.add(current.shipId);
    if (current.shipId !== startId) {
      const steps: Step[] = [];
      const seen = new Set<string>();
      let cursor = current.shipId;
      let broken = false;
      while (cursor !== startId) {
        if (seen.has(cursor)) {
          broken = true;
          break;
        }
        seen.add(cursor);
        const link = came.get(cursor);
        if (!link) {
          broken = true;
          break;
        }
        steps.push(toStep(link.edge));
        cursor = link.edge.fromId;
      }
      if (!broken) {
        steps.reverse();
        found.set(current.shipId, { steps, total: current.total, hops: current.hops, rank: current.rank });
      }
    }
    const onPath = shipsOnPath(came, current.shipId, startId);
    for (const edge of graph.get(current.shipId) ?? []) {
      if (edge.toId === edge.fromId || onPath.has(edge.toId)) continue;
      if (banned.has(edgeKey(edge))) continue;
      const next = { total: current.total + edge.cost, hops: current.hops + 1, rank: current.rank + edge.rank };
      const previous = best.get(edge.toId);
      if (previous && !betterMetrics(next, previous)) continue;
      best.set(edge.toId, next);
      came.set(edge.toId, { edge });
      heap.push({ shipId: edge.toId, ...next });
    }
  }
  return found;
}

function routeKey(route: Route): string {
  return route.steps.map((step) => edgeKey(step)).join("|");
}

function dealKey(route: Route): string {
  return route.steps
    .filter((step) => step.kind !== "standard")
    .map((step) => `${step.toId}:${step.kind}:${step.refId ?? ""}`)
    .join("|");
}

function isInteresting(route: Route, best: Route): boolean {
  if (route.total !== best.total) return true;
  return dealKey(route) !== dealKey(best);
}

function samePrefix(route: Route, root: Step[]): boolean {
  if (route.steps.length < root.length) return false;
  return root.every((step, index) => edgeKey(route.steps[index]) === edgeKey(step));
}

function combine(root: Step[], spur: Route): Route {
  const steps = [...root, ...spur.steps];
  return {
    steps,
    total: steps.reduce((sum, step) => sum + step.cost, 0),
    hops: steps.length,
    rank: steps.reduce((sum, step) => sum + rankOf(step.kind), 0),
  };
}

function yen(graph: Map<string, Edge[]>, startId: string, targetId: string, count: number): Route[] {
  const first = shortestPath(graph, startId, targetId);
  if (!first) return [];
  const accepted: Route[] = [first];
  const pool: Route[] = [];
  const seen = new Set<string>([routeKey(first)]);

  while (accepted.length < count) {
    const previous = accepted[accepted.length - 1];
    for (let index = 0; index < previous.steps.length; index += 1) {
      const root = previous.steps.slice(0, index);
      const spurId = index === 0 ? startId : previous.steps[index - 1].toId;
      const banned = new Set<string>();
      for (const route of accepted) {
        if (samePrefix(route, root) && route.steps[index]) banned.add(edgeKey(route.steps[index]));
      }
      const blocked = new Set<string>([startId]);
      for (const step of root) blocked.add(step.toId);
      blocked.delete(spurId);

      const spur = shortestPath(graph, spurId, targetId, banned, blocked);
      if (!spur) continue;
      const route = combine(root, spur);
      const key = routeKey(route);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push(route);
    }

    pool.sort((left, right) => {
      if (betterMetrics(left, right)) return -1;
      if (betterMetrics(right, left)) return 1;
      return 0;
    });
    const next = pool.shift();
    if (!next) break;
    accepted.push(next);
  }
  return accepted;
}

function rankOf(kind: Step["kind"]): number {
  if (kind === "owned") return 0;
  if (kind === "warbond") return 1;
  if (kind === "custom") return 2;
  return 3;
}

/** Best route, plus up to `alternatives` other routes that change the price or the discounts. */
export function findRoutes(
  graph: Map<string, Edge[]>,
  startId: string,
  targetId: string,
  alternatives = 2,
): Route[] {
  const pool = yen(graph, startId, targetId, alternatives + 1);
  if (!pool.length) return [];
  const best = pool[0];
  const chosen = [best];
  for (const route of pool.slice(1)) {
    if (chosen.length > alternatives) break;
    if (!isInteresting(route, best)) continue;
    chosen.push(route);
  }
  return chosen.slice(0, alternatives + 1);
}
