import { useMemo, useState } from "react";
import { dollarsToCents, formatUsd } from "../domain/money";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { ccuTotals, countCcuBuybacks, filterCcuRows, hangarRows, sortHangarRows, type SortDirection, type SortKey } from "../hangar/hangarView";
import { HangarList } from "./HangarList";
import { ShipSelect } from "./ShipSelect";

function readCents(value: string): number | null {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return dollarsToCents(amount);
}

function shipName(ships: Ship[], id: string): string {
  return ships.find((ship) => ship.id === id)?.name ?? id;
}

export function CcusView(props: {
  ships: Ship[];
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  useStoreEstimates: boolean;
  onUseStoreEstimates: (value: boolean) => void;
  onBuybackPrice: (id: string, cents: number | null) => void;
  onAddOwned: (item: OwnedCcu) => void;
  onDeleteOwned: (id: string) => void;
  warnings?: string[];
  onDismissWarnings?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<"all" | "hangar" | "buyback" | "custom" | "unpriced">("hangar");
  const [groupFrom, setGroupFrom] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [paid, setPaid] = useState("");
  const [formNote, setFormNote] = useState<string | null>(null);
  const rows = useMemo(() => hangarRows(props.pledges, props.owned, props.ships), [props.pledges, props.owned, props.ships]);
  const ccuRows = rows.filter((row) => row.kind === "ccu");
  const buybackCount = countCcuBuybacks(rows);
  const buyback = chip === "all" || chip === "buyback" || chip === "unpriced";
  const visible = sortHangarRows(
    filterCcuRows(rows, { buyback, warbond: chip !== "buyback" && chip !== "unpriced" && chip !== "custom", standard: chip === "all" || chip === "hangar", priceShifted: chip === "all" || chip === "hangar", query }).filter((row) => {
      if (chip === "buyback") return row.buyback === true || row.category === "buybacks";
      if (chip === "unpriced") return row.buyback === true && (row.estimated || row.value === null);
      if (chip === "custom") return false;
      if (chip === "hangar") return row.buyback !== true && row.category !== "buybacks";
      return true;
    }),
    groupFrom ? "name" : sortKey,
    groupFrom ? "asc" : sortDirection,
  );
  const manual = props.owned.filter((item) => item.origin === "manual");
  const totals = ccuTotals(visible);

  function sortBy(key: SortKey) {
    if (sortKey === key) setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  function addOwned() {
    const from = props.ships.find((ship) => ship.id === fromId);
    const to = props.ships.find((ship) => ship.id === toId);
    const cents = readCents(paid || "0");
    if (!from || !to || cents === null) {
      setFormNote("Pick both ships and a price you paid.");
      return;
    }
    if (from.id === to.id) {
      setFormNote("Pick two different ships.");
      return;
    }
    props.onAddOwned({
      id: crypto.randomUUID(),
      fromId: from.id,
      toId: to.id,
      paid: cents,
      origin: "manual",
      inBuyback: false,
      label: "Owned",
    });
    setPaid("");
    setFormNote(null);
  }

  const showManual = chip === "all" || chip === "custom";
  const chips: Array<{ id: typeof chip; label: string; buttonId: string }> = [
    { id: "all", label: "All", buttonId: "chip-ccu-all" },
    { id: "hangar", label: "Hangar", buttonId: "chip-ccu-hangar" },
    { id: "buyback", label: `Buy-back (${buybackCount})`, buttonId: "toggle-ccu-buyback" },
    { id: "custom", label: "Custom", buttonId: "chip-ccu-custom" },
    { id: "unpriced", label: "Unpriced", buttonId: "chip-ccu-unpriced" },
  ];

  return (
    <section id="view-ccus">
      <h2>CCUs</h2>
      {props.warnings && props.warnings.length > 0 ? (
        <div className="notice" id="ccu-import-notices">
          <ul className="warnings">
            {props.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <button type="button" onClick={props.onDismissWarnings}>
            Dismiss
          </button>
        </div>
      ) : null}
      <p className="lede">Hangar upgrades you already hold. Unpriced buy-backs ask for a price on the row.</p>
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
        Use store estimates for buy-back CCUs
      </label>
      <p className="hint">Enter the price you paid on an unpriced buy-back, or turn on store estimates. An estimate is never $0.</p>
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
      <details className="add-drawer">
        <summary>+ Add CCU</summary>
        <div className="add-ccu-body">
          <div className="form-grid">
            <ShipSelect label="From" ships={props.ships} value={fromId} onChange={setFromId} />
            <ShipSelect label="To" ships={props.ships} value={toId} onChange={setToId} />
            <label>
              Price paid (USD)
              <input inputMode="decimal" value={paid} onChange={(event) => setPaid(event.target.value)} placeholder="0" />
            </label>
          </div>
          <button type="button" onClick={addOwned}>
            Add owned CCU
          </button>
          {formNote ? <p className="warnings">{formNote}</p> : null}
          {showManual ? (
            <ul className="plain">
              {manual.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>
                      {shipName(props.ships, item.fromId)} → {shipName(props.ships, item.toId)}
                    </strong>
                    <small>Paid {formatUsd(item.paid)} · Custom</small>
                  </div>
                  <button type="button" className="text" onClick={() => props.onDeleteOwned(item.id)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
    </section>
  );
}
