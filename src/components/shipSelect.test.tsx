import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { ShipSelect } from "./ShipSelect";

describe("ship catalog picker", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function openPicker() {
    act(() => {
      root.render(
        <ShipSelect label="Target 1" ships={bundledCatalog.ships} value={null} onChange={() => undefined} />,
      );
    });
    const input = host.querySelector("input");
    act(() => {
      input?.focus();
    });
  }

  it("lists every CCUable ship past Ballista through the end of the alphabet", () => {
    openPicker();
    const names = [...host.querySelectorAll("[role=option] strong")].map((node) => node.textContent);
    const catalog = [...bundledCatalog.ships].sort((a, b) => a.name.localeCompare(b.name));
    expect(names).toEqual(catalog.map((ship) => ship.name));
    expect(names.length).toBeGreaterThan(40);
    const ballista = names.indexOf("Ballista");
    expect(ballista).toBeGreaterThan(0);
    expect(names.slice(ballista + 1)).toContain("Endeavor");
    expect(names.at(-1)).toBe("Zeus Mk II MR");
    expect(names).toContain("Arrastra");
  });

  it("filters the full catalog without a result cap", () => {
    openPicker();
    const input = host.querySelector("input");
    act(() => {
      if (!input) return;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "zeu");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const names = [...host.querySelectorAll("[role=option] strong")].map((node) => node.textContent);
    expect(names.length).toBeGreaterThan(1);
    expect(names.every((name) => name?.toLowerCase().includes("zeu"))).toBe(true);
    expect(names).toContain("Zeus Mk II MR");
  });
});
