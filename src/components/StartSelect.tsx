import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatPlanningPrice, planningCosts, type PlanningCost } from "../domain/packShare";
import { usablePledges } from "../domain/planChoices";
import type { HangarPledge, Ship } from "../domain/types";

type StartSelectProps = {
  pledges: HangarPledge[];
  ships: Ship[];
  mode: "best" | "pledge" | "ship" | "none";
  pledgeId: string | null;
  shipId: string | null;
  /** CCU-eligible buy-back hulls. Unchecked lists only the active hangar. */
  includeBuybacks?: boolean;
  onBest: () => void;
  onPledge: (pledge: HangarPledge) => void;
  onShip: (ship: Ship) => void;
  /** Called when the current start is a buy-back or ineligible hull that is no longer listed. */
  onUnavailable?: () => void;
};

function rowDetail(pledge: HangarPledge, cost: PlanningCost | undefined): string {
  const price = cost ? formatPlanningPrice(cost) : "";
  if (pledge.inBuyback) {
    const name = pledge.name !== pledge.shipName ? pledge.name : "";
    return ["Buy-back", name, price].filter(Boolean).join(" · ");
  }
  return [pledge.name, price].filter(Boolean).join(" · ");
}

function shipOf(ships: Ship[], id: string): Ship | undefined {
  return ships.find((ship) => ship.id === id);
}

export function StartSelect({ includeBuybacks = false, onUnavailable, ...props }: StartSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectedPledge = props.pledges.find((pledge) => pledge.id === props.pledgeId) ?? null;
  const selectedShip = props.shipId ? shipOf(props.ships, props.shipId) : undefined;
  const closed =
    props.mode === "best"
      ? "Best hangar ship"
      : props.mode === "pledge" && selectedPledge
        ? `${selectedPledge.shipName} · ${selectedPledge.name}`
        : props.mode === "ship"
          ? selectedShip?.name ?? ""
          : "";

  const needle = query.trim().toLowerCase();
  const costs = useMemo(() => planningCosts(props.pledges, props.ships), [props.pledges, props.ships]);
  const eligible = useMemo(
    () => usablePledges(props.pledges.filter((pledge) => pledge.shipName), includeBuybacks),
    [props.pledges, includeBuybacks],
  );
  const pledges = useMemo(() => {
    return eligible.filter((pledge) => {
      if (!needle) return true;
      return `${pledge.shipName} ${pledge.name}`.toLowerCase().includes(needle);
    });
  }, [eligible, needle]);
  useEffect(() => {
    if (!props.pledgeId || !onUnavailable) return;
    if (!eligible.some((pledge) => pledge.id === props.pledgeId)) onUnavailable();
  }, [eligible, props.pledgeId, onUnavailable]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  function close() {
    setOpen(false);
    setQuery("");
  }

  return (
    <div className="field" ref={rootRef}>
      <label htmlFor={listId}>Start</label>
      <input
        id={listId}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${listId}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={closed || "Search your hangar"}
        value={open ? query : closed}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
      />
      {props.mode === "best" && !open ? <p className="hint">Ladder tries each hangar ship and keeps the chain that costs the least.</p> : null}
      {open ? (
        <ul className="menu" id={`${listId}-list`} role="listbox">
              {eligible.length > 0 ? (
                <li>
                  <button
                    type="button"
                    role="option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      props.onBest();
                      close();
                    }}
                  >
                    <span>
                      <strong>Best hangar ship</strong>
                      <small>Least new money</small>
                    </span>
                  </button>
                </li>
              ) : null}
              {pledges.map((pledge) => {
                const cost = costs.get(pledge.id);
                return (
                <li key={pledge.id}>
                  <button
                    type="button"
                    role="option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      props.onPledge(pledge);
                      close();
                    }}
                  >
                    <span>
                      <strong>{pledge.shipName}</strong>
                      <small>{rowDetail(pledge, cost)}</small>
                    </span>
                  </button>
                </li>
                );
              })}
              {pledges.length === 0 ? <li className="menu-empty">No hangar ship matches that search.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
