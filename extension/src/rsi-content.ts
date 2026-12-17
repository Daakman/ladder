import { catalogHangar } from "../../src/hangar/catalogHangar";
import { isLadderExport, type HangarDiagnostics, type LadderExport } from "../../src/domain/transfer";
import { normalizeRsiPayload } from "../../src/domain/rsiCatalog";
import { RSI_UPGRADE_ENDPOINT, rsiShipQueryBody } from "../../src/domain/rsiQuery";
import type { PriceCatalog } from "../../src/domain/types";
import { syncAllPledgePages, type FetchedPage, type PledgeSync } from "./pledgePages";

export { catalogHangar };

type PageKind = "hangar" | "buyback" | "store" | "other";

function pageKind(): PageKind {
  const path = location.pathname;
  if (/buy-back-pledges/i.test(path)) return "buyback";
  if (/account\/pledges/i.test(path)) return "hangar";
  if (/pledge/i.test(path)) return "store";
  return "other";
}

async function sessionFlag(key: string): Promise<boolean> {
  try {
    const stored = await chrome.storage.session.get(key);
    return stored[key] === true;
  } catch {
    return false;
  }
}

async function setSessionFlag(key: string): Promise<void> {
  try {
    await chrome.storage.session.set({ [key]: true });
  } catch {
    /* A later visit can read again if session storage is unavailable. */
  }
}

function send(message: unknown): Promise<{ snapshot?: unknown }> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(response ?? {});
    });
  });
}

async function fetchHere(url: string): Promise<FetchedPage> {
  const response = await fetch(url, { method: "GET", credentials: "include", redirect: "follow" });
  return { ok: response.ok, status: response.status, url: response.url, text: () => response.text() };
}

async function readPrices(): Promise<PriceCatalog | null> {
  const response = await fetch(RSI_UPGRADE_ENDPOINT, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: rsiShipQueryBody(),
  });
  if (!response.ok) return null;
  return normalizeRsiPayload(await response.json(), new Date().toISOString());
}

function mountPanel(kind: "hangar" | "buyback"): {
  setStatus: (text: string) => void;
  setJson: (json: string) => void;
  onRead: (fn: () => void) => void;
  onPrices: (fn: () => void) => void;
  onCopy: (fn: () => void) => void;
  onDownload: (fn: () => void) => void;
} {
  const style = document.createElement("style");
  style.textContent = `
    #ladder-panel { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; width: 260px;
      background: #171d24; color: #ebe6db; border: 1px solid #313b46; border-radius: 12px;
      padding: 12px; font: 14px/1.4 "Segoe UI", sans-serif; box-shadow: 0 12px 30px rgba(0,0,0,.35); }
    #ladder-panel h2 { margin: 0 0 4px; font-size: 14px; letter-spacing: .12em; }
    #ladder-panel p { margin: 0 0 8px; color: #a7b0b9; }
    #ladder-panel button, #ladder-panel a { display: block; width: 100%; margin-top: 6px; text-align: center;
      background: #e0a45a; color: #2a2116; text-decoration: none; border: 0; border-radius: 8px; padding: 7px; font-weight: 650; cursor: pointer; }
    #ladder-panel button.secondary, #ladder-panel a.secondary { background: transparent; color: #ebe6db; border: 1px solid #313b46; }
  `;
  document.documentElement.appendChild(style);
  const panel = document.createElement("aside");
  panel.id = "ladder-panel";
  panel.innerHTML = `
    <h2>LADDER</h2>
    <p>Read-only. Does not apply, melt, gift, or buy.</p>
    <p>Downloads RSI's own page. Hangar XPLORer can redraw the list on screen; that redraw is not imported.</p>
    <p id="ladder-status">${kind === "buyback" ? "Buy-back page" : "My Hangar"}</p>
    <button type="button" id="ladder-read">Read this page</button>
    <button type="button" id="ladder-copy" class="secondary">Copy JSON</button>
    <a id="ladder-download" class="secondary" download="ladder-hangar.json" href="#">Download JSON</a>
    <button type="button" id="ladder-prices" class="secondary">Refresh prices</button>
  `;
  document.documentElement.appendChild(panel);
  const status = panel.querySelector("#ladder-status");
  const download = panel.querySelector("#ladder-download");
  return {
    setStatus(text) {
      if (status) status.textContent = text;
    },
    setJson(next) {
      if (download instanceof HTMLAnchorElement) download.href = URL.createObjectURL(new Blob([next], { type: "application/json" }));
    },
    onRead(fn) {
      panel.querySelector("#ladder-read")?.addEventListener("click", fn);
    },
    onPrices(fn) {
      panel.querySelector("#ladder-prices")?.addEventListener("click", fn);
    },
    onCopy(fn) {
      panel.querySelector("#ladder-copy")?.addEventListener("click", fn);
    },
    onDownload(fn) {
      download?.addEventListener("click", (event) => {
        event?.preventDefault();
        fn();
      });
    },
  };
}

async function main(): Promise<void> {
  const kind = pageKind();
  const panel = kind === "hangar" || kind === "buyback" ? mountPanel(kind) : null;
  let current: LadderExport | null = null;

  function showSnapshot(snapshot: LadderExport, extra?: string): void {
    current = snapshot;
    const pages = snapshot.diagnostics?.pages;
    const coverage =
      pages?.hangar && pages.buyback
        ? `${snapshot.diagnostics?.outcome ?? "saved"}. Hangar seen ${pages.hangar.seen} of ${pages.hangar.last ?? "?"}. Buy-backs seen ${pages.buyback.seen} of ${pages.buyback.last ?? "?"}.`
        : "";
    const price = snapshot.prices?.retrievedAt ? `Prices as of ${snapshot.prices.retrievedAt}.` : "";
    const exported = snapshot.exportedAt ? `Exported ${snapshot.exportedAt}.` : "";
    panel?.setStatus([coverage, snapshot.diagnostics?.message ?? "", price, exported, extra].filter(Boolean).join(" "));
    try {
      panel?.setJson(JSON.stringify(snapshot, null, 2));
    } catch {
      /* The status still shows this snapshot's exportedAt if the download link cannot be built. */
    }
  }

  function savedExport(value: unknown): LadderExport | null {
    return isLadderExport(value) ? value : null;
  }

  /** Download and Copy read storage at click time, so a reload cannot keep serving the previous file. */
  async function newest(extra?: string): Promise<LadderExport | null> {
    try {
      const stored = await send({ type: "get-snapshot" });
      const snapshot = savedExport(stored.snapshot);
      if (snapshot) {
        showSnapshot(snapshot, extra);
        return snapshot;
      }
    } catch {
      /* The snapshot held in memory is the last one this page wrote. */
    }
    if (current) showSnapshot(current, extra);
    return current;
  }

  function diagnosticsFor(result: PledgeSync, at: string): HangarDiagnostics {
    const outcome = result.status === "signed-out" ? "signed-out" : result.status === "ok" ? result.outcome : "error";
    const message =
      result.message ??
      (result.warnings.length
        ? result.warnings.join(" ")
        : `${result.counts.ships} ships, ${result.counts.ccus} CCUs, ${result.counts.buybacks} buy-backs.`);
    return {
      extensionVersion: chrome.runtime.getManifest().version,
      outcome,
      message,
      at,
      steps: result.steps,
      counts: result.counts,
      pages: result.pages,
    };
  }

  function fallbackExport(exportedAt: string, result: PledgeSync, diagnostics: HangarDiagnostics): LadderExport {
    return {
      kind: "ladder-hangar",
      exportedAt,
      pledges: [...result.hangar.pledges, ...result.buyback.pledges],
      upgrades: [...result.hangar.upgrades, ...result.buyback.upgrades],
      prices: current?.prices ?? null,
      storeCredit: current?.storeCredit ?? null,
      diagnostics,
    };
  }

  async function scan(): Promise<void> {
    if (kind !== "hangar" && kind !== "buyback") return;
    if (current) showSnapshot(current, "Reading hangar and buy-backs…");
    else panel?.setStatus("Reading hangar and buy-backs…");
    const result = await syncAllPledgePages(fetchHere);
    const exportedAt = new Date().toISOString();
    const diagnostics = diagnosticsFor(result, exportedAt);
    if (result.status === "ok") {
      const saved = await send({
        type: "merge-snapshot",
        exportedAt,
        hangar: result.hangar,
        buyback: result.buyback,
        diagnostics,
      });
      const snapshot = savedExport(saved.snapshot);
      if (snapshot) {
        showSnapshot(snapshot);
        return;
      }
    }
    showSnapshot(fallbackExport(exportedAt, result, diagnostics));
  }

  async function prices(): Promise<void> {
    if (current) showSnapshot(current, "Reading RSI ship prices…");
    else panel?.setStatus("Reading RSI ship prices…");
    const catalog = await readPrices();
    if (!catalog) {
      const note = "RSI prices did not load. The planner can use its bundled catalog.";
      if (current) showSnapshot(current, note);
      else panel?.setStatus(note);
      return;
    }
    const exportedAt = catalog.retrievedAt;
    const diagnostics: HangarDiagnostics = current?.diagnostics
      ? { ...current.diagnostics, at: exportedAt }
      : { outcome: "ok", message: `Prices as of ${exportedAt}.`, steps: [], at: exportedAt };
    const saved = await send({ type: "merge-snapshot", exportedAt, prices: catalog, diagnostics });
    const snapshot = savedExport(saved.snapshot);
    if (snapshot) {
      showSnapshot(snapshot);
      return;
    }
    showSnapshot({
      kind: "ladder-hangar",
      exportedAt,
      pledges: current?.pledges ?? [],
      upgrades: current?.upgrades ?? [],
      prices: catalog,
      storeCredit: current?.storeCredit ?? null,
      diagnostics,
    });
  }

  function downloadSnapshot(snapshot: LadderExport): void {
    const link = document.createElement("a");
    link.download = "ladder-hangar.json";
    link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
    document.documentElement.appendChild(link);
    const open = link.click?.bind(link);
    open?.();
    link.remove?.();
  }

  panel?.onRead(() => {
    void scan().catch(() => panel?.setStatus("Could not read this page."));
  });
  panel?.onPrices(() => {
    void prices().catch(() => panel?.setStatus("RSI prices did not load."));
  });
  panel?.onCopy(() => {
    void newest().then((snapshot) => {
      if (!snapshot) return;
      const text = JSON.stringify(snapshot, null, 2);
      void navigator.clipboard.writeText(text).then(
        () => showSnapshot(snapshot, "Copied. Paste it into Ladder."),
        () => showSnapshot(snapshot, "Clipboard was blocked. Use Download JSON."),
      );
    });
  });
  panel?.onDownload(() => {
    void newest().then((snapshot) => {
      if (snapshot) downloadSnapshot(snapshot);
    });
  });

  if (panel) {
    try {
      const stored = await send({ type: "get-snapshot" });
      const snapshot = savedExport(stored.snapshot);
      if (snapshot) showSnapshot(snapshot);
    } catch {
      /* A fresh read can still fill the panel. */
    }
  }

  if (kind === "hangar" || kind === "buyback") {
    if (!(await sessionFlag("ladderHangarRead"))) {
      try {
        await scan();
        await setSessionFlag("ladderHangarRead");
        await setSessionFlag("ladderBuybackRead");
      } catch {
        panel?.setStatus("Could not read this page. Use Read this page after you sign in.");
      }
    }
  }
  if (kind !== "other" && !(await sessionFlag("ladderPricesRead"))) {
    await prices().catch(() => undefined);
    await setSessionFlag("ladderPricesRead");
  }
}

if (window.top === window && !(window as unknown as { __ladderReader?: boolean }).__ladderReader) {
  (window as unknown as { __ladderReader?: boolean }).__ladderReader = true;
  void main();
}
