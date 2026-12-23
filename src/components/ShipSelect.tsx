import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatUsd } from "../domain/money";
import type { Ship } from "../domain/types";

type ShipSelectProps = {
  label: string;
  ships: Ship[];
  value: string | null;
  onChange: (shipId: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
};

export function ShipSelect({ label, ships, value, onChange, disabled = false, placeholder = "Search ships" }: ShipSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const selected = ships.find((ship) => ship.id === value) ?? null;

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const seen = new Set<string>();
    const ordered = [...ships]
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .filter((ship) => {
        const key = ship.name.trim().toLowerCase().replace(/^hm6\s+/, "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((ship) => (ship.name.toLowerCase().startsWith("hm6 ") ? { ...ship, name: ship.name.replace(/^HM6\s+/i, "") } : ship));
    if (!needle) return ordered;
    return ordered.filter((ship) => `${ship.name} ${ship.manufacturer} ${ship.focus ?? ""}`.toLowerCase().includes(needle));
  }, [ships, query]);

  useEffect(() => {
    setHighlight(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const option = listRef.current?.querySelector<HTMLElement>(".active");
    option?.scrollIntoView({ block: "nearest" });
  }, [highlight, open, matches]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  function choose(ship: Ship) {
    onChange(ship.id);
    setQuery("");
    setOpen(false);
  }

  return (
    <div className="field" ref={rootRef}>
      <label htmlFor={listId}>{label}</label>
      <input
        id={listId}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${listId}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        placeholder={selected ? selected.name : placeholder}
        value={open ? query : selected?.name ?? ""}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (disabled) return;
          setOpen(true);
          setQuery("");
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setHighlight((index) => Math.min(index + 1, Math.max(matches.length - 1, 0)));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlight((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && open && matches[highlight]) {
            event.preventDefault();
            choose(matches[highlight]);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {selected && !open ? (
        <p className="hint">
          {[selected.manufacturer, selected.focus, selected.status, formatUsd(selected.price)].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {open && !disabled ? (
        <ul className="menu" id={`${listId}-list`} role="listbox" ref={listRef}>
          {matches.length === 0 ? <li className="menu-empty">No ship matches that search.</li> : null}
          {matches.map((ship, index) => (
            <li key={ship.id}>
              <button
                type="button"
                role="option"
                aria-selected={ship.id === value}
                className={index === highlight ? "active" : ""}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(ship)}
              >
                <span>
                  <strong>{ship.name}</strong>
                  <small>{[ship.manufacturer, ship.focus].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="mono">{formatUsd(ship.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
