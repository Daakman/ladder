import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlanResult } from "../domain/applyPlan";
import type { SavedChain } from "../domain/savedChains";
import type { HangarPledge, OwnedCcu, Ship } from "../domain/types";
import { AppNav } from "./AppNav";
import { CcusView } from "./CcusView";
import { ChainBuilder } from "./ChainBuilder";
import { DashboardView } from "./DashboardView";
import { SavedChainsView } from "./SavedChainsView";
import { ShipsView } from "./ShipsView";
import type { ViewId } from "./views";

const ships: Ship[] = [
  { id: "a", name: "Aurora Mk I MR", manufacturer: "RSI", focus: null, status: null, price: 3000 },
  { id: "b", name: "300i", manufacturer: "Origin", focus: null, status: null, price: 6000 },
];

const pledges: HangarPledge[] = [
  {
    id: "f8",
    name: "F8C",
    shipId: "",
    shipName: "F8C Lightning",
    inBuyback: false,
    buybackEligible: null,
    upgraded: false,
    value: 30000,
    ccuEligible: false,
  },
];

const owned: OwnedCcu[] = [
  { id: "down", fromId: "b", toId: "a", paid: 1000, origin: "hangar", inBuyback: false, label: "Owned" },
];

const plan: PlanResult = {
  best: {
    startId: "a",
    startName: "Nomad",
    targetId: "b",
    targetName: "Liberator",
    pledge: { id: "p", name: "Nomad" },
    steps: [{ fromId: "a", toId: "b", fromName: "Nomad", toName: "Liberator", kind: "owned", label: "Owned", cost: 0, buy: false, paid: 500 }],
    total: 0,
    direct: 10000,
    savings: 10000,
    newMoney: 0,
    totalCost: 3500,
    credit: 0,
    hullCost: 3000,
    hullEstimated: false,
    startSource: "hangar",
  },
  alternatives: [],
  note: null,
};

const saved: SavedChain = {
  id: "saved-1",
  name: "Nomad → Liberator",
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
      steps: [{ fromName: "Nomad", toName: "Liberator", kind: "owned", label: "Owned", cost: 0, buy: false }],
    },
  ],
  draft: { planMode: "one", startId: "a", startPledgeId: null, targetId: "b", optimizePledge: false, jointRows: [] },
};

function viewFor(view: ViewId, actions: { onSave: (name: string) => void; onOpen: () => void; onRename: (name: string) => void; onDelete: () => void }) {
  if (view === "dashboard") {
    return (
      <DashboardView
        pledges={pledges}
        owned={owned}
        warnings={["One notice"]}
        sync={{ phase: "idle" }}
        diagnostics={null}
        coverage={null}
        outdated={false}
        shown={2}
        counts={{ activeShips: 1, activeCcus: 1, buybackShips: 0, buybackCcus: 0 }}
        priceStatus="Bundled RSI catalog"
        priceNote={null}
        checkingPrices={false}
        onSync={() => undefined}
        onImportText={() => undefined}
        onClearHangar={() => undefined}
        onRefreshPrices={() => undefined}
      />
    );
  }
  if (view === "ships") return <ShipsView ships={ships} pledges={pledges} owned={owned} />;
  if (view === "ccus") {
    return (
      <CcusView
        ships={ships}
        pledges={pledges}
        owned={owned}
        onBuybackPrice={() => undefined}
        onAddOwned={() => undefined}
        onDeleteOwned={() => undefined}
      />
    );
  }
  if (view === "builder") {
    return (
      <ChainBuilder
        ships={ships}
        pledges={pledges}
        useBuybacks={false}
        ownedAsZero
        optimizePledge={false}
        startId="a"
        startPledgeId={null}
        targetId="b"
        planMode="one"
        jointRows={[]}
        plan={plan}
        joint={null}
        custom={[]}
        suggestedName="Nomad → Liberator"
        canSave
        note={null}
        onSave={actions.onSave}
        onAddCustom={() => undefined}
        onDeleteCustom={() => undefined}
        onPlanMode={() => undefined}
        onJointRows={() => undefined}
        onUseBuybacks={() => undefined}
        onOwnedAsZero={() => undefined}
        onBest={() => undefined}
        onPledge={() => undefined}
        onShip={() => undefined}
        onTarget={() => undefined}
        onClearStart={() => undefined}
      />
    );
  }
  return (
    <SavedChainsView
      chains={[saved]}
      onOpen={() => actions.onOpen()}
      onRename={(_id, name) => actions.onRename(name)}
      onDelete={() => actions.onDelete()}
      onDuplicate={() => undefined}
      onBuild={() => undefined}
    />
  );
}

describe("five views", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("opens dashboard, ships, CCUs, the chain builder, and saved chains", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const seen: ViewId[] = [];
    let current: ViewId = "dashboard";
    const actions = { onSave: (_name: string) => undefined, onOpen: () => undefined, onRename: (_name: string) => undefined, onDelete: () => undefined };
    const draw = () => {
      act(() => {
        root.render(
          <div>
            <AppNav
              view={current}
              onView={(view) => {
                current = view;
                seen.push(view);
                draw();
              }}
            />
            {viewFor(current, actions)}
          </div>,
        );
      });
    };
    draw();
    expect(host.querySelector("#view-dashboard")).not.toBeNull();
    expect(host.querySelector("#pledge-value")?.textContent).toContain("$300");
    expect(host.querySelector("#import-notices")?.textContent).toContain("1 import notice");
    for (const id of ["ships", "ccus", "builder", "saved"] as const) {
      act(() => {
        host.querySelector<HTMLButtonElement>(`#nav-${id}`)?.click();
      });
      expect(host.querySelector(`#view-${id}`)).not.toBeNull();
      expect(host.querySelector(`#nav-${id}`)?.getAttribute("aria-current")).toBe("page");
    }
    expect(seen).toEqual(["ships", "ccus", "builder", "saved"]);
    act(() => {
      host.querySelector<HTMLButtonElement>("#nav-ships")?.click();
    });
    expect(host.querySelector("#view-ships")?.textContent).toContain("Not CCU-eligible");
    act(() => {
      host.querySelector<HTMLButtonElement>("#nav-ccus")?.click();
    });
    expect(host.querySelector("#view-ccus")?.textContent).toContain("Price shifted");
    expect(host.querySelector("#use-store-estimates")).toBeNull();
    expect(host.querySelector("#ccu-buyback-note")?.textContent).toContain("billing price");
  });

  it("saves a chain from the builder and opens, renames, and deletes it from the list", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const savedNames: string[] = [];
    let opened = false;
    let renamed = "";
    let deleted = false;
    act(() => {
      root.render(
        <div>
          {viewFor("builder", {
            onSave: (name) => savedNames.push(name),
            onOpen: () => undefined,
            onRename: () => undefined,
            onDelete: () => undefined,
          })}
          {viewFor("saved", {
            onSave: () => undefined,
            onOpen: () => {
              opened = true;
            },
            onRename: (name) => {
              renamed = name;
            },
            onDelete: () => {
              deleted = true;
            },
          })}
        </div>,
      );
    });
    act(() => {
      host.querySelector<HTMLButtonElement>("#save-chain")?.click();
    });
    const input = host.querySelector<HTMLInputElement>("#save-chain-name");
    expect(input?.value).toBe("Nomad → Liberator");
    act(() => {
      if (input) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        setter?.call(input, "My ladder");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    act(() => {
      host.querySelector<HTMLFormElement>(".save-form")?.requestSubmit();
    });
    expect(savedNames).toEqual(["My ladder"]);
    act(() => {
      host.querySelector<HTMLButtonElement>("#open-chain-saved-1")?.click();
    });
    expect(opened).toBe(true);
    act(() => {
      host.querySelector<HTMLButtonElement>("#rename-chain-saved-1")?.click();
    });
    const rename = host.querySelector<HTMLInputElement>("#rename-saved-1");
    act(() => {
      if (rename) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        setter?.call(rename, "Renamed ladder");
        rename.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    act(() => {
      rename?.form?.requestSubmit();
    });
    expect(renamed).toBe("Renamed ladder");
    act(() => {
      host.querySelector<HTMLButtonElement>("#delete-chain-saved-1")?.click();
    });
    expect(deleted).toBe(false);
    act(() => {
      host.querySelector<HTMLButtonElement>("#confirm-delete-saved-1")?.click();
    });
    expect(deleted).toBe(true);
    expect(host.querySelector("#view-saved")?.textContent).toContain("Total cost");
  });
});
