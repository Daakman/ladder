import { useMemo, useState } from "react";
import { formatUsd } from "../domain/money";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { countShipBuybacks, filterShipRows, hangarRows, sortHangarRows, type SortDirection, type SortKey } from "../hangar/hangarView";
import { HangarList } from "./HangarList";

export function ShipsView(props: {
  ships: Ship[];
  pledges: HangarPledge[];
  owned: OwnedCcu[];
  onShipPrice?: (id: string, cents: number | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [buybacks, setBuybacks] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const rows = useMemo(() => hangarRows(props.pledges, props.owned, props.ships), [props.pledges, props.owned, props.ships]);
  const buybackCount = countShipBuybacks(rows);
  const visible = sortHangarRows(
    filterShipRows(rows, { buybacks, packs: true, query }).filter((row) => (buybacks ? row.buyback === true : row.buyback !== true)),
    sortKey,
    sortDirection,
  );
  const pledgeTotal = visible.reduce((sum, row) => sum + (row.value ?? 0), 0);
  const ccuTotal = visible.reduce((sum, row) => sum + (row.ccuValue ?? 0), 0);

  function sortBy(key: SortKey) {
    if (sortKey === key) setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  return (
    <section id="view-ships">
      <h2>{buybacks ? "Buy-back ships" : "Ships"}</h2>
      <p className="lede">
        {buybacks
          ? "Melted ships and packs. A billing price is the amount paid. Edit replaces it."
          : "Every active hangar ship, including hulls inside a multi-ship pack."}
      </p>
      <div className="segments" role="tablist" aria-label="Ship lists">
        <button type="button" role="tab" id="ships-active-tab" aria-selected={!buybacks} className={buybacks ? "" : "on"} onClick={() => setBuybacks(false)}>
          Active ships
        </button>
        <button type="button" role="tab" id="ships-buyback-tab" aria-selected={buybacks} className={buybacks ? "on" : ""} onClick={() => setBuybacks(true)}>
          Buy-back ships ({buybackCount})
        </button>
      </div>
      <label className="stack" htmlFor="ship-search">
        Search
        <input id="ship-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ship or pledge" />
      </label>
      <div className="summary-strip" id="ship-summary">
        <span>
          Pledge cost <strong className="mono">{formatUsd(pledgeTotal)}</strong>
        </span>
        <span>
          CCU value <strong className="mono">{formatUsd(ccuTotal)}</strong>
        </span>
        <span>
          Ships <strong className="mono">{visible.length}</strong>
        </span>
      </div>
      <HangarList
        variant="ships"
        rows={visible}
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSort={sortBy}
        empty={visible.length === 0 ? (buybacks ? "No buy-back ships match." : "No ships yet. Sync the hangar from the dashboard.") : "No ships match."}
        onShipPrice={props.onShipPrice}
      />
    </section>
  );
}
