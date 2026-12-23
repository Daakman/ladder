import {
  classifyHangarHtml,
  hangarPageWasRewritten,
  lastPagerPage,
  parseHangarHtml,
  rawListRowCount,
  type ParsedHangar,
  type ParsedPledge,
  type ParsedUpgrade,
} from "../../src/hangar/parseHangar";
import { catalogHangar, unresolvedEndpointNames, unresolvedEndpointWarning } from "../../src/hangar/catalogHangar";
import { applyBillingCcus, applyBillingPrices, billingHasNextPage, billingOrderCount, billingShouldContinue, parseBillingHtml, type BillingLine } from "../../src/domain/billing";
import { syncCounts, type SyncCounts, type SyncDiagnostic } from "../../src/hangar/syncTypes";

/** Native pager links omit the locale and the page size. RSI still returns that page. */
export const HANGAR_LIST_URL = "https://robertsspaceindustries.com/account/pledges";
export const BUYBACK_LIST_URL = "https://robertsspaceindustries.com/en/account/buy-back-pledges";
export const BILLING_LIST_URL = "https://robertsspaceindustries.com/en/account/billing";
export const BILLING_PAGE_SIZE = 100;
/** The owner's hangar was 79 pages and buy-backs 32. Leave room for a larger hangar. */
export const MAX_PAGES = 100;
export const PAGE_GAP_MS = 400;
export const HANGAR_PAGE_SIZE: number | null = null;
export const BUYBACK_PAGE_SIZE = 10;

export type FetchedPage = {
  ok: boolean;
  status: number;
  url: string;
  text: () => Promise<string>;
};

export type PageFetch = (url: string) => Promise<FetchedPage>;

export type ReadFailure = {
  kind: "network" | "http" | "parse";
  step: string;
  url: string;
  httpStatus: number | null;
  detail: string;
};

export type ListedPages = {
  hangar: ParsedHangar;
  capped: boolean;
  signedOut: boolean;
  unreadable: boolean;
  warning: string | null;
  failure: ReadFailure | null;
  steps: SyncDiagnostic[];
  pagesSeen: number;
  /** Last page named by RSI's pager. Null when the page has no pager. */
  lastPage: number | null;
  /** The reader stopped because the caller aborted. This is not an empty hangar or a parse failure. */
  cancelled?: boolean;
};

const EMPTY: ParsedHangar = { pledges: [], upgrades: [] };

export function isSignInUrl(url: string): boolean {
  try {
    return /\/connect(?:\/|$)|\/sign-in(?:\/|$)|\/login(?:\/|$)/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

export function pledgePageUrl(base: string, page: number, pageSize: number | null): string {
  const url = new URL(base);
  url.searchParams.set("page", String(page));
  if (pageSize != null) url.searchParams.set("pagesize", String(pageSize));
  return url.toString();
}

function takeItems(parsed: ParsedHangar, inBuyback: boolean): ParsedHangar {
  if (inBuyback) {
    return {
      pledges: parsed.pledges.map((item) => ({ ...item, inBuyback: true })),
      upgrades: parsed.upgrades.map((item) => ({ ...item, inBuyback: true })),
    };
  }
  return {
    pledges: parsed.pledges.filter((item) => !item.inBuyback),
    upgrades: parsed.upgrades.filter((item) => !item.inBuyback),
  };
}

function remember(seen: Set<string>, items: Array<{ id: string }>): Array<{ id: string }> {
  return items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function safeDetail(error: unknown): string {
  if (!(error instanceof Error)) return "Error";
  const message = error.message.replace(/cookie/gi, "[redacted]").slice(0, 160);
  if (message.includes("<")) return error.name;
  return `${error.name}: ${message}`;
}

function failureMessage(failure: ReadFailure): string {
  if (failure.kind === "network") {
    return `Network error while fetching the ${failure.step}. No HTTP response from ${failure.url}.`;
  }
  if (failure.kind === "http") {
    return `RSI returned HTTP ${failure.httpStatus ?? "unknown"} for the ${failure.step} at ${failure.url}. That is an HTTP failure, not an empty hangar.`;
  }
  return `Could not parse the ${failure.step}. HTTP ${failure.httpStatus ?? "none"} from ${failure.url}. ${failure.detail}`;
}

export async function readPledgeList(options: {
  baseUrl: string;
  pageSize: number | null;
  inBuyback: boolean;
  label: string;
  fetchPage: PageFetch;
  delay: (ms: number) => Promise<void>;
  maxPages?: number;
  gapMs?: number;
  signal?: AbortSignal;
  onProgress?: (page: number, last: number | null) => void;
}): Promise<ListedPages> {
  const maxPages = options.maxPages ?? MAX_PAGES;
  const gapMs = options.gapMs ?? PAGE_GAP_MS;
  const seen = new Set<string>();
  const pledges: ParsedPledge[] = [];
  const upgrades: ParsedUpgrade[] = [];
  const steps: SyncDiagnostic[] = [];
  const listClass = options.inBuyback ? "pledges" : "list-items";
  let warnedRewrite = false;
  let pagesSeen = 0;
  let lastPage: number | null = null;

  const finish = (partial: Omit<ListedPages, "steps" | "pagesSeen" | "lastPage">): ListedPages => {
    steps.push({
      step: `${options.label} pages`,
      url: null,
      httpStatus: null,
      outcome: lastPage === null ? `seen ${pagesSeen}` : `seen ${pagesSeen} of ${lastPage}`,
    });
    return { ...partial, steps, pagesSeen, lastPage };
  };
  const cancelled = (): ListedPages =>
    finish({
      hangar: { pledges, upgrades },
      capped: false,
      signedOut: false,
      unreadable: false,
      warning: null,
      failure: null,
      cancelled: true,
    });

  for (let page = 1; page <= maxPages; page += 1) {
    if (options.signal?.aborted) return cancelled();
    options.onProgress?.(page, lastPage);
    if (options.signal?.aborted) return cancelled();
    if (page > 1) await options.delay(gapMs);
    if (options.signal?.aborted) return cancelled();
    const url = pledgePageUrl(options.baseUrl, page, options.pageSize);
    const step = `${options.label} page ${page}`;
    let response: FetchedPage;
    try {
      response = await options.fetchPage(url);
      if (response.status === 429) {
        steps.push({ step: `fetch ${step}`, url, httpStatus: 429, outcome: "retry" });
        await options.delay(gapMs);
        response = await options.fetchPage(url);
      }
    } catch (error) {
      const failure: ReadFailure = { kind: "network", step, url, httpStatus: null, detail: safeDetail(error) };
      steps.push({ step: `fetch ${step}`, url, httpStatus: null, outcome: "network" });
      if (page === 1) return finish({ hangar: EMPTY, capped: false, signedOut: false, unreadable: false, warning: null, failure });
      return finish({
        hangar: { pledges, upgrades },
        capped: false,
        signedOut: false,
        unreadable: false,
        warning: failureMessage(failure),
        failure: null,
      });
    }

    // Record the URL we requested. RSI redirects /account/pledges to /en/account/pledges; that is the same page.
    steps.push({ step: `fetch ${step}`, url, httpStatus: response.status, outcome: response.ok ? "ok" : "http" });
    if (options.signal?.aborted) return cancelled();
    if (isSignInUrl(response.url) || response.status === 401 || response.status === 403) {
      steps.push({ step: `read ${step}`, url, httpStatus: response.status, outcome: "sign-in" });
      if (page === 1) return finish({ hangar: EMPTY, capped: false, signedOut: true, unreadable: false, warning: null, failure: null });
      return finish({
        hangar: { pledges, upgrades },
        capped: false,
        signedOut: false,
        unreadable: false,
        warning: `Stopped reading ${options.label} pages on page ${page}. The session asked for a sign-in.`,
        failure: null,
      });
    }
    if (!response.ok) {
      const failure: ReadFailure = {
        kind: "http",
        step,
        url,
        httpStatus: response.status,
        detail: `HTTP ${response.status}`,
      };
      if (page === 1) return finish({ hangar: EMPTY, capped: false, signedOut: false, unreadable: false, warning: null, failure });
      return finish({
        hangar: { pledges, upgrades },
        capped: false,
        signedOut: false,
        unreadable: false,
        warning: failureMessage(failure),
        failure: null,
      });
    }

    let html = "";
    try {
      html = await response.text();
    } catch (error) {
      const failure: ReadFailure = { kind: "network", step, url, httpStatus: response.status, detail: safeDetail(error) };
      steps.push({ step: `read ${step}`, url, httpStatus: response.status, outcome: "network" });
      if (page === 1) return finish({ hangar: EMPTY, capped: false, signedOut: false, unreadable: false, warning: null, failure });
      return finish({
        hangar: { pledges, upgrades },
        capped: false,
        signedOut: false,
        unreadable: false,
        warning: failureMessage(failure),
        failure: null,
      });
    }

    pagesSeen += 1;
    if (lastPage === null) {
      const named = lastPagerPage(html);
      if (named !== null) lastPage = named;
    }
    options.onProgress?.(page, lastPage);
    if (!warnedRewrite && hangarPageWasRewritten(html)) {
      warnedRewrite = true;
      steps.push({ step: `read ${step}`, url, httpStatus: response.status, outcome: "hangar-xplorer" });
    }

    let taken: ParsedHangar;
    let rawRows = 0;
    try {
      rawRows = rawListRowCount(html, listClass);
      if (page === 1) {
        const kind = classifyHangarHtml(html);
        steps.push({ step: `parse ${step}`, url, httpStatus: response.status, outcome: kind });
        if (kind === "sign-in") return finish({ hangar: EMPTY, capped: false, signedOut: true, unreadable: false, warning: null, failure: null });
        if (kind === "unreadable") {
          return finish({
            hangar: EMPTY,
            capped: false,
            signedOut: false,
            unreadable: true,
            warning: `The ${options.label} page was not a hangar list. That is a parse failure, not an empty hangar.`,
            failure: null,
          });
        }
      } else {
        steps.push({ step: `parse ${step}`, url, httpStatus: response.status, outcome: `${rawRows} rows` });
      }
      taken = takeItems(parseHangarHtml(html), options.inBuyback);
    } catch (error) {
      const failure: ReadFailure = {
        kind: "parse",
        step,
        url,
        httpStatus: response.status,
        detail: `Parser step failed: ${safeDetail(error)}`,
      };
      steps.push({ step: `parse ${step}`, url, httpStatus: response.status, outcome: "parse" });
      if (page === 1) return finish({ hangar: EMPTY, capped: false, signedOut: false, unreadable: false, warning: null, failure });
      return finish({
        hangar: { pledges, upgrades },
        capped: false,
        signedOut: false,
        unreadable: false,
        warning: failureMessage(failure),
        failure: null,
      });
    }

    const freshPledges = remember(seen, taken.pledges) as ParsedPledge[];
    const freshUpgrades = remember(seen, taken.upgrades) as ParsedUpgrade[];
    pledges.push(...freshPledges);
    upgrades.push(...freshUpgrades);
    // A page of paints and gear has rows and zero ships. That is not the end of the list.
    if (rawRows === 0) break;
    if (lastPage !== null && page >= lastPage) break;
    if (page === maxPages) {
      return finish({
        hangar: { pledges, upgrades },
        capped: true,
        signedOut: false,
        unreadable: false,
        warning: `Stopped after ${maxPages} ${options.label} pages. Some pledges may be missing.`,
        failure: null,
      });
    }
  }

  return finish({ hangar: { pledges, upgrades }, capped: false, signedOut: false, unreadable: false, warning: null, failure: null });
}

export type PageCoverage = { seen: number; last: number | null };

export type PledgeSync = {
  status: "signed-out" | "ok" | "unreadable" | "failed" | "cancelled";
  /** "warning" when nothing was kept, or a list stopped before the pager's last page. */
  outcome: "ok" | "warning";
  hangar: ParsedHangar;
  buyback: ParsedHangar;
  warnings: string[];
  counts: SyncCounts;
  message: string | null;
  steps: SyncDiagnostic[];
  pages: { hangar: PageCoverage; buyback: PageCoverage };
};

function rewriteWarning(steps: SyncDiagnostic[]): string | null {
  return steps.some((step) => step.outcome === "hangar-xplorer")
    ? "The downloaded page contains Hangar XPLORer markup. Ladder reads that download, not the hangar drawn on screen. Turn Hangar XPLORer off and sync again if the list looks wrong."
    : null;
}

function coverage(list: ListedPages): PageCoverage {
  return { seen: list.pagesSeen, last: list.lastPage };
}

function shortPageWarning(label: string, list: ListedPages): string | null {
  if (list.lastPage === null || list.pagesSeen >= list.lastPage) return null;
  return `${label} pages seen ${list.pagesSeen} of ${list.lastPage}.`;
}

/**
 * Billing pages are read in the browser. Only closed, paid line items are kept, and only as
 * title plus unit price plus a date. The HTML is discarded before the caller sees a result.
 */
async function readBillingHistory(options: {
  fetchPage: PageFetch;
  delay: (ms: number) => Promise<void>;
  maxPages?: number;
  gapMs?: number;
  signal?: AbortSignal;
  onProgress?: (page: number, last: number | null) => void;
}): Promise<{ lines: BillingLine[]; steps: SyncDiagnostic[]; cancelled: boolean; warning: string | null }> {
  const maxPages = options.maxPages ?? MAX_PAGES;
  const gapMs = options.gapMs ?? PAGE_GAP_MS;
  const lines: BillingLine[] = [];
  const steps: SyncDiagnostic[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    if (options.signal?.aborted) return { lines: [], steps, cancelled: true, warning: null };
    options.onProgress?.(page, null);
    if (page > 1) await options.delay(gapMs);
    if (options.signal?.aborted) return { lines: [], steps, cancelled: true, warning: null };
    const url = pledgePageUrl(BILLING_LIST_URL, page, BILLING_PAGE_SIZE);
    const step = `billing page ${page}`;
    let response: FetchedPage;
    try {
      response = await options.fetchPage(url);
    } catch {
      steps.push({ step: `fetch ${step}`, url, httpStatus: null, outcome: "network" });
      const warning = page === 1 ? "Billing history could not be read. Unmatched buy-backs use the store estimate." : null;
      return { lines, steps, cancelled: false, warning };
    }
    steps.push({ step: `fetch ${step}`, url, httpStatus: response.status, outcome: response.ok ? "ok" : "http" });
    if (options.signal?.aborted) return { lines: [], steps, cancelled: true, warning: null };
    if (isSignInUrl(response.url) || response.status === 401 || response.status === 403) {
      steps.push({ step: `read ${step}`, url: null, httpStatus: response.status, outcome: "sign-in" });
      return {
        lines: [],
        steps,
        cancelled: false,
        warning: "Billing history asked for a sign-in. Unmatched buy-backs use the store estimate.",
      };
    }
    if (!response.ok) {
      if (page === 1) {
        return {
          lines: [],
          steps,
          cancelled: false,
          warning: "Billing history could not be read. Unmatched buy-backs use the store estimate.",
        };
      }
      break;
    }
    let html = "";
    try {
      html = await response.text();
    } catch {
      steps.push({ step: `read ${step}`, url: null, httpStatus: response.status, outcome: "network" });
      return {
        lines,
        steps,
        cancelled: false,
        warning: "Billing history could not be read. Unmatched buy-backs use the store estimate.",
      };
    }
    const pageLines = parseBillingHtml(html);
    const orderRows = billingOrderCount(html);
    const hasNext = billingHasNextPage(html, page);
    lines.push(...pageLines);
    steps.push({ step: `read ${step}`, url: null, httpStatus: response.status, outcome: pageLines.length ? "priced" : "empty" });
    if (!billingShouldContinue({ priced: pageLines.length, orderRows, pageSize: BILLING_PAGE_SIZE, hasNext })) break;
  }
  return { lines, steps, cancelled: false, warning: null };
}

/** One hangar read: pledge pages, then the buy-back pages. A hangar page of only paints does not skip buy-backs. */
export async function syncAllPledgePages(
  fetchPage: PageFetch,
  options?: {
    delay?: (ms: number) => Promise<void>;
    maxPages?: number;
    gapMs?: number;
    signal?: AbortSignal;
    includeBilling?: boolean;
    onProgress?: (progress: { section: "hangar" | "buy-back" | "billing"; page: number; last: number | null }) => void;
  },
): Promise<PledgeSync> {
  const delay = options?.delay ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const shared = {
    fetchPage,
    delay,
    maxPages: options?.maxPages,
    gapMs: options?.gapMs,
    signal: options?.signal,
  };
  const hangar = await readPledgeList({
    ...shared,
    baseUrl: HANGAR_LIST_URL,
    pageSize: HANGAR_PAGE_SIZE,
    inBuyback: false,
    label: "hangar",
    onProgress: (page, last) => options?.onProgress?.({ section: "hangar", page, last }),
  });
  if (hangar.cancelled) {
    return {
      status: "cancelled",
      outcome: "warning",
      hangar: EMPTY,
      buyback: EMPTY,
      warnings: [],
      counts: { ships: 0, ccus: 0, buybacks: 0 },
      message: "Sync cancelled.",
      steps: hangar.steps,
      pages: { hangar: coverage(hangar), buyback: { seen: 0, last: null } },
    };
  }
  const hangarRewrite = rewriteWarning(hangar.steps);
  if (hangar.signedOut) {
    return {
      status: "signed-out",
      outcome: "warning",
      hangar: EMPTY,
      buyback: EMPTY,
      warnings: [],
      counts: { ships: 0, ccus: 0, buybacks: 0 },
      message: null,
      steps: hangar.steps,
      pages: { hangar: coverage(hangar), buyback: { seen: 0, last: null } },
    };
  }
  await delay(options?.gapMs ?? PAGE_GAP_MS);
  const buyback = await readPledgeList({
    ...shared,
    baseUrl: BUYBACK_LIST_URL,
    pageSize: BUYBACK_PAGE_SIZE,
    inBuyback: true,
    label: "buy-back",
    onProgress: (page, last) => options?.onProgress?.({ section: "buy-back", page, last }),
  });
  if (buyback.cancelled) {
    return {
      status: "cancelled",
      outcome: "warning",
      hangar: hangar.hangar,
      buyback: EMPTY,
      warnings: [],
      counts: { ships: 0, ccus: 0, buybacks: 0 },
      message: "Sync cancelled.",
      steps: [...hangar.steps, ...buyback.steps],
      pages: { hangar: coverage(hangar), buyback: coverage(buyback) },
    };
  }
  const hangarItems = catalogHangar(hangar.failure ? EMPTY : hangar.hangar);
  const buybackItems = catalogHangar(buyback.signedOut || buyback.failure ? EMPTY : buyback.hangar);
  const counts = syncCounts(hangarItems, buybackItems);
  const warnings = [
    hangar.failure ? failureMessage(hangar.failure) : hangar.warning,
    hangarRewrite,
    shortPageWarning("Hangar", hangar),
    buyback.failure ? failureMessage(buyback.failure) : buyback.warning,
    rewriteWarning(buyback.steps),
    shortPageWarning("Buy-back", buyback),
  ].filter((warning): warning is string => Boolean(warning));
  if (buyback.signedOut) warnings.push("The buy-back page asked for a sign-in. Ships and CCUs from the hangar were still read.");
  if (buyback.unreadable) warnings.push("The buy-back page could not be read. Ships and CCUs from the hangar were still read.");
  const missingEndpoints = [...unresolvedEndpointNames(hangarItems), ...unresolvedEndpointNames(buybackItems)];
  const missingWarning = unresolvedEndpointWarning(missingEndpoints);
  if (missingWarning) warnings.push(missingWarning);
  const kept = counts.ships + counts.ccus + counts.buybacks;
  if (kept === 0) warnings.unshift("Read 0 pledges, CCUs, and buy-backs.");
  const incomplete =
    hangar.pagesSeen < (hangar.lastPage ?? hangar.pagesSeen) || buyback.pagesSeen < (buyback.lastPage ?? buyback.pagesSeen);
  const outcome =
    kept === 0 ||
    incomplete ||
    missingEndpoints.length > 0 ||
    hangar.capped ||
    buyback.capped ||
    hangar.failure ||
    hangar.unreadable ||
    buyback.failure ||
    buyback.unreadable
      ? "warning"
      : "ok";
  const bothFailed = hangar.failure && (buyback.failure || buyback.signedOut);
  if (bothFailed) {
    return {
      status: "failed",
      outcome: "warning",
      hangar: EMPTY,
      buyback: EMPTY,
      warnings,
      counts,
      message: failureMessage(hangar.failure as ReadFailure),
      steps: [...hangar.steps, ...buyback.steps],
      pages: { hangar: coverage(hangar), buyback: coverage(buyback) },
    };
  }
  if (hangar.unreadable && buyback.unreadable && kept === 0) {
    return {
      status: "unreadable",
      outcome: "warning",
      hangar: EMPTY,
      buyback: EMPTY,
      warnings,
      counts,
      message: "RSI returned a page Ladder could not read as a hangar. That is a parse failure, not an empty hangar. Step: parse hangar page 1.",
      steps: [...hangar.steps, ...buyback.steps],
      pages: { hangar: coverage(hangar), buyback: coverage(buyback) },
    };
  }
  const steps = [...hangar.steps, ...buyback.steps];
  let pricedBuyback = buybackItems;
  if (options?.includeBilling !== false && !buyback.failure && !buyback.signedOut) {
    const billing = await readBillingHistory({
      fetchPage,
      delay,
      maxPages: options?.maxPages,
      gapMs: options?.gapMs,
      signal: options?.signal,
      onProgress: (page, last) => options?.onProgress?.({ section: "billing", page, last }),
    });
    steps.push(...billing.steps);
    if (billing.cancelled) {
      return {
        status: "cancelled",
        outcome: "warning",
        hangar: hangarItems,
        buyback: buybackItems,
        warnings: [],
        counts: { ships: 0, ccus: 0, buybacks: 0 },
        message: "Sync cancelled.",
        steps,
        pages: { hangar: coverage(hangar), buyback: coverage(buyback) },
      };
    }
    if (billing.warning) warnings.push(billing.warning);
    pricedBuyback = {
      pledges: applyBillingPrices(buybackItems.pledges, billing.lines),
      upgrades: applyBillingCcus(buybackItems.upgrades, billing.lines),
    };
  }
  const finalOutcome = warnings.length > 0 ? "warning" : outcome;
  return {
    status: "ok",
    outcome: finalOutcome,
    hangar: hangarItems,
    buyback: pricedBuyback,
    warnings,
    counts,
    message: finalOutcome === "warning" ? warnings.join(" ") || "The hangar read looks incomplete." : null,
    steps,
    pages: { hangar: coverage(hangar), buyback: coverage(buyback) },
  };
}

/** One network sync at a time. A second caller waits for the sync already running. */
export function createSyncGate<T>(run: () => Promise<T>): () => Promise<T> {
  let current: Promise<T> | null = null;
  return () => {
    if (current) return current;
    const task = run().finally(() => {
      if (current === task) current = null;
    });
    current = task;
    return task;
  };
}
