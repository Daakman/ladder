import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { CcusView } from "./CcusView";
import { ShipsView } from "./ShipsView";

const ships: Ship[] = [
  { id: "aurora", name: "Aurora", manufacturer: "RSI", focus: null, status: null, price: 2500 },
  { id: "titan", name: "Avenger Titan", manufacturer: "Aegis", focus: null, status: null, price: 5000 },
  { id: "raft", name: "RAFT", manufacturer: "Argo", focus: null, status: null, price: 19000 },
  { id: "vulture", name: "Vulture", manufacturer: "Drake", focus: null, status: null, price: 17500 },
];

const pledges: HangarPledge[] = [
  { id: "active", name: "Aurora", shipId: "aurora", shipName: "Aurora", inBuyback: false, buybackEligible: true, upgraded: false, value: 2500 },
  { id: "pack", name: "Pack", shipId: "titan", shipName: "Avenger Titan", inBuyback: false, buybackEligible: true, upgraded: false, value: 5000, multiShip: true },
  { id: "melted", name: "Corsair", shipId: "corsair", shipName: "Corsair", inBuyback: true, buybackEligible: true, upgraded: false, value: null },
  { id: "melted-pack", name: "Buyback pack", shipId: "raft", shipName: "RAFT", inBuyback: true, buybackEligible: true, upgraded: false, value: null, multiShip: true },
];

const owned: OwnedCcu[] = [
  { id: "paid", fromId: "aurora", toId: "titan", paid: 1000, origin: "hangar", inBuyback: false, warbond: true, label: "Warbond" },
  { id: "shifted", fromId: "raft", toId: "vulture", paid: 1500, origin: "hangar", inBuyback: false, label: "Owned" },
  { id: "blank", fromId: "aurora", toId: "titan", paid: 0, origin: "hangar", inBuyback: true, unpriced: true, label: "Buy back" },
];

describe("active hangar filters", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("opens Ships on every active hull and keeps buy-backs on their own tab", () => {
    act(() => {
      root.render(<ShipsView ships={ships} pledges={pledges} owned={owned} />);
    });
    const buybackTab = host.querySelector<HTMLButtonElement>("#ships-buyback-tab");
    expect(host.querySelector("#ships-active-tab")?.getAttribute("aria-selected")).toBe("true");
    expect(buybackTab?.textContent).toBe("Buy-back ships (2)");
    expect(host.querySelector("#view-ships")?.textContent).toContain("Aurora");
    expect(host.querySelector("#view-ships")?.textContent).toContain("Avenger Titan");
    expect(host.querySelector("#view-ships")?.textContent).not.toContain("Corsair");
    act(() => buybackTab?.click());
    expect(buybackTab?.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("#view-ships")?.textContent).toContain("Corsair");
    expect(host.querySelector("#view-ships")?.textContent).toContain("RAFT");
    expect(host.querySelector("#view-ships")?.textContent).not.toContain("Aurora");
  });

  it("opens CCUs on active upgrades and shows pledge, CCU value, and savings", () => {
    act(() => {
      root.render(
        <CcusView
          ships={ships}
          pledges={pledges}
          owned={owned}
          onBuybackPrice={() => undefined}
          onAddOwned={() => undefined}
          onDeleteOwned={() => undefined}
        />,
      );
    });
    const toggle = host.querySelector<HTMLButtonElement>("#toggle-ccu-buyback");
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    expect(toggle?.textContent).toContain("Buy-back");
    const text = host.querySelector("#view-ccus")?.textContent ?? "";
    expect(text).toContain("Aurora → Avenger Titan");
    expect(text).toContain("$10");
    expect(text).toContain("$25");
    expect(text).toContain("60%");
    expect(text).toContain("-$15");
    expect(text).toContain("Price shifted");
    expect(text).not.toContain("Unknown");
    expect(host.querySelector("[id^='paid-']")).toBeNull();
    act(() => {
      host.querySelector<HTMLButtonElement>("#sort-savings")?.click();
    });
    const names = [...host.querySelectorAll(".ccu-row strong")].map((node) => node.textContent);
    expect(names[0]).toBe("Aurora → Avenger Titan");
    act(() => toggle?.click());
    expect(host.querySelector("#view-ccus")?.textContent).toContain("Store estimate");
    act(() => {
      host.querySelector<HTMLButtonElement>("#edit-price-blank")?.click();
    });
    expect(host.querySelector("#paid-blank")).not.toBeNull();
  });
});
