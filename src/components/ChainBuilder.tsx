import { useState } from "react";
import { dollarsToCents, formatUsd } from "../domain/money";
import type { CustomOffer, Ship } from "../domain/types";
import type { PlanResult } from "../domain/applyPlan";
import type { FleetPlan } from "../domain/fleetPlan";
import { FleetResults } from "./FleetResults";
import { PlanPanel, type PlanPanelProps } from "./PlanPanel";
import { PlanResults } from "./PlanResults";
import { ShipSelect } from "./ShipSelect";

function readCents(value: string): number | null {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return dollarsToCents(amount);
}

function shipName(ships: Ship[], id: string): string {
  return ships.find((ship) => ship.id === id)?.name ?? id;
}

export function ChainBuilder(
  props: PlanPanelProps & {
    ships: Ship[];
    plan: PlanResult;
    joint: FleetPlan | null;
    custom: CustomOffer[];
    suggestedName: string;
    canSave: boolean;
    note: string | null;
    onSave: (name: string) => void;
    onAddCustom: (item: CustomOffer) => void;
    onDeleteCustom: (id: string) => void;
  },
) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [offerFrom, setOfferFrom] = useState<string | null>(null);
  const [offerTo, setOfferTo] = useState<string | null>(null);
  const [offerPrice, setOfferPrice] = useState("");
  const [offerLabel, setOfferLabel] = useState("Warbond");
  const [formNote, setFormNote] = useState<string | null>(null);

  function addOffer() {
    const from = props.ships.find((ship) => ship.id === offerFrom);
    const to = props.ships.find((ship) => ship.id === offerTo);
    const price = readCents(offerPrice);
    if (!from || !to || price === null) {
      setFormNote("Pick both ships and the price of the CCU.");
      return;
    }
    if (to.price <= from.price) {
      setFormNote("A CCU only goes to a ship with a higher pledge price.");
      return;
    }
    props.onAddCustom({
      id: crypto.randomUUID(),
      fromId: from.id,
      toId: to.id,
      price,
      label: offerLabel.trim() || "Warbond",
    });
    setOfferPrice("");
    setFormNote(null);
  }

  return (
    <section id="view-builder">
      <h2>Create CCU Chains</h2>
      <p className="lede">Build one chain, or assign the hangar across several targets. The result stays beside the controls.</p>
      <div className="builder">
        <div>
          <PlanPanel
            ships={props.ships}
            pledges={props.pledges}
            useBuybacks={props.useBuybacks}
            ownedAsZero={props.ownedAsZero}
            optimizePledge={props.optimizePledge}
            startId={props.startId}
            startPledgeId={props.startPledgeId}
            targetId={props.targetId}
            planMode={props.planMode}
            jointRows={props.jointRows}
            startSource={props.startSource}
            onStartSource={props.onStartSource}
            onPlanMode={props.onPlanMode}
            onJointRows={props.onJointRows}
            onUseBuybacks={props.onUseBuybacks}
            onOwnedAsZero={props.onOwnedAsZero}
            onBest={props.onBest}
            onPledge={props.onPledge}
            onShip={props.onShip}
            onTarget={props.onTarget}
            onClearStart={props.onClearStart}
            startNotice={props.startNotice}
          />
          <details className="help">
            <summary>CCUs you can buy</summary>
            <p className="hint">Warbond editions from the catalog are already in the search. Add a sale price the catalog does not list.</p>
            <div className="form-grid">
              <ShipSelect label="From" ships={props.ships} value={offerFrom} onChange={setOfferFrom} />
              <ShipSelect label="To" ships={props.ships} value={offerTo} onChange={setOfferTo} />
              <label>
                Price (USD)
                <input inputMode="decimal" value={offerPrice} onChange={(event) => setOfferPrice(event.target.value)} placeholder="15" />
              </label>
              <label>
                Label
                <input value={offerLabel} onChange={(event) => setOfferLabel(event.target.value)} />
              </label>
            </div>
            <button type="button" onClick={addOffer}>
              Add CCU
            </button>
            {formNote ? <p className="warnings">{formNote}</p> : null}
            <ul className="plain">
              {props.custom.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>
                      {shipName(props.ships, item.fromId)} → {shipName(props.ships, item.toId)}
                    </strong>
                    <small>
                      {item.label} · {formatUsd(item.price)}
                    </small>
                  </div>
                  <button type="button" className="text" onClick={() => props.onDeleteCustom(item.id)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </div>
        <div>
          {props.planMode === "joint" && props.joint ? (
            <FleetResults result={props.joint} pledges={props.pledges} goal={props.ownedAsZero ? "new-money" : "total"} useBuybacks={props.useBuybacks} />
          ) : (
            <PlanResults result={props.plan} goal={props.ownedAsZero ? "new-money" : "total"} useBuybacks={props.useBuybacks} />
          )}
          <div className="save-bar">
            {props.note ? (
              <p id="save-confirmation" role="status">
                {props.note}
              </p>
            ) : null}
            {props.canSave ? (
              naming ? (
                <form
                  className="save-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = name.trim() || props.suggestedName;
                    props.onSave(next);
                    setNaming(false);
                  }}
                >
                  <label htmlFor="save-chain-name">
                    Chain name
                    <input id="save-chain-name" value={name} onChange={(event) => setName(event.target.value)} />
                  </label>
                  <button id="save-chain" type="submit">
                    {props.planMode === "joint" ? "Save fleet" : "Save chain"}
                  </button>
                  <button type="button" className="ghost" onClick={() => setNaming(false)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  id="save-chain"
                  type="button"
                  onClick={() => {
                    setName(props.suggestedName);
                    setNaming(true);
                  }}
                >
                  {props.planMode === "joint" ? "Save fleet" : "Save chain"}
                </button>
              )
            ) : (
              <p className="hint">Build a chain, then save it.</p>
            )}
          </div>
        </div>
      </div>
      <div className="builder-sticky">
        <strong className="mono">
          {props.planMode === "joint" && props.joint
            ? formatUsd(props.ownedAsZero ? props.joint.newMoney : props.joint.totalCost)
            : props.plan.best
              ? formatUsd(props.ownedAsZero ? props.plan.best.newMoney : props.plan.best.totalCost)
              : "—"}
        </strong>
        <a href={props.planMode === "joint" ? "#fleet-panel" : "#chain-panel"}>View chain</a>
      </div>
    </section>
  );
}
