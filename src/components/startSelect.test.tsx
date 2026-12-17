import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HangarPledge, Ship } from "../domain/types";
import { StartSelect } from "./StartSelect";

const ships: Ship[] = [
  { id: "a", name: "Aurora", manufacturer: "RSI", focus: null, status: "Flyable", price: 3000 },
  { id: "b", name: "Avenger Titan", manufacturer: "Aegis", focus: null, status: "Flyable", price: 6000 },
];

const pledges: HangarPledge[] = [
  {
    id: "a",
    pledgeId: "pack",
    name: "Explorer Pack",
    shipId: "a",
    shipName: "Aurora",
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: 7000,
    priceStatus: "known",
  },
  {
    id: "b",
    pledgeId: "pack",
    name: "Explorer Pack",
    shipId: "b",
    shipName: "Avenger Titan",
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: null,
    samePledge: true,
    priceStatus: "known",
  },
];

describe("From my hangar prices", () => {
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

  it("shows each pack ship's share, not the pack melt", () => {
    act(() => {
      root.render(
        <StartSelect
          pledges={pledges}
          ships={ships}
          mode="none"
          pledgeId={null}
          shipId={null}
          onBest={() => undefined}
          onPledge={() => undefined}
          onShip={() => undefined}
        />,
      );
    });
    const input = host.querySelector("input");
    act(() => {
      input?.focus();
    });
    const text = host.textContent ?? "";
    expect(text).toContain("~$23.33");
    expect(text).toContain("~$46.67");
    expect(text).not.toContain("$70");
  });
});
