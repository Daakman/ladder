import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApplyPlan, PlanResult } from "../domain/applyPlan";
import { PlanResults, routeDifference } from "./PlanResults";

function plan(partial: Partial<ApplyPlan>): ApplyPlan {
  return {
    startId: "a",
    startName: "Aurora",
    targetId: "c",
    targetName: "C2",
    pledge: { id: "p", name: "Aurora" },
    steps: [],
    total: 0,
    direct: 0,
    savings: 0,
    newMoney: 12500,
    totalCost: 30000,
    credit: 0,
    hullCost: 17500,
    hullEstimated: false,
    startSource: "hangar",
    ...partial,
  };
}

const best = plan({
  startId: "c1",
  startName: "C1",
  steps: [{ fromId: "c1", toId: "c", fromName: "C1", toName: "C2", kind: "standard", label: "Standard", cost: 12500, buy: true }],
});

describe("chain ladder", () => {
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

  it("badges a buy-back ship and a buy-back CCU once each", () => {
    const result: PlanResult = {
      best: plan({
        startSource: "buy-back",
        steps: [{ fromId: "a", toId: "b", fromName: "Aurora", toName: "Prospector", kind: "buyback", label: "Buy-back", cost: 5000, buy: true }],
      }),
      alternatives: [],
      note: null,
    };
    act(() => {
      root.render(<PlanResults result={result} />);
    });
    const labels = [...host.querySelectorAll(".rung strong, .rung .badge")].map((node) => node.textContent);
    expect(labels).toEqual(["Start hull", "Buy-back", "Buy-back", "Target hull"]);
    expect(host.textContent).not.toContain("Buy-back · Buy-back");
  });

  it("puts the route once and the difference on its own line", () => {
    const alt = plan({
      startId: "c1",
      startName: "C1",
      newMoney: 9000,
      steps: [
        { fromId: "c1", toId: "pro", fromName: "C1", toName: "Prospector", kind: "owned", label: "Owned", cost: 0, buy: false },
        { fromId: "pro", toId: "c", fromName: "Prospector", toName: "C2", kind: "warbond", label: "Warbond", cost: 9000, buy: true },
      ],
    });
    expect(routeDifference(best, alt)).toBe("Differs: Warbond C2, owned C1 → Prospector CCU");
    const ownedOnly = plan({
      steps: [{ fromId: "c1", toId: "pro", fromName: "C1", toName: "Prospector", kind: "owned", label: "Owned", cost: 0, buy: false }],
    });
    expect(routeDifference(best, ownedOnly)).toBe("Uses owned C1 → Prospector CCU");
    const result: PlanResult = { best, alternatives: [alt], note: null };
    act(() => {
      root.render(<PlanResults result={result} />);
    });
    const item = host.querySelector(".alts li");
    expect(item?.querySelector(".route-path")?.textContent).toBe("C1 → Prospector → C2");
    expect(item?.querySelector(".badge")?.textContent).toBe("Differs: Warbond C2, owned C1 → Prospector CCU");
    expect(item?.querySelector(".route-path")?.textContent).not.toBe(item?.querySelector(".badge")?.textContent);
  });

  it("closes the cost details on Escape and returns focus to the info button", () => {
    const result: PlanResult = { best, alternatives: [], note: null };
    act(() => {
      root.render(<PlanResults result={result} />);
    });
    const details = host.querySelector("details.cost-info");
    const summary = details?.querySelector("summary");
    if (!(details instanceof HTMLDetailsElement) || !(summary instanceof HTMLElement)) throw new Error("missing cost details");
    details.open = true;
    summary.focus();
    act(() => {
      details.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);
  });
});
