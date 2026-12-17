import { useState } from "react";
import { dollarsToCents } from "../domain/money";
import { rewardTooltip } from "../hangar/rewardKind";
import { ccuValueLabel, pledgeValueLabel, savingsLabel, type HangarRow, type SortDirection, type SortKey } from "../hangar/hangarView";

function readCents(value: string): number | null {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return dollarsToCents(amount);
}

function PaidPrice({
  ownedId,
  estimated,
  cents,
  onCommit,
}: {
  ownedId: string;
  estimated: boolean;
  cents: number | null;
  onCommit: (cents: number | null) => void;
}) {
  const [text, setText] = useState(estimated || cents === null ? "" : (cents / 100).toString());
  return (
    <label className="paid-entry">
      Price you paid
      <input
        id={`paid-${ownedId}`}
        inputMode="decimal"
        placeholder="USD"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const trimmed = text.trim();
          if (!trimmed) {
            onCommit(null);
            return;
          }
          const next = readCents(trimmed);
          if (next !== null && next > 0) onCommit(next);
        }}
      />
    </label>
  );
}

function Metric({ label, value, title }: { label: string; value: string; title?: string | null }) {
  return (
    <span className="metric">
      <small>{label}</small>
      <span className="mono" title={title || undefined}>
        {value}
      </span>
    </span>
  );
}

export function HangarList({
  rows,
  empty,
  variant,
  showPaidInput,
  onBuybackPrice,
}: {
  rows: HangarRow[];
  empty: string;
  variant: "ships" | "ccus";
  showPaidInput?: boolean;
  onBuybackPrice?: (id: string, cents: number | null) => void;
}) {
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="hangar-list">
      {rows.map((row) => (
        <li key={row.id} className={variant === "ccus" ? "ccu-row" : "ship-row"}>
          <div>
            <strong>{row.name}</strong>
            {row.pledge ? <small>{row.pledge}</small> : <small>{variant === "ccus" ? "CCU" : row.buyback ? "Buy-back" : "Hangar"}</small>}
            {row.tags.length > 0 ? <small>{row.tags.join(" · ")}</small> : null}
            {row.reward && row.reward !== "Reward" && row.value != null && row.value > 0 ? (
              <span className="badge reward" title={row.reward}>
                {row.reward}
              </span>
            ) : null}
            {row.packEstimate ? (
              <span className="badge pack" title={row.packNote ?? "Estimated share of the pack"}>
                Pack est.
              </span>
            ) : null}
            {row.estimated ? <small>store estimate (not your paid price)</small> : null}
          </div>
          <div className="metrics">
            <Metric label="Pledge value" value={pledgeValueLabel(row)} title={row.packNote} />
            <Metric label="CCU value" value={ccuValueLabel(row)} />
            {row.reward && row.value === 0 ? (
              <span className="metric">
                <small>Savings</small>
                <span className="badge reward" title={rewardTooltip(row.reward)}>
                  {row.reward}
                </span>
              </span>
            ) : (
              <Metric label="Savings" value={savingsLabel(row)} />
            )}
          </div>
          {showPaidInput && row.ownedId && onBuybackPrice ? (
            <PaidPrice
              key={`${row.ownedId}-${row.estimated}-${row.value ?? "none"}`}
              ownedId={row.ownedId}
              estimated={row.estimated}
              cents={row.value}
              onCommit={(cents) => onBuybackPrice(row.ownedId as string, cents)}
            />
          ) : null}
        </li>
      ))}
    </ul>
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
