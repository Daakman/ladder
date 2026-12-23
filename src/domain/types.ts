export type Ship = {
  id: string;
  name: string;
  manufacturer: string;
  focus: string | null;
  status: string | null;
  /** Standard pledge price in US cents. This is the ship's CCU value. */
  price: number;
  /** RSI product thumbnail, or null when the catalog has no allowed image. */
  image?: string | null;
};

export type WarbondEdition = {
  shipId: string;
  /** Edition price in US cents, below the ship's standard price. */
  price: number;
  label: string;
  skuId: string;
};

export type PriceCatalog = {
  source: string;
  sourceUrl: string;
  retrievedAt: string;
  ships: Ship[];
  warbonds: WarbondEdition[];
};

export type EdgeKind = "standard" | "warbond" | "custom" | "buyback" | "owned";

export type CustomOffer = {
  id: string;
  fromId: string;
  toId: string;
  /** What you would pay for this CCU, in cents. */
  price: number;
  label: string;
};

export type OwnedCcu = {
  id: string;
  fromId: string;
  toId: string;
  /** What you paid, in cents. 0 is a real paid price only when RSI listed $0. An unpriced buy-back leaves this 0 and sets unpriced. */
  paid: number;
  origin: "manual" | "hangar";
  inBuyback: boolean;
  label: string;
  /** RSI listed no price, and the current store gap is not positive, so paid is not an amount to spend. */
  unpriced?: boolean;
  /** True when RSI's buy-back list had no price and paid is only a store estimate. */
  estimated?: boolean;
  /** Store difference in cents, kept so a cleared price can return to the estimate. */
  estimate?: number | null;
  warbond?: boolean;
  giftable?: boolean;
  /** "Billing price" when a paid order supplied this buy-back CCU. */
  priceNote?: string | null;
};

/** An upgrade RSI already applied inside a pack, when the hangar page lists it. */
export type AppliedUpgrade = {
  fromShip: string;
  toShip: string;
  /** What that upgrade cost, in cents. Null when the page names the step but not the price. */
  paid: number | null;
};

export type HangarPledge = {
  id: string;
  /** The RSI pledge. Several hulls from one pack share it. */
  pledgeId?: string;
  name: string;
  shipId: string;
  shipName: string;
  inBuyback: boolean;
  buybackEligible: boolean | null;
  upgraded: boolean;
  /** Melt value in cents, when the page showed one. Null means unknown, not $0. A pack's value is the pledge's, so later hulls leave this null. */
  value: number | null;
  /** "known" when RSI listed a price, including $0. "unknown" when it did not. "estimated" when estimate is the current store price. */
  priceStatus?: "known" | "unknown" | "estimated";
  /** Current store price in cents when priceStatus is "estimated". Never used as $0. */
  estimate?: number | null;
  /** The pledge lists several hulls and does not name them. Not a ship the planner can start from. */
  multiShip?: boolean;
  unknownHulls?: boolean;
  hullCount?: number | null;
  /** This hull's price is the pledge value already stored on another hull with the same pledgeId. */
  samePledge?: boolean;
  /** Applied CCUs listed on this pledge. Used to keep a warbond saving on the ship it upgraded. */
  appliedUpgrades?: AppliedUpgrade[];
  insurance?: string | null;
  giftable?: boolean;
  warbond?: boolean;
  /** False when RSI's upgrade catalog has no ship by this name. The hull stays in the hangar and out of the planners. */
  ccuEligible?: boolean;
  /** YYYY-MM-DD reclaim date from the buy-back card. */
  reclaimAt?: string | null;
  /** Set when a paid billing line supplied this melt. */
  priceNote?: string | null;
};

export type Edge = {
  fromId: string;
  toId: string;
  cost: number;
  kind: EdgeKind;
  label: string;
  rank: number;
  refId?: string;
  paid?: number;
};

export type Step = {
  fromId: string;
  toId: string;
  cost: number;
  kind: EdgeKind;
  label: string;
  refId?: string;
  paid?: number;
};

export type Route = {
  steps: Step[];
  total: number;
  hops: number;
  rank: number;
};
