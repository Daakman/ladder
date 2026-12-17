import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatUsd } from "../domain/money";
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
  const [catalog, setCatalog] = useState(false);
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
  const pledges = useMemo(() => {
    return props.pledges.filter((pledge) => {
      if (!needle) return true;
      return `${pledge.shipName} ${pledge.name}`.toLowerCase().includes(needle);
    });
  }, [props.pledges, needle]);
  const catalogShips = useMemo(() => {
    const ordered = [...props.ships].sort((a, b) => a.name.localeCompare(b.name));
    const matched = needle
      ? ordered.filter((ship) => `${ship.name} ${ship.manufacturer}`.toLowerCase().includes(needle))
      : ordered;
    return matched.slice(0, 40);
  }, [props.ships, needle]);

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
    setCatalog(false);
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
      {props.mode === "ship" && selectedShip && !open ? (
        <p className="hint">From the catalog, not a hangar pledge. {formatUsd(selectedShip.price)}.</p>
      ) : null}
      {open ? (
        <ul className="menu" id={`${listId}-list`} role="listbox">
          {catalog ? (
            <>
              <li>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setCatalog(false)}>
                  <span>
                    <strong>Hangar ships</strong>
                    <small>Back to pledges from the last sync</small>
                  </span>
                </button>
              </li>
              {catalogShips.length === 0 ? <li className="menu-empty">No ship matches that search.</li> : null}
              {catalogShips.map((ship) => (
                <li key={ship.id}>
                  <button
                    type="button"
                    role="option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      props.onShip(ship);
                      close();
                    }}
                  >
                    <span>
                      <strong>{ship.name}</strong>
                      <small>{ship.manufacturer}</small>
                    </span>
                    <span className="mono">{formatUsd(ship.price)}</span>
                  </button>
                </li>
              ))}
            </>
          ) : (
            <>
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
              {pledges.map((pledge) => (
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
                      <small>
                        {pledge.name}
                        {pledge.inBuyback ? " · buy-back" : ""}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
              {pledges.length === 0 ? <li className="menu-empty">No hangar ship matches that search.</li> : null}
              <li>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setCatalog(true)}>
                  <span>
                    <strong>Any ship in the catalog</strong>
                    <small>Start from a ship you do not own yet</small>
                  </span>
                </button>
              </li>
            </>
          )}
        </ul>
      ) : null}
    </div>
  );
}
