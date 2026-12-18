import { useMemo, useState } from "react";
import { formatUsd } from "../domain/money";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { ccuTotals, countCcuBuybacks, filterCcuRows, hangarRows, sortHangarRows, type SortDirection, type SortKey } from "../hangar/hangarView";
import { HangarList } from "./HangarList";

export function CcusView(props: {
  ships: Ship[];
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  useStoreEstimates: boolean;
  onUseStoreEstimates: (value: boolean) => void;
  onBuybackPrice: (id: string, cents: number | null) => void;
  /** Older saves may still hold a hand-entered CCU. The CCUs tab no longer creates one. */
  onAddOwned?: (item: OwnedCcu) => void;
  onDeleteOwned?: (id: string) => void;
  warnings?: string[];
  onDismissWarnings?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<"all" | "hangar" | "buyback" | "unpriced">("hangar");
  const [groupFrom, setGroupFrom] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const rows = useMemo(
    () => hangarRows(props.pledges, props.owned, props.ships, { useRetailEstimates: props.useStoreEstimates }),
    [props.pledges, props.owned, props.ships, props.useStoreEstimates],
  );
  const ccuRows = rows.filter((row) => row.kind === "ccu");
  const buybackCount = countCcuBuybacks(rows);
  const buyback = chip === "all" || chip === "buyback" || chip === "unpriced";
  const visible = sortHangarRows(
    filterCcuRows(rows, { buyback, warbond: chip !== "buyback" && chip !== "unpriced", standard: chip === "all" || chip === "hangar", priceShifted: chip === "all" || chip === "hangar", query }).filter((row) => {
      if (chip === "buyback") return row.buyback === true || row.category === "buybacks";
      if (chip === "unpriced") return row.buyback === true && row.value === null;
      if (chip === "hangar") return row.buyback !== true && row.category !== "buybacks";
      return true;
    }),
    groupFrom ? "name" : sortKey,
    groupFrom ? "asc" : sortDirection,
  );
  const totals = ccuTotals(visible);

  function sortBy(key: SortKey) {
    if (sortKey === key) setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  const chips: Array<{ id: typeof chip; label: string; buttonId: string }> = [
    { id: "all", label: "All", buttonId: "chip-ccu-all" },
    { id: "hangar", label: "Hangar", buttonId: "chip-ccu-hangar" },
    { id: "buyback", label: `Buy-back (${buybackCount})`, buttonId: "toggle-ccu-buyback" },
    { id: "unpriced", label: "Unpriced", buttonId: "chip-ccu-unpriced" },
  ];

  return (
    <section id="view-ccus">
      <h2>CCUs</h2>
      {props.warnings && props.warnings.some((warning) => !/retail price difference/.test(warning)) ? (
        <div className="notice" id="ccu-import-notices">
          <ul className="warnings">
            {props.warnings.filter((warning) => !/retail price difference/.test(warning)).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <button type="button" onClick={props.onDismissWarnings}>
            Dismiss
          </button>
        </div>
      ) : null}
      <p className="lede">Hangar upgrades you already hold. A buy-back with no RSI price uses the current retail difference, tagged as an estimate.</p>
      {props.useStoreEstimates && rows.filter((row) => row.kind === "ccu" && row.buyback && row.estimated).length > 0 ? (
        <p className="notice" id="ccu-estimate-notice">
          {rows.filter((row) => row.kind === "ccu" && row.buyback && row.estimated).length} buy-back CCUs use the current retail price difference as a store estimate (not your paid price). Enter the price you paid on the row if you bought it for less.
        </p>
      ) : null}
      <div className="chips" role="group" aria-label="CCU filters">
        {chips.map((item) => (
          <button
            type="button"
            key={item.id}
            id={item.buttonId}
            className={chip === item.id ? "chip on" : "chip"}
            aria-pressed={chip === item.id}
            onClick={() => setChip(item.id)}
          >
            {item.label}
          </button>
        ))}
        <button type="button" id="group-ccu-from" className={groupFrom ? "chip on" : "chip"} aria-pressed={groupFrom} onClick={() => setGroupFrom((value) => !value)}>
          Group by from
        </button>
      </div>
      <label className="check">
        <input
          id="use-store-estimates"
          type="checkbox"
          checked={props.useStoreEstimates}
          onChange={(event) => props.onUseStoreEstimates(event.target.checked)}
        />
        Use retail estimates for buy-back CCUs
      </label>
      <p className="hint">RSI reprices a melted CCU to the current retail difference. Enter the price you paid if you want that number instead.</p>
      <label className="stack" htmlFor="ccu-search">
        Search
        <input id="ccu-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="From or to ship" />
      </label>
      <div className="summary-strip" id="ccu-summary">
        <span>Paid <strong className="mono">{formatUsd(totals.paid)}</strong></span>
        <span>CCU value <strong className="mono">{formatUsd(totals.catalog)}</strong></span>
        <span>CCUs <strong className="mono">{visible.length}</strong></span>
      </div>
      <HangarList
        variant="ccus"
        rows={visible}
        showPaidInput={chip === "buyback" || chip === "unpriced" || chip === "all"}
        sortKey={groupFrom ? "name" : sortKey}
        sortDirection={groupFrom ? "asc" : sortDirection}
        onSort={sortBy}
        empty={ccuRows.length === 0 ? "No CCUs yet. Sync the hangar from the dashboard." : "No CCUs match."}
        onBuybackPrice={props.onBuybackPrice}
      />
    </section>
  );
}
