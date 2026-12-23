import { formatUsd } from "./money";

const KEY = "ladder.savedChains.v1";

export type SavedStep = {
  fromName: string;
  toName: string;
  kind: string;
  label: string;
  cost: number;
  buy: boolean;
  paid?: number;
};

export type SavedLink = {
  startName: string;
  targetName: string;
  steps: SavedStep[];
  total: number;
  melt: number;
  cash: number;
  credit: number;
};

export type SavedDraft = {
  planMode: "one" | "joint";
  startId: string | null;
  startPledgeId: string | null;
  targetId: string | null;
  optimizePledge: boolean;
  /** Hangar pledge or a fresh catalog hull. Older saves omit this. */
  startSource?: "hangar" | "catalog";
  /** Minimize new money, or count what owned CCUs cost. Older saves omit this. */
  goal?: "new-money" | "total";
  /** Include buy-back ships and buy-back CCUs. Older saves omit this. */
  useBuybacks?: boolean;
  jointRows: Array<{
    id: string;
    targetId: string | null;
    startId: string | null;
    pledgeId: string | null;
    manualStart?: boolean;
  }>;
};

export type SavedChain = {
  id: string;
  name: string;
  savedAt: string;
  mode: "one" | "joint";
  startName: string | null;
  targetName: string | null;
  targetCount: number;
  stepCount: number;
  spend: number;
  cash: number;
  credit: number;
  melt: number;
  /** Cash still to pay. Older saves omit this and the card uses cash. */
  newMoney?: number;
  /** Hulls, owned CCUs, buy-backs, and new CCUs. Older saves omit this and the card uses spend. */
  totalCost?: number;
  /** Straight CCU minus total cost. Older saves omit this. */
  savings?: number;
  links: SavedLink[];
  draft: SavedDraft;
};

export function savedMoney(parts: { newMoney: number; totalCost: number; credit: number }): {
  newMoney: number;
  totalCost: number;
  credit: number;
  melt: number;
} {
  return {
    newMoney: parts.newMoney,
    totalCost: parts.totalCost,
    credit: parts.credit,
    melt: parts.totalCost - parts.newMoney - parts.credit,
  };
}

export function formatChainSummary(chain: Pick<SavedChain, "stepCount" | "newMoney" | "totalCost" | "credit" | "melt" | "spend" | "cash">): string {
  const totalCost = chain.totalCost ?? chain.spend;
  const newMoney = chain.newMoney ?? chain.cash;
  const steps = `${chain.stepCount} ${chain.stepCount === 1 ? "step" : "steps"}`;
  return `${steps} · New money ${formatUsd(newMoney)} · Total cost ${formatUsd(totalCost)} · Buy-back credit ${formatUsd(chain.credit)} · Owned melt ${formatUsd(chain.melt)}`;
}

export function defaultChainName(input: { mode: "one" | "joint"; startName: string; targetName: string; targetCount: number }): string {
  if (input.mode === "joint") {
    const label = input.targetCount === 1 ? "target" : "targets";
    return `Fleet (${input.targetCount} ${label})`;
  }
  return `${input.startName} → ${input.targetName}`;
}

export function formatApplyLine(step: SavedStep): string {
  const hop = `${step.fromName} → ${step.toName}`;
  if (step.kind === "buyback") {
    const price = step.label.includes("store estimate")
      ? `${formatUsd(step.cost)} (store estimate (not your paid price))`
      : formatUsd(step.cost);
    return `Buy back the CCU, ${hop}, for ${price}. Then apply it to this pledge.`;
  }
  if (!step.buy) return `Apply the CCU you own, ${hop}. Counted as ${formatUsd(step.cost)}.`;
  const kind = step.kind === "standard" ? "standard CCU" : step.label;
  return `Buy a ${kind}, ${hop}, for ${formatUsd(step.cost)}. Then apply it to this pledge.`;
}

export function chainRoute(chain: SavedChain): string {
  if (chain.mode === "joint") {
    const label = chain.targetCount === 1 ? "target" : "targets";
    return `${chain.targetCount} ${label}`;
  }
  return `${chain.startName ?? "Start"} → ${chain.targetName ?? "Target"}`;
}

function isStep(value: unknown): value is SavedStep {
  if (!value || typeof value !== "object") return false;
  const step = value as SavedStep;
  return typeof step.fromName === "string" && typeof step.toName === "string" && typeof step.kind === "string" && typeof step.cost === "number" && typeof step.buy === "boolean";
}

function isLink(value: unknown): value is SavedLink {
  if (!value || typeof value !== "object") return false;
  const link = value as SavedLink;
  return typeof link.startName === "string" && typeof link.targetName === "string" && Array.isArray(link.steps) && link.steps.every(isStep);
}

function isDraft(value: unknown): value is SavedDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as SavedDraft;
  return (draft.planMode === "one" || draft.planMode === "joint") && Array.isArray(draft.jointRows);
}

function isChain(value: unknown): value is SavedChain {
  if (!value || typeof value !== "object") return false;
  const chain = value as SavedChain;
  return (
    typeof chain.id === "string" &&
    typeof chain.name === "string" &&
    typeof chain.savedAt === "string" &&
    (chain.mode === "one" || chain.mode === "joint") &&
    typeof chain.stepCount === "number" &&
    typeof chain.spend === "number" &&
    Array.isArray(chain.links) &&
    chain.links.every(isLink) &&
    isDraft(chain.draft)
  );
}

export function loadSavedChains(): SavedChain[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { version?: number; chains?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.chains)) return [];
    return parsed.chains.filter(isChain);
  } catch {
    return [];
  }
}

export function saveSavedChains(chains: SavedChain[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, chains }));
  } catch {
    /* Quota or blocked storage leaves the last saved copy in place. */
  }
}

export function renameSavedChain(chains: SavedChain[], id: string, name: string): SavedChain[] {
  const next = name.trim();
  if (!next) return chains;
  return chains.map((chain) => (chain.id === id ? { ...chain, name: next } : chain));
}

export function deleteSavedChain(chains: SavedChain[], id: string): SavedChain[] {
  return chains.filter((chain) => chain.id !== id);
}

export function duplicateSavedChain(chains: SavedChain[], id: string, nextId: string, savedAt: string): SavedChain[] {
  const found = chains.find((chain) => chain.id === id);
  if (!found) return chains;
  const copy: SavedChain = { ...found, id: nextId, name: `${found.name} copy`, savedAt };
  return [copy, ...chains];
}
