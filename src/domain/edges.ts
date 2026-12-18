import type { CustomOffer, Edge, OwnedCcu, Ship, WarbondEdition } from "./types";

const RANK = {
  owned: 0,
  warbond: 1,
  buyback: 2,
  custom: 3,
  standard: 4,
} as const;

export type GraphInput = {
  ships: Ship[];
  warbonds: WarbondEdition[];
  custom: CustomOffer[];
  owned: OwnedCcu[];
  /** When true, an owned CCU adds nothing to the chain. When false, its cost is what you paid. A buy-back is a purchase at its reclaim price either way. */
  ownedAsZero: boolean;
  /** When true, a buy-back CCU with no price you entered can use the store estimate. */
  useEstimates?: boolean;
};

/**
 * A warbond edition is a cheaper pledge value for the destination ship.
 * The CCU costs that edition price minus the ship you have. Once applied,
 * the pledge's upgrade value is the destination's full standard price.
 *
 * Standard hops between rising prices always exist. Their costs telescope,
 * so a chain of them equals one straight CCU.
 */
let standardMemo: { key: string; lists: Map<string, readonly Edge[]> } | null = null;

function standardKey(ships: Ship[]): string {
  return ships.map((ship) => `${ship.id}:${ship.price}`).join("|");
}

/** Standard hops depend only on catalog prices, so toggles reuse this table. */
function standardEdges(ships: Ship[]): Map<string, readonly Edge[]> {
  const key = standardKey(ships);
  if (standardMemo?.key === key) return standardMemo.lists;
  const lists = new Map<string, Edge[]>();
  for (const ship of ships) lists.set(ship.id, []);
  for (const from of ships) {
    const edges = lists.get(from.id);
    if (!edges) continue;
    for (const to of ships) {
      if (to.price <= from.price) continue;
      edges.push({
        fromId: from.id,
        toId: to.id,
        cost: to.price - from.price,
        kind: "standard",
        label: "Standard",
        rank: RANK.standard,
      });
    }
  }
  standardMemo = { key, lists };
  return lists;
}

export function buildGraph(input: GraphInput): Map<string, Edge[]> {
  const byId = new Map(input.ships.map((ship) => [ship.id, ship]));
  const shared = standardEdges(input.ships);
  const graph = new Map<string, Edge[]>();
  for (const ship of input.ships) graph.set(ship.id, [...(shared.get(ship.id) ?? [])]);

  for (const deal of input.warbonds) {
    const to = byId.get(deal.shipId);
    if (!to || deal.price <= 0 || deal.price >= to.price) continue;
    for (const from of input.ships) {
      if (from.id === to.id || deal.price <= from.price) continue;
      graph.get(from.id)?.push({
        fromId: from.id,
        toId: to.id,
        cost: deal.price - from.price,
        kind: "warbond",
        label: deal.label,
        rank: RANK.warbond,
        refId: deal.skuId,
      });
    }
  }

  for (const offer of input.custom) {
    const from = byId.get(offer.fromId);
    const to = byId.get(offer.toId);
    if (!from || !to || to.price <= from.price || offer.price < 0) continue;
    graph.get(from.id)?.push({
      fromId: from.id,
      toId: to.id,
      cost: offer.price,
      kind: "custom",
      label: offer.label.trim() || "Custom",
      rank: RANK.custom,
      refId: offer.id,
    });
  }

  for (const item of input.owned) {
    const from = byId.get(item.fromId);
    const to = byId.get(item.toId);
    if (!from || !to || from.id === to.id || item.paid < 0) continue;
    if (item.inBuyback) {
      const knownPrice = item.estimated !== true && item.unpriced !== true && item.paid > 0;
      const gap = Math.max(0, to.price - from.price);
      let cost: number | null = null;
      let estimated = false;
      if (knownPrice) cost = item.paid;
      else if (input.useEstimates === true) {
        if (item.estimated === true && item.paid > 0) {
          cost = item.paid;
          estimated = true;
        } else if (gap > 0) {
          cost = gap;
          estimated = true;
        }
      }
      if (cost === null || cost <= 0) continue;
      graph.get(from.id)?.push({
        fromId: from.id,
        toId: to.id,
        cost,
        kind: "buyback",
        label: estimated ? "store estimate (not your paid price)" : "Buy-back",
        rank: RANK.buyback,
        refId: item.id,
        paid: cost,
      });
      continue;
    }
    if (item.unpriced) continue;
    graph.get(from.id)?.push({
      fromId: from.id,
      toId: to.id,
      cost: input.ownedAsZero ? 0 : item.paid,
      kind: "owned",
      label: item.label.trim() || "Owned",
      rank: RANK.owned,
      refId: item.id,
      paid: item.paid,
    });
  }

  for (const edges of graph.values()) {
    edges.sort((a, b) => a.toId.localeCompare(b.toId) || a.rank - b.rank || (a.refId ?? "").localeCompare(b.refId ?? ""));
  }
  return graph;
}
