import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatPlanningPrice, planningCosts } from "../domain/packShare";
import type { HangarPledge, Ship } from "../domain/types";

type StartSelectProps = {
  pledges: HangarPledge[];
  ships: Ship[];
  mode: "best" | "pledge" | "ship" | "none";
  pledgeId: string | null;
  shipId: string | null;
  onBest: () => void;
  onPledge: (pledge: HangarPledge) => void;
  onShip: (ship: Ship) => void;
};

function shipOf(ships: Ship[], id: string): Ship | undefined {
  return ships.find((ship) => ship.id === id);
}

export function StartSelect(props: StartSelectProps) {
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
  const pledges = useMemo(() => {
    return props.pledges.filter((pledge) => {
      if (!needle) return true;
      return `${pledge.shipName} ${pledge.name}`.toLowerCase().includes(needle);
    });
  }, [props.pledges, needle]);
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
              {props.pledges.length > 0 ? (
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
                    disabled={pledge.ccuEligible === false}
                    onClick={() => {
                      if (pledge.ccuEligible === false) return;
                      props.onPledge(pledge);
                      close();
                    }}
                  >
                    <span>
                      <strong>{pledge.shipName}</strong>
                      <small>
                        {pledge.name}
                        {cost ? ` · ${formatPlanningPrice(cost)}` : ""}
                      </small>
                    </span>
                    <span className={`badge ${pledge.ccuEligible === false ? "buyback" : pledge.inBuyback ? "buyback" : "owned"}`}>
                      {pledge.ccuEligible === false ? "Not CCU-eligible" : pledge.inBuyback ? "Buy-back" : "Hangar"}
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
