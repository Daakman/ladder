import { useState } from "react";
import { formatUsd } from "../domain/money";
import type { HangarPledge, OwnedCcu } from "../domain/types";
import { pledgeValueTotal } from "../hangar/hangarView";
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
  sync: SyncPhase;
  diagnostics: string | null;
  coverage: string | null;
  outdated: boolean;
  shown: number;
  counts: { ships: number; ccus: number; buybacks: number };
  priceStatus: string;
  priceNote: string | null;
  onSync: () => void;
  onCancelSync?: () => void;
  onImportText: (text: string) => void;
  onClearHangar: () => void;
  onRefreshPrices: () => void;
  checkingPrices: boolean;
}) {
  const [paste, setPaste] = useState("");
  const [copied, setCopied] = useState(false);
  const [diagnosticsFallback, setDiagnosticsFallback] = useState<string | null>(null);
  const view: SyncView = describeSync(props.sync, props.shown);
  const lastSynced = props.sync.phase === "synced" ? view.title : props.sync.phase === "idle" && props.shown > 0 ? "Imported from a file" : view.title;

  return (
    <section id="view-dashboard">
      <h2>Dashboard</h2>
      <p className="lede">Sync the hangar, or bring in a JSON file. Ladder never asks for your RSI password.</p>
      <div className="overview">
        <article className="stat">
          <span>Hangar value</span>
          <strong className="mono" id="pledge-value">
            {formatUsd(pledgeValueTotal(props.pledges))}
          </strong>
          <small>Counted once per pledge</small>
        </article>
        <article className="stat">
          <span>Ships</span>
          <strong className="mono">{props.counts.ships}</strong>
        </article>
        <article className="stat">
          <span>CCUs</span>
          <strong className="mono">{props.counts.ccus}</strong>
        </article>
        <article className="stat">
          <span>Buy-backs</span>
          <strong className="mono">{props.counts.buybacks}</strong>
          <small>Ships and CCUs</small>
        </article>
        <article className="stat">
          <span>Last synced</span>
          <strong className="stat-text" id="last-synced">
            {lastSynced}
          </strong>
        </article>
        <article className="stat wide">
          <span>Live prices</span>
          <strong className="stat-text" id="price-status">
            {props.priceStatus}
          </strong>
          {props.priceNote ? <small>{props.priceNote}</small> : null}
          <button type="button" className="ghost" onClick={props.onRefreshPrices} disabled={props.checkingPrices}>
            Refresh prices
          </button>
        </article>
      </div>
      <div className="row-actions">
        <button type="button" id="sync-hangar" onClick={props.onSync} disabled={props.sync.phase === "syncing"}>
          {props.sync.phase === "syncing" ? "Syncing hangar…" : "Sync hangar"}
        </button>
        {props.sync.phase === "syncing" ? (
          <button type="button" id="cancel-sync" className="ghost" onClick={props.onCancelSync}>
            Cancel
          </button>
        ) : null}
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
        <button
          type="button"
          className="ghost"
          onClick={props.onClearHangar}
          disabled={props.pledges.length === 0 && props.owned.every((item) => item.origin !== "hangar")}
        >
          Clear hangar
        </button>
      </div>
      <div id="sync-status" aria-live="polite">
        <p className={`banner ${view.tone === "ok" ? "ok" : view.tone === "problem" ? "problem" : ""}`}>
          <strong>{view.title}</strong>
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
          {props.coverage ? <span id="page-coverage">{props.coverage}</span> : null}
          {props.diagnostics ? (
            <>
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
              {diagnosticsFallback ? <textarea id="sync-diagnostics" readOnly rows={6} value={diagnosticsFallback} /> : null}
            </>
          ) : null}
        </p>
        {view.showSteps || props.outdated ? <ExtensionSteps /> : null}
        {props.outdated ? (
          <p className="notice" id="extension-outdated">
            Your extension is out of date. Download the current one above, replace the folder, and reload it in Chrome.
          </p>
        ) : null}
      </div>
      <p className="hint" id="xplorer-note">
        Hangar XPLORer can redraw the hangar on RSI. Ladder downloads RSI&apos;s own page, so that redraw is not what gets imported.
      </p>
      {props.warnings.length > 0 ? (
        <details className="import-notices" id="import-notices">
          <summary>
            {props.warnings.length} import {props.warnings.length === 1 ? "notice" : "notices"} — Show details
          </summary>
          <ul className="warnings">
            {props.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        </details>
      ) : null}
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
    </section>
  );
}
