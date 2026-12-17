import type { HangarPledge } from "./types";

type ValuedPledge = {
  id: string;
  pledgeId?: string;
  value: number | null;
  inBuyback?: boolean;
};

/** The page lists one price per pledge. Hulls that share a pledgeId count once. */
export function sumPledgeValues(pledges: ValuedPledge[], options?: { includeBuybacks?: boolean }): number {
  const seen = new Set<string>();
  let total = 0;
  for (const pledge of pledges) {
    if (!options?.includeBuybacks && pledge.inBuyback) continue;
    if (pledge.value === null) continue;
    const key = pledge.pledgeId || pledge.id;
    if (seen.has(key)) continue;
    seen.add(key);
    total += pledge.value;
  }
  return total;
}

/** Leave the pledge price on the first hull and clear the copies, so a sum cannot count the pack twice. */
export function collapsePledgeValues<T extends HangarPledge>(pledges: T[]): T[] {
  const seen = new Set<string>();
  return pledges.map((pledge) => {
    const key = pledge.pledgeId || pledge.id;
    if (pledge.value === null) return pledge;
    if (seen.has(key)) {
      return { ...pledge, value: null, samePledge: true, priceStatus: pledge.priceStatus === "unknown" ? "unknown" : "known" };
    }
    seen.add(key);
    return pledge;
  });
}
