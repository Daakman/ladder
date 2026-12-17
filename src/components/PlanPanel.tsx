import { shipsPricedAbove, startFloor, usablePledges } from "../domain/planChoices";
import { type JointTarget } from "../domain/jointPlan";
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
  onPlanMode: (mode: "one" | "joint") => void;
  onJointRows: (rows: JointTarget[]) => void;
  onUseBuybacks: (value: boolean) => void;
  onOwnedAsZero: (value: boolean) => void;
  onBest: () => void;
  onPledge: (pledge: HangarPledge) => void;
  onShip: (shipId: string) => void;
  onTarget: (shipId: string | null) => void;
};

function blankTarget(): JointTarget {
  return { id: crypto.randomUUID(), targetId: null, startId: null, pledgeId: null };
}

export type { PlanPanelProps };

export function PlanPanel(props: PlanPanelProps) {
  const pledges = usablePledges(props.pledges, props.useBuybacks);
  const choosingBest = props.optimizePledge && pledges.length > 0;
  const chosenPledge = !choosingBest && props.startPledgeId ? pledges.find((pledge) => pledge.id === props.startPledgeId) ?? null : null;
  const mode = choosingBest ? "best" : chosenPledge ? "pledge" : props.startId ? "ship" : "none";
  const explicitShipId = chosenPledge?.shipId ?? (mode === "ship" ? props.startId : null);
  const floor = choosingBest || explicitShipId ? startFloor(choosingBest ? null : explicitShipId, props.pledges, props.ships, props.useBuybacks) : null;
  const targets = shipsPricedAbove(props.ships, floor);

  function updateRow(id: string, patch: Partial<JointTarget>) {
    props.onJointRows(props.jointRows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  return (
    <section className="card" id="plan-panel">
      <h2>Plan</h2>
      <fieldset className="toggle">
        <legend>How many ships</legend>
        <label>
          <input id="plan-mode-one" type="radio" name="plan-mode" checked={props.planMode === "one"} onChange={() => props.onPlanMode("one")} />
          One target
        </label>
        <label>
          <input id="plan-mode-joint" type="radio" name="plan-mode" checked={props.planMode === "joint"} onChange={() => props.onPlanMode("joint")} />
          Whole hangar
        </label>
      </fieldset>
      {props.planMode === "one" ? (
        <>
          <p className="lede">Pick the ship you have and the ship you want.</p>
          <StartSelect
            pledges={pledges}
            ships={props.ships}
            mode={mode}
            pledgeId={chosenPledge?.id ?? null}
            shipId={mode === "ship" ? props.startId : null}
            onBest={props.onBest}
            onPledge={props.onPledge}
            onShip={(ship) => props.onShip(ship.id)}
          />
          <ShipSelect
            label="Target"
            ships={targets}
            value={props.targetId}
            onChange={props.onTarget}
            disabled={floor === null}
            placeholder={floor === null ? "Pick a start first" : "Ships priced higher than the start"}
          />
          {choosingBest && floor !== null ? <p className="hint">Targets are ships priced above your cheapest hangar ship.</p> : null}
        </>
      ) : (
        <>
          <p className="lede">Add every ship you want. Ladder assigns each hangar ship and each owned CCU to one chain.</p>
          {props.jointRows.map((row, index) => {
            const rowFloor = startFloor(row.pledgeId ? pledges.find((pledge) => pledge.id === row.pledgeId)?.shipId ?? row.startId : row.startId, props.pledges, props.ships, props.useBuybacks);
            const rowTargets = shipsPricedAbove(props.ships, row.manualStart && !row.startId ? null : rowFloor);
            const startValue = row.pledgeId ? `pledge:${row.pledgeId}` : row.manualStart || row.startId ? "ship" : "any";
            return (
              <div className="joint-row" key={row.id}>
                <label>
                  Start {index + 1}
                  <select
                    id={`joint-start-${index}`}
                    value={startValue}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "any") updateRow(row.id, { pledgeId: null, startId: null, manualStart: false });
                      else if (value === "ship") updateRow(row.id, { pledgeId: null, startId: null, manualStart: true });
                      else {
                        const pledge = pledges.find((item) => item.id === value.slice("pledge:".length));
                        updateRow(row.id, { pledgeId: pledge?.id ?? null, startId: pledge?.shipId ?? null, manualStart: false });
                      }
                    }}
                  >
                    <option value="any">Any hangar ship</option>
                    <option value="ship">A chosen ship</option>
                    {pledges.map((pledge) => (
                      <option key={pledge.id} value={`pledge:${pledge.id}`}>
                        {pledge.shipName}
                      </option>
                    ))}
                  </select>
                </label>
                {startValue === "ship" ? (
                  <ShipSelect
                    label="Start ship"
                    ships={props.ships}
                    value={row.startId}
                    onChange={(shipId) => updateRow(row.id, { startId: shipId, pledgeId: null, manualStart: true })}
                  />
                ) : null}
                <ShipSelect
                  label={`Target ${index + 1}`}
                  ships={rowTargets}
                  value={row.targetId}
                  onChange={(shipId) => updateRow(row.id, { targetId: shipId })}
                  disabled={rowTargets.length === 0}
                  placeholder={rowTargets.length === 0 ? "Pick a start first" : "Ships priced higher than the start"}
                />
                <button type="button" className="text" onClick={() => props.onJointRows(props.jointRows.filter((item) => item.id !== row.id))}>
                  Remove
                </button>
              </div>
            );
          })}
          <button type="button" id="add-joint-target" onClick={() => props.onJointRows([...props.jointRows, blankTarget()])}>
            Add target
          </button>
        </>
      )}
      <fieldset className="toggle">
        <legend>Owned CCUs</legend>
        <label>
          <input type="radio" name="owned-cost" checked={props.ownedAsZero} onChange={() => props.onOwnedAsZero(true)} />
          Already paid, so they cost $0
        </label>
        <label>
          <input type="radio" name="owned-cost" checked={!props.ownedAsZero} onChange={() => props.onOwnedAsZero(false)} />
          Count the price I paid
        </label>
      </fieldset>
      <label className="check">
        <input
          id="include-buybacks"
          type="checkbox"
          checked={props.useBuybacks}
          onChange={(event) => props.onUseBuybacks(event.target.checked)}
        />
        Include buy-back pledges in the plan
      </label>
      <p className="hint">Buy-back ships and CCUs stay out of the plan until you include them. Store estimates for unpriced buy-back CCUs are set on the CCUs page.</p>
    </section>
  );
}
