import { useState } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HangarPledge, Ship } from "../domain/types";
import { PlanPanel } from "./PlanPanel";

const ships: Ship[] = [
  { id: "aurora", name: "Aurora", manufacturer: "RSI", focus: null, status: "Flyable", price: 4500 },
  { id: "cutter", name: "Cutter", manufacturer: "Drake", focus: null, status: "Flyable", price: 80000 },
];

function hull(partial: Partial<HangarPledge> & Pick<HangarPledge, "id" | "shipName">): HangarPledge {
  return {
    name: partial.shipName,
    shipId: partial.shipId ?? partial.id,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value: 4500,
    priceStatus: "known",
    ...partial,
  };
}

const pledges: HangarPledge[] = [
  hull({ id: "aurora", shipId: "aurora", shipName: "Aurora", name: "Aurora" }),
  hull({ id: "f8", shipId: "", shipName: "F8C Lightning", ccuEligible: false, value: null, priceStatus: "unknown" }),
  hull({ id: "ptv", shipId: "", shipName: "PTV", ccuEligible: false, value: null, priceStatus: "unknown" }),
  hull({ id: "kraken", shipId: "", shipName: "Kraken", ccuEligible: false, value: null, priceStatus: "unknown" }),
  hull({ id: "idris", shipId: "", shipName: "Idris-P", ccuEligible: false, value: null, priceStatus: "unknown" }),
  hull({
    id: "carrack",
    shipId: "",
    shipName: "Carrack Expedition with Pisces Expedition",
    ccuEligible: false,
    value: null,
    priceStatus: "unknown",
  }),
  hull({
    id: "cutter",
    shipId: "cutter",
    shipName: "Cutter",
    name: "Cutter",
    inBuyback: true,
    value: null,
    priceStatus: "unknown",
  }),
];

function Harness() {
  const [startPledgeId, setStartPledgeId] = useState<string | null>(null);
  const [startId, setStartId] = useState<string | null>(null);
  const [useBuybacks, setUseBuybacks] = useState(false);
  const [optimizePledge, setOptimizePledge] = useState(false);
  const [startNotice, setStartNotice] = useState<string | null>(null);
  return (
    <PlanPanel
      ships={ships}
      pledges={pledges}
      useBuybacks={useBuybacks}
      ownedAsZero
      optimizePledge={optimizePledge}
      startNotice={startNotice}
      startId={startId}
      startPledgeId={startPledgeId}
      targetId={null}
      planMode="one"
      jointRows={[]}
      startSource="hangar"
      onStartSource={() => undefined}
      onPlanMode={() => undefined}
      onJointRows={() => undefined}
      onUseBuybacks={setUseBuybacks}
      onOwnedAsZero={() => undefined}
      onBest={() => {
        setStartPledgeId(null);
        setStartId(null);
      }}
      onPledge={(pledge) => {
        setStartPledgeId(pledge.id);
        setStartId(pledge.shipId);
      }}
      onShip={() => undefined}
      onTarget={() => undefined}
      onClearStart={() => {
        setOptimizePledge(true);
        setStartPledgeId(null);
        setStartId(null);
        setStartNotice("Buy-backs turned off — switched start ship to active hangar.");
      }}
    />
  );
}

describe("From my hangar dropdown", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root.render(<Harness />);
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function openStart() {
    const input = host.querySelector<HTMLInputElement>("#plan-panel input[role=combobox]");
    act(() => {
      input?.focus();
    });
  }

  function menuText(): string {
    return host.querySelector(".menu")?.textContent ?? "";
  }

  it("hides non-CCU ships and status pills until buy-backs are included", () => {
    const checkbox = host.querySelector<HTMLInputElement>("#include-buybacks");
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(false);

    openStart();
    const menu = menuText();
    expect(menu).toContain("Aurora");
    expect(menu).not.toContain("F8C Lightning");
    expect(menu).not.toContain("PTV");
    expect(menu).not.toContain("Kraken");
    expect(menu).not.toContain("Idris-P");
    expect(menu).not.toContain("Carrack Expedition");
    expect(menu).not.toContain("Cutter");
    expect(menu).not.toContain("Not CCU-eligible");
    expect(menu).not.toContain("Hangar");
    expect(host.querySelector(".menu .badge")).toBeNull();

    act(() => {
      checkbox?.click();
    });
    openStart();
    expect(menuText()).toContain("Buy-back · ~$800 est.");
    expect(host.querySelector(".menu .badge")).toBeNull();

    const buyback = [...host.querySelectorAll<HTMLButtonElement>(".menu button")].find((button) =>
      button.textContent?.includes("Buy-back"),
    );
    act(() => {
      buyback?.click();
    });
    const input = host.querySelector<HTMLInputElement>("#plan-panel input[role=combobox]");
    expect(input?.value).toContain("Cutter");

    act(() => {
      host.querySelector<HTMLInputElement>("#include-buybacks")?.click();
    });
    expect(host.querySelector<HTMLInputElement>("#include-buybacks")?.checked).toBe(false);
    expect(host.querySelector("#start-switch-note")?.textContent).toBe("Buy-backs turned off — switched start ship to active hangar.");
    expect(host.querySelector<HTMLInputElement>("#plan-panel input[role=combobox]")?.value).toBe("Best hangar ship");
  });
});
