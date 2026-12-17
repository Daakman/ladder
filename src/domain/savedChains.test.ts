import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  chainRoute,
  defaultChainName,
  deleteSavedChain,
  formatApplyLine,
  loadSavedChains,
  renameSavedChain,
  saveSavedChains,
  type SavedChain,
} from "./savedChains";

function chain(id: string, name: string): SavedChain {
  return {
    id,
    name,
    savedAt: "2026-12-17T01:00:00.000Z",
    mode: "one",
    startName: "Nomad",
    targetName: "Liberator",
    targetCount: 1,
    stepCount: 1,
    spend: 0,
    cash: 0,
    credit: 0,
    melt: 500,
    links: [
      {
        startName: "Nomad",
        targetName: "Liberator",
        total: 0,
        melt: 500,
        cash: 0,
        credit: 0,
        steps: [{ fromName: "Nomad", toName: "Liberator", kind: "owned", label: "Owned", cost: 0, buy: false, paid: 500 }],
      },
    ],
    draft: { planMode: "one", startId: "n", startPledgeId: "p", targetId: "l", optimizePledge: false, jointRows: [] },
  };
}

describe("saved chains", () => {
  beforeEach(() => localStorage.clear());

  it("names a single chain from its ships and a whole-hangar plan from its target count", () => {
    expect(defaultChainName({ mode: "one", startName: "Nomad", targetName: "Liberator", targetCount: 1 })).toBe("Nomad → Liberator");
    expect(defaultChainName({ mode: "joint", startName: "", targetName: "", targetCount: 8 })).toBe("Fleet (8 targets)");
    expect(chainRoute({ ...chain("a", "Named"), mode: "joint", targetCount: 8 })).toBe("8 targets");
  });

  it("saves, reloads, renames, and deletes chains", () => {
    saveSavedChains([chain("one", "Nomad → Liberator"), chain("two", "Whole Hangar (8 targets)")]);
    expect(loadSavedChains().map((item) => item.name)).toEqual(["Nomad → Liberator", "Whole Hangar (8 targets)"]);
    const reloaded = loadSavedChains();
    expect(reloaded[0]?.links[0]?.steps[0]?.fromName).toBe("Nomad");
    const renamed = renameSavedChain(reloaded, "one", "  Aurora ladder  ");
    saveSavedChains(renamed);
    expect(loadSavedChains()[0]?.name).toBe("Aurora ladder");
    expect(renameSavedChain(reloaded, "one", "   ")).toEqual(reloaded);
    saveSavedChains(deleteSavedChain(loadSavedChains(), "two"));
    expect(loadSavedChains().map((item) => item.id)).toEqual(["one"]);
  });

  it("drops a stored file that is not a chain list", () => {
    localStorage.setItem("ladder.savedChains.v1", JSON.stringify({ version: 1, chains: [{ id: "bad" }] }));
    expect(loadSavedChains()).toEqual([]);
    localStorage.setItem("ladder.savedChains.v1", "{");
    expect(loadSavedChains()).toEqual([]);
  });

  it("writes the apply order for an owned hop", () => {
    expect(formatApplyLine({ fromName: "Nomad", toName: "Liberator", kind: "owned", label: "Owned", cost: 0, buy: false })).toBe(
      "Apply the CCU you own, Nomad → Liberator. Counted as $0.",
    );
  });

  it("keeps the last good list when storage throws", () => {
    saveSavedChains([chain("one", "Nomad → Liberator")]);
    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => saveSavedChains([chain("two", "Replacement")])).not.toThrow();
    setItem.mockRestore();
    expect(loadSavedChains().map((item) => item.id)).toEqual(["one"]);
  });
});
