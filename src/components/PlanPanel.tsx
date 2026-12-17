import { useState } from "react";
import { type JointTarget } from "../domain/jointPlan";
import { formatUsd } from "../domain/money";
import { shipForSale } from "../domain/sale";
import type { HangarPledge, Ship } from "../domain/types";
import { ShipSelect } from "./ShipSelect";
import { StartSelect } from "./StartSelect";

type PlanPanelProps = {
  ships: Ship[];
  pledges: HangarPledge[];
  useBuybacks: boolean;
  ownedAsZero: boolean;
  optimizePledge: boolean;
  startId: string | null;
  startPledgeId: string | null;
  targetId: string | null;
  planMode: "one" | "joint";
  jointRows: JointTarget[];
  startSource?: "hangar" | "catalog";
  onStartSource?: (source: "hangar" | "catalog") => void;
  onPlanMode: (mode: "one" | "joint") => void;
  onJointRows: (rows: JointTarget[]) => void;
  onUseBuybacks: (value: boolean) => void;
  onOwnedAsZero: (value: boolean) => void;
  onBest: () => void;
  onPledge: (pledge: HangarPledge) => void;
  onShip: (shipId: string) => void;
  onTarget: (shipId: string | null) => void;
  onClearStart: () => void;
};

function blankTarget(): JointTarget {
  return { id: crypto.randomUUID(), targetId: null, startId: null, pledgeId: null };
}

export type { PlanPanelProps };

export function PlanPanel(props: PlanPanelProps) {
  const [includeBuybackShips, setIncludeBuybackShips] = useState(false);
  const hangarPledges = props.pledges.filter((pledge) => pledge.shipName);
  const choosingBest = props.optimizePledge && props.startSource !== "catalog" && hangarPledges.length > 0;
  const chosenPledge = !choosingBest && props.startPledgeId ? hangarPledges.find((pledge) => pledge.id === props.startPledgeId) ?? null : null;
  const source = props.startSource ?? (props.startPledgeId ? "hangar" : props.startId ? "catalog" : "hangar");
  const mode = source === "catalog" && props.startId ? "ship" : choosingBest ? "best" : chosenPledge ? "pledge" : "none";
  const target = props.ships.find((ship) => ship.id === props.targetId) ?? null;

  function updateRow(id: string, patch: Partial<JointTarget>) {
    props.onJointRows(props.jointRows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  return (
    <section className="card" id="plan-panel">
      <h2>Plan</h2>
      <fieldset className="toggle">
        <legend>Mode</legend>
        <label>
          <input id="plan-mode-one" type="radio" name="plan-mode" checked={props.planMode === "one"} onChange={() => props.onPlanMode("one")} />
          Single Chain
        </label>
        <label>
          <input id="plan-mode-joint" type="radio" name="plan-mode" checked={props.planMode === "joint"} onChange={() => props.onPlanMode("joint")} />
          Build Entire Fleet
        </label>
      </fieldset>
      {props.planMode === "one" ? (
        <>
          <fieldset className="toggle" id="start-source">
            <legend>Starting ship</legend>
            <label>
              <input
                id="start-source-hangar"
                type="radio"
                name="start-source"
                checked={source === "hangar"}
                onChange={() => props.onStartSource?.("hangar")}
              />
              From my hangar
            </label>
            {source === "hangar" ? (
              <label className="check nested" htmlFor="include-buyback-ships">
                <input
                  id="include-buyback-ships"
                  type="checkbox"
                  checked={includeBuybackShips}
                  onChange={(event) => setIncludeBuybackShips(event.target.checked)}
                />
                Include buy-backs
              </label>
            ) : null}
            <label>
              <input
                id="start-source-catalog"
                type="radio"
                name="start-source"
                checked={source === "catalog"}
                onChange={() => props.onStartSource?.("catalog")}
              />
              From RSI catalog
            </label>
          </fieldset>
          {source === "hangar" ? (
            <StartSelect
              pledges={hangarPledges}
              ships={props.ships}
              includeBuybacks={includeBuybackShips}
              mode={mode}
              pledgeId={chosenPledge?.id ?? null}
              shipId={null}
              onBest={props.onBest}
              onPledge={props.onPledge}
              onShip={(ship) => props.onShip(ship.id)}
              onUnavailable={props.onClearStart}
            />
          ) : (
            <ShipSelect
              label="Catalog ship"
              ships={props.ships}
              value={props.startId}
              onChange={(shipId) => {
                if (shipId) props.onShip(shipId);
              }}
              placeholder="Any ship, at its catalog price"
            />
          )}
          <ShipSelect
            label="Target"
            ships={props.ships}
            value={props.targetId}
            onChange={props.onTarget}
            placeholder="Any ship in the RSI catalog"
          />
          {target ? (
            <p className="hint" id="target-price">
              Catalog price {formatUsd(target.price)}.
              {shipForSale(target) ? "" : " Not currently on sale. Ladder still plans the chain, including any gap CCU."}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="lede">Pick only the ships you want. Ladder assigns hangar hulls, buy-backs, and fresh catalog starters, and never uses a CCU or pledge twice.</p>
          {props.jointRows.map((row, index) => (
            <div className="joint-row" key={row.id}>
              <ShipSelect
                label={`Target ${index + 1}`}
                ships={props.ships}
                value={row.targetId}
                onChange={(shipId) => updateRow(row.id, { targetId: shipId, startId: null, pledgeId: null, manualStart: false })}
                placeholder="Any ship in the RSI catalog"
              />
              <button type="button" className="text" onClick={() => props.onJointRows(props.jointRows.filter((item) => item.id !== row.id))}>
                Remove
              </button>
            </div>
          ))}
          <button type="button" id="add-joint-target" onClick={() => props.onJointRows([...props.jointRows, blankTarget()])}>
            Add target
          </button>
        </>
      )}
      <fieldset className="toggle">
        <legend>Calculation</legend>
        <label>
          <input id="goal-new-money" type="radio" name="owned-cost" checked={props.ownedAsZero} onChange={() => props.onOwnedAsZero(true)} />
          Minimize new money
        </label>
        <label>
          <input id="goal-total" type="radio" name="owned-cost" checked={!props.ownedAsZero} onChange={() => props.onOwnedAsZero(false)} />
          Minimize total cost
        </label>
      </fieldset>
      <p className="hint">
        Minimize new money spends as little new cash as possible and uses hangar CCUs you already paid for. Minimize total cost can buy a new CCU when an owned one makes the whole path more expensive.
      </p>
      {props.planMode === "one" ? (
        <>
          <label className="check">
            <input
              id="include-buybacks"
              type="checkbox"
              checked={props.useBuybacks}
              onChange={(event) => props.onUseBuybacks(event.target.checked)}
            />
            Include buy-back CCUs in the chain
          </label>
          <p className="hint">Buy-back ships appear in From my hangar only when Include buy-backs is on. Buy-back CCUs stay out of the chain until you include them, or until you start from a buy-back ship.</p>
        </>
      ) : (
        <p className="hint">Build Entire Fleet always uses hangar ships, buy-back ships, hangar CCUs, and buy-back CCUs.</p>
      )}
    </section>
  );
}
