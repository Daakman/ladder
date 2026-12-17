export type RewardKind = "Concierge reward" | "Referral reward" | "Reward";

const CONCIERGE_TIER =
  /\b(?:vip\s+)?(?:high admiral|grand admiral|space marshal|wing commander|praetorian|legatus navium)\b/i;

/** Concierge or Referral, from the RSI pledge title alone. Other $0 hulls are classified separately. */
export function rewardFromTitle(title: string): "Concierge reward" | "Referral reward" | null {
  if (/\bconcierge\b/i.test(title) || /chairman'?s club/i.test(title) || CONCIERGE_TIER.test(title)) {
    return "Concierge reward";
  }
  if (/\breferral\b/i.test(title)) return "Referral reward";
  return null;
}

export function rewardTooltip(kind: RewardKind): string {
  if (kind === "Concierge reward") return "$0 Concierge reward";
  if (kind === "Referral reward") return "$0 Referral reward";
  return "$0 reward";
}

/**
 * Concierge and Referral come from the title, including after an upgrade.
 * "Reward" is any other standalone hull whose melt is a known $0, not an unknown price or a pack share.
 */
export function classifyReward(input: {
  title: string;
  value: number | null;
  priceStatus?: "known" | "unknown" | "estimated";
  pack?: boolean;
}): RewardKind | null {
  const titled = rewardFromTitle(input.title);
  if (titled) return titled;
  if (input.pack) return null;
  if (input.value !== 0) return null;
  if (input.priceStatus === "unknown" || input.priceStatus === "estimated") return null;
  return "Reward";
}
