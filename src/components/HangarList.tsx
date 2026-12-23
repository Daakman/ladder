import { useRef, useState } from "react";
import { dollarsToCents } from "../domain/money";
import { rewardTooltip } from "../hangar/rewardKind";
import { ccuValueLabel, pledgeValueLabel, savingsLabel, type HangarRow, type SortDirection, type SortKey } from "../hangar/hangarView";
import { ShipThumb } from "./ShipThumb";

function readCents(value: string): number | null {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return dollarsToCents(amount);
}

function PriceEditor({
  id,
  cents,
  onCommit,
}: {
  id: string;
  cents: number | null;
  onCommit: (cents: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(cents === null ? "" : (cents / 100).toString());
  const closed = useRef(false);
  function commit(nextText: string) {
    if (closed.current) return;
    closed.current = true;
    const trimmed = nextText.trim();
    if (!trimmed) {
      onCommit(null);
      setOpen(false);
      return;
    }
    const next = readCents(trimmed);
    if (next !== null) onCommit(next);
    setOpen(false);
  }
  if (!open) {
    return (
      <button
        type="button"
        className="ghost price-edit"
        id={`edit-price-${id}`}
        onClick={() => {
          closed.current = false;
          setOpen(true);
        }}
      >
        Edit
      </button>
    );
  }
  return (
    <span className="price-edit">
      <input
        className="paid-inline"
        id={`paid-${id}`}
        inputMode="decimal"
        aria-label="Enter price"
        placeholder="Enter price"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(text);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closed.current = true;
            setText(cents === null ? "" : (cents / 100).toString());
            setOpen(false);
          }
        }}
        onBlur={() => commit(text)}
      />
      <button
        type="button"
        className="ghost price-edit"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          closed.current = true;
          onCommit(null);
          setOpen(false);
        }}
      >
        Retail estimate
      </button>
    </span>
  );
}

function quietLine(row: HangarRow): string {
  const bits: string[] = [];
  if (row.pledge && row.pledge !== row.name) bits.push(row.pledge);
  if (row.priceNote) bits.push(row.priceNote);
  else if (row.packEstimate) bits.push("Pack est.");
  if (row.reward) bits.push(row.reward);
  if (row.tags.length > 0) bits.push(row.tags.join(" · "));
  if (row.estimated) bits.push("Store estimate");
  if (row.savings != null && row.savings < 0) bits.push("Pack cost above hull value");
  return bits.join(" · ");
}

function savingsTitle(row: HangarRow): string | undefined {
  if (row.reward && row.value === 0) return rewardTooltip(row.reward);
  if (row.savings != null && row.savings < 0) return "Pack cost above hull value";
  return row.packNote ?? undefined;
}

function savingsCell(row: HangarRow): string {
  if (row.reward && row.value === 0) return row.reward;
  return savingsLabel(row);
}

export function HangarList({
  rows,
  empty,
  variant,
  onBuybackPrice,
  onShipPrice,
  sortKey,
  sortDirection,
  onSort,
}: {
  rows: HangarRow[];
  empty: string;
  variant: "ships" | "ccus";
  showPaidInput?: boolean;
  onBuybackPrice?: (id: string, cents: number | null) => void;
  onShipPrice?: (id: string, cents: number | null) => void;
  sortKey?: SortKey;
  sortDirection?: SortDirection;
  onSort?: (key: SortKey) => void;
}) {
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  const nameHeader = variant === "ccus" ? "CCU" : "Ship";
  const columns: Array<{ id: SortKey; label: string; buttonId: string }> = [
    { id: "value", label: "Pledge value", buttonId: variant === "ships" ? "sort-ship-pledge" : "sort-pledge" },
    { id: "ccu", label: "CCU value", buttonId: variant === "ships" ? "sort-ship-ccu" : "sort-ccu" },
    { id: "savings", label: "Savings", buttonId: variant === "ships" ? "sort-ship-savings" : "sort-savings" },
  ];
  return (
    <div className={`ledger ledger-${variant}`}>
      <div className="ledger-head">
        <span className="ledger-thumb-gap" aria-hidden="true" />
        <button type="button" id={variant === "ships" ? "sort-ship-name" : "sort-name"} onClick={() => onSort?.("name")}>
          {nameHeader}
          {sortKey === "name" ? (sortDirection === "asc" ? " ↑" : " ↓") : ""}
        </button>
        {columns.map((column) => (
          <button type="button" id={column.buttonId} key={column.id} onClick={() => onSort?.(column.id)}>
            {column.label}
            {sortKey === column.id ? (sortDirection === "asc" ? " ↑" : " ↓") : ""}
          </button>
        ))}
      </div>
      <ul className="hangar-list">
        {rows.map((row) => {
          const note = quietLine(row);
          const editId = row.priceEditId ?? row.ownedId;
          const edit = Boolean(editId && (row.ownedId ? onBuybackPrice : onShipPrice));
          return (
            <li key={row.id} className={variant === "ccus" ? "ccu-row" : "ship-row"}>
              <ShipThumb name={row.thumbName ?? row.name} image={row.image} />
              <div className="ledger-name">
                <strong>{row.name}</strong>
                {note ? <small>{note}</small> : null}
              </div>
              <div className="metrics">
                <span className="metric">
                  <small className="metric-label">Pledge</small>
                  <span className="mono" title={row.packNote ?? undefined}>
                    {pledgeValueLabel(row)}
                  </span>
                </span>
                <span className="metric">
                  <small className="metric-label">CCU value</small>
                  <span className="mono">{ccuValueLabel(row)}</span>
                </span>
                <span className="metric">
                  <small className="metric-label">Savings</small>
                  <span className={`mono ${row.savings != null && row.savings < 0 ? "down" : row.savings != null && row.savings > 0 ? "save" : ""}`} title={savingsTitle(row)}>
                    {savingsCell(row)}
                  </span>
                </span>
              </div>
              {edit && editId ? (
                <PriceEditor
                  key={`${editId}-${row.estimated}-${row.value ?? "none"}`}
                  id={editId}
                  cents={row.value}
                  onCommit={(cents) => (row.ownedId && onBuybackPrice ? onBuybackPrice(editId, cents) : onShipPrice?.(editId, cents))}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function SortBar({
  keys,
  sortKey,
  sortDirection,
  onSort,
}: {
  keys: Array<{ id: SortKey; label: string; buttonId: string }>;
  sortKey: SortKey;
  sortDirection: SortDirection;
  onSort: (key: SortKey) => void;
}) {
  return (
    <div className="sortbar">
      {keys.map((key) => (
        <button type="button" id={key.buttonId} key={key.id} aria-pressed={sortKey === key.id} onClick={() => onSort(key.id)}>
          {key.label} {sortKey === key.id ? (sortDirection === "asc" ? "↑" : "↓") : ""}
        </button>
      ))}
    </div>
  );
}
