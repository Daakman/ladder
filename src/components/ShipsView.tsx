import { useMemo, useState } from "react";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { countShipBuybacks, filterShipRows, hangarRows, sortHangarRows, type SortDirection, type SortKey } from "../hangar/hangarView";
import { HangarList, SortBar } from "./HangarList";

export function ShipsView(props: { ships: Ship[]; pledges: HangarPledge[]; owned: OwnedCcu[] }) {
  const [query, setQuery] = useState("");
  const [buybacks, setBuybacks] = useState(false);
  const [packs, setPacks] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const rows = useMemo(() => hangarRows(props.pledges, props.owned, props.ships), [props.pledges, props.owned, props.ships]);
  const shipRows = rows.filter((row) => row.kind === "ship");
  const buybackCount = countShipBuybacks(rows);
  const visible = sortHangarRows(filterShipRows(rows, { buybacks, packs, query }), sortKey, sortDirection);

  function sortBy(key: SortKey) {
    if (sortKey === key) setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  return (
    <section id="view-ships">
      <h2>Ships</h2>
      <p className="lede">Active hangar ships. Buy-backs, including multi-ship buy-back packs, stay out until you include them.</p>
      <div className="segments" role="group" aria-label="Ship filters">
        <button type="button" id="toggle-buyback-ships" aria-pressed={buybacks} onClick={() => setBuybacks((value) => !value)}>
          Include buy-backs ({buybackCount})
        </button>
        <button type="button" id="toggle-packs" aria-pressed={packs} onClick={() => setPacks((value) => !value)}>
          Multi-ship packs
        </button>
      </div>
      <label className="stack" htmlFor="ship-search">
        Search
        <input id="ship-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ship or pledge" />
      </label>
      <SortBar
        keys={[
          { id: "name", label: "Name", buttonId: "sort-ship-name" },
          { id: "value", label: "Pledge value", buttonId: "sort-ship-pledge" },
          { id: "ccu", label: "CCU value", buttonId: "sort-ship-ccu" },
          { id: "savings", label: "Savings", buttonId: "sort-ship-savings" },
        ]}
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSort={sortBy}
      />
      <HangarList
        variant="ships"
        rows={visible}
        empty={shipRows.length === 0 ? "No ships yet. Sync the hangar from the dashboard." : "No ships match."}
      />
    </section>
  );
}
