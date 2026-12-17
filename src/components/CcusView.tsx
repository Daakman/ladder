import { useMemo, useState } from "react";
import { dollarsToCents, formatUsd } from "../domain/money";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { countCcuBuybacks, filterCcuRows, hangarRows, sortHangarRows, type SortDirection, type SortKey } from "../hangar/hangarView";
import { HangarList, SortBar } from "./HangarList";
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
}) {
  const [query, setQuery] = useState("");
  const [buyback, setBuyback] = useState(false);
  const [warbond, setWarbond] = useState(true);
  const [standard, setStandard] = useState(true);
  const [priceShifted, setPriceShifted] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [paid, setPaid] = useState("");
  const [formNote, setFormNote] = useState<string | null>(null);
  const rows = useMemo(() => hangarRows(props.pledges, props.owned, props.ships), [props.pledges, props.owned, props.ships]);
  const ccuRows = rows.filter((row) => row.kind === "ccu");
  const buybackCount = countCcuBuybacks(rows);
  const visible = sortHangarRows(filterCcuRows(rows, { buyback, warbond, standard, priceShifted, query }), sortKey, sortDirection);
  const manual = props.owned.filter((item) => item.origin === "manual");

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

  return (
    <section id="view-ccus">
      <h2>CCUs</h2>
      <p className="lede">Active hangar CCUs. Buy-back CCUs stay out until you include them, and that is when each one asks for the price you paid.</p>
      <div className="segments" role="group" aria-label="CCU filters">
        <button type="button" id="toggle-ccu-buyback" aria-pressed={buyback} onClick={() => setBuyback((value) => !value)}>
          Include buy-back CCUs ({buybackCount})
        </button>
        <button type="button" id="toggle-ccu-warbond" aria-pressed={warbond} onClick={() => setWarbond((value) => !value)}>
          Warbond
        </button>
        <button type="button" id="toggle-ccu-standard" aria-pressed={standard} onClick={() => setStandard((value) => !value)}>
          Standard
        </button>
        <button type="button" id="toggle-ccu-shifted" aria-pressed={priceShifted} onClick={() => setPriceShifted((value) => !value)}>
          Price-shifted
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
      <p className="hint">
        A buy-back CCU with no price you entered stays out of the plan. Type the price you paid on that CCU, or turn this on. A store estimate (not your paid price) is the current standard store difference, and it is never $0.
      </p>
      <label className="stack" htmlFor="ccu-search">
        Search
        <input id="ccu-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="From or to ship" />
      </label>
      <SortBar
        keys={[
          { id: "name", label: "Name", buttonId: "sort-name" },
          { id: "value", label: "Pledge value", buttonId: "sort-pledge" },
          { id: "ccu", label: "CCU value", buttonId: "sort-ccu" },
          { id: "savings", label: "Savings", buttonId: "sort-savings" },
        ]}
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSort={sortBy}
      />
      <HangarList
        variant="ccus"
        rows={visible}
        showPaidInput={buyback}
        empty={ccuRows.length === 0 ? "No CCUs yet. Sync the hangar from the dashboard." : "No CCUs match."}
        onBuybackPrice={props.onBuybackPrice}
      />
      <h3>CCUs you added</h3>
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
      <ul className="plain">
        {manual.map((item) => (
          <li key={item.id}>
            <div>
              <strong>
                {shipName(props.ships, item.fromId)} → {shipName(props.ships, item.toId)}
              </strong>
              <small>Paid {formatUsd(item.paid)} · added here</small>
            </div>
            <button type="button" className="text" onClick={() => props.onDeleteOwned(item.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
