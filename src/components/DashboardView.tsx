import { useEffect, useRef, useState } from "react";
import { formatUsd, formatWhen } from "../domain/money";
import type { PortfolioSuggestions } from "../domain/portfolio";
import type { SavedChain } from "../domain/savedChains";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { pledgeValueTotal, type HangarRow } from "../hangar/hangarView";
import { describeSync, type SyncView } from "../hangar/syncCopy";
import type { SyncPhase } from "../hangar/syncTypes";

function ExtensionDownload({ id }: { id: string }) {
  return (
    <a className="file" id={id} href="/ladder-extension.zip" download="ladder-hangar-reader.zip">
      Download extension
    </a>
  );
}

function ExtensionSteps() {
  return (
    <>
      <ol className="install">
        <li>Unzip the download.</li>
        <li>
          Open <code>chrome://extensions</code>.
        </li>
        <li>Turn on Developer mode.</li>
        <li>Choose Load unpacked and pick the unzipped folder.</li>
      </ol>
      <p className="hint">To update, replace that folder&apos;s contents and click reload on its card.</p>
    </>
  );
}

export function DashboardView(props: {
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  warnings: string[];
  onDismissWarnings?: () => void;
  sync: SyncPhase;
  diagnostics: string | null;
  coverage: string | null;
  outdated: boolean;
  shown: number;
  counts: { activeShips: number; activeCcus: number; buybackShips: number; buybackCcus: number };
  unappliedCcuPaid?: number;
  priceStatus: string;
  priceNote: string | null;
  includeBilling?: boolean;
  onIncludeBilling?: (value: boolean) => void;
  onSync: () => void;
  onCancelSync?: () => void;
  onImportText: (text: string) => void;
  onClearHangar: () => void;
  onRefreshPrices: () => void;
  checkingPrices: boolean;
  ships?: Ship[];
  suggestions?: PortfolioSuggestions;
  shipRows?: HangarRow[];
  savedChains?: SavedChain[];
  onPlanTarget?: (targetId: string) => void;
  onPlanChain?: () => void;
  onOpenChain?: (chain: SavedChain) => void;
}) {
  const loaded = props.shown > 0 || props.pledges.length > 0;
  const [paste, setPaste] = useState("");
  const [copied, setCopied] = useState(false);
  const [diagnosticsFallback, setDiagnosticsFallback] = useState<string | null>(null);
  const [dataOpen, setDataOpen] = useState(!loaded);
  const [confirmClear, setConfirmClear] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!confirmClear) return;
    confirmRef.current?.scrollIntoView({ block: "nearest" });
  }, [confirmClear]);
  useEffect(() => {
    if (loaded) setDataOpen(false);
  }, [loaded]);
  const view: SyncView = describeSync(props.sync, props.shown);
  const syncing = props.sync.phase === "syncing";
  const syncedAt = props.sync.phase === "synced" ? formatWhen(props.sync.at) : null;
  const suggestions = props.suggestions ?? { ownedSavings: 0, chains: [] };
  const shipRows = props.shipRows ?? [];
  const ccuValue = shipRows.reduce((sum, row) => sum + (row.ccuValue ?? 0), 0);
  const knownSavings = shipRows.reduce((sum, row) => {
    if (row.value === null || row.ccuValue === null || row.ccuValue === undefined) return sum;
    return sum + (row.ccuValue - row.value);
  }, 0);
  const recent = (props.savedChains ?? []).slice(0, 3);

  return (
    <section id="view-dashboard">
      <div className="sync-bar">
        <div>
          <strong>{syncing ? view.title : syncedAt ? `Last synced ${syncedAt}` : view.title}</strong>
          {props.coverage ? <span id="page-coverage">{props.coverage}</span> : null}
        </div>
        <div className="row-actions">
          <button type="button" id="sync-hangar" onClick={props.onSync} disabled={syncing}>
            {syncing ? "Syncing hangar…" : "Sync hangar"}
          </button>
          {syncing ? (
            <button type="button" id="cancel-sync" className="ghost" onClick={props.onCancelSync}>
              Cancel
            </button>
          ) : null}
        </div>
      </div>
      <label className="check">
        <input
          id="include-billing"
          type="checkbox"
          checked={props.includeBilling !== false}
          onChange={(event) => props.onIncludeBilling?.(event.target.checked)}
        />
        Use billing history for buy-back prices
      </label>
      <p className="hint" id="billing-privacy">
        Matching uses the ship title, paid amount, and order date in this browser. Addresses, payment methods, names, and order ids are discarded.
      </p>
      <article className="hero-card">
        <div>
          <span>Active ships melt value</span>
          <strong className="mono hero-total" id="pledge-value">
            {formatUsd(pledgeValueTotal(props.pledges))}
          </strong>
          <small id="hero-retail">
            Current retail upgrade value {formatUsd(ccuValue)}
            {shipRows.some((row) => row.value !== null && row.ccuValue != null) ? ` · Savings ${formatUsd(knownSavings)}` : ""}
          </small>
          <small id="hero-ccu-paid">Unapplied active CCUs paid {formatUsd(props.unappliedCcuPaid ?? 0)}</small>
        </div>
        <div className="hero-counts">
          <span>
            Active ships <strong className="mono" id="count-active-ships">{props.counts.activeShips}</strong>
          </span>
          <span>
            Active CCUs <strong className="mono" id="count-active-ccus">{props.counts.activeCcus}</strong>
          </span>
          <span>
            Buy-back ships <strong className="mono" id="count-buyback-ships">{props.counts.buybackShips}</strong>
          </span>
          <span>
            Buy-back CCUs <strong className="mono" id="count-buyback-ccus">{props.counts.buybackCcus}</strong>
          </span>
        </div>
      </article>
      <div className="home-grid">
        <article className="card">
          <h2>Savings potential</h2>
          <p className="lede">
            Owned CCUs can save <strong className="mono save">{formatUsd(suggestions.ownedSavings)}</strong> versus catalog hops.
          </p>
          {suggestions.chains.length === 0 ? <p className="hint">Sync a hangar with an owned CCU to see reachable targets.</p> : null}
          <ul className="plain">
            {suggestions.chains.map((chain) => (
              <li key={chain.targetId}>
                <div>
                  <strong>{chain.targetName}</strong>
                  <small>
                    From {chain.startName} · New money {formatUsd(chain.newMoney)} · Save {formatUsd(chain.savings)}
                  </small>
                </div>
                <button type="button" onClick={() => props.onPlanTarget?.(chain.targetId)}>
                  Plan
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="ghost" onClick={() => props.onPlanChain?.()}>
            Plan a chain
          </button>
        </article>
        <article className="card">
          <h2>Recent chains</h2>
          {recent.length === 0 ? <p className="hint">Saved chains show up here after you keep one from Create CCU Chains.</p> : null}
          <ul className="plain">
            {recent.map((chain) => (
              <li key={chain.id}>
                <div>
                  <strong>{chain.name}</strong>
                  <small>{formatWhen(chain.savedAt)}</small>
                </div>
                <button type="button" className="ghost" onClick={() => props.onOpenChain?.(chain)}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </article>
      </div>
      <div id="sync-status" aria-live="polite">
        {props.sync.phase === "signed-out" || (props.sync.phase === "error" && props.shown > 0) ? (
          <p className="banner problem">
            {props.sync.phase === "signed-out" ? (
              <span>
                Sign in at{" "}
                <a href="https://robertsspaceindustries.com/" target="_blank" rel="noreferrer">
                  robertsspaceindustries.com
                </a>
                , then click Sync hangar again.
              </span>
            ) : null}
            {props.sync.phase === "error" && props.shown > 0 ? <span>Showing the hangar from the last successful sync.</span> : null}
          </p>
        ) : null}
        {props.diagnostics ? (
          <button
            type="button"
            className="ghost"
            id="copy-diagnostics"
            onClick={() => {
              const text = props.diagnostics ?? "";
              void navigator.clipboard.writeText(text).then(
                () => {
                  setCopied(true);
                  setDiagnosticsFallback(null);
                },
                () => {
                  setCopied(false);
                  setDiagnosticsFallback(text);
                },
              );
            }}
          >
            {copied ? "Copied" : "Copy diagnostics"}
          </button>
        ) : null}
        {diagnosticsFallback ? <textarea id="sync-diagnostics" readOnly rows={6} value={diagnosticsFallback} /> : null}
        {props.outdated ? (
          <p className="notice" id="extension-outdated">
            Your extension is out of date. Download the current one below, replace the folder, and reload it in Chrome.
          </p>
        ) : null}
      </div>
      <p className="hint" id="price-status">
        {props.priceStatus}
        {props.priceNote ? ` ${props.priceNote}` : ""}{" "}
        <button type="button" className="text" onClick={props.onRefreshPrices} disabled={props.checkingPrices}>
          Refresh prices
        </button>
      </p>
      {props.warnings.length > 0 ? (
        <div className="notice" id="import-notices">
          <p>
            {props.warnings.length} import {props.warnings.length === 1 ? "notice" : "notices"}
          </p>
          <ul className="warnings">
            {props.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
          {props.onDismissWarnings ? (
            <button type="button" onClick={props.onDismissWarnings}>
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}
      <details className="data-drawer" open={dataOpen} onToggle={(event) => setDataOpen((event.target as HTMLDetailsElement).open)}>
        <summary>Data & extension</summary>
        <div className="row-actions">
          <label className="file">
            Import file
            <input
              type="file"
              accept="application/json,.json"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                props.onImportText(await file.text());
              }}
            />
          </label>
          <ExtensionDownload id="download-extension" />
          {confirmClear ? (
            <div className="confirm-row" id="clear-hangar-confirm" ref={confirmRef}>
              <span>Erase the hangar?</span>
              <button
                type="button"
                id="confirm-clear-hangar"
                onClick={() => {
                  setConfirmClear(false);
                  props.onClearHangar();
                }}
              >
                Confirm clear
              </button>
              <button type="button" className="ghost" id="cancel-clear-hangar" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="ghost"
              id="clear-hangar"
              onClick={() => setConfirmClear(true)}
              disabled={props.pledges.length === 0 && props.owned.every((item) => item.origin !== "hangar")}
            >
              Clear hangar
            </button>
          )}
        </div>
        {view.showSteps || props.outdated ? <ExtensionSteps /> : null}
        <p className="hint" id="xplorer-note">
          Hangar XPLORer can redraw the hangar on RSI. Ladder downloads RSI&apos;s own page, so that redraw is not what gets imported.
        </p>
        <label className="stack" htmlFor="hangar-json">
          Paste JSON. Prices in the file are US cents.
          <textarea
            id="hangar-json"
            rows={5}
            value={paste}
            placeholder='{"pledges":[{"ship":"Aurora Mk I MR","name":"Aurora"}],"upgrades":[{"from":"Aurora Mk I MR","to":"300i","paid":2500}]}'
            onChange={(event) => setPaste(event.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            props.onImportText(paste);
            setPaste("");
          }}
          disabled={!paste.trim()}
        >
          Import paste
        </button>
      </details>
    </section>
  );
}
