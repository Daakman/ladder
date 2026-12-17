import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { planUpgrade } from "./applyPlan";
import { planJoint } from "./jointPlan";
import { matchShip } from "./shipMatch";
import { importHangar, parseTransfer } from "./transfer";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const raw = readFileSync(join(root, "fixtures/synthetic/hangar.json"), "utf8");

function shipId(name: string): string {
  const id = matchShip(name, bundledCatalog.ships)?.id;
  if (!id) throw new Error(name);
  return id;
}

describe("synthetic hangar plan", () => {
  const parsed = parseTransfer(raw);
  if ("error" in parsed) throw new Error(parsed.error);
  const imported = importHangar(parsed.hangar, bundledCatalog.ships);

  it("imports the invented hangar, including a CCU whose target is now cheaper", () => {
    expect(raw).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
    expect(imported.pledges.map((pledge) => pledge.shipName).sort()).toEqual(["Aurora Mk I MR", "Aurora Mk I MR", "RAFT"]);
    expect(imported.owned).toHaveLength(2);
    expect(imported.warnings.some((warning) => warning.includes("higher-priced"))).toBe(false);
    const shifted = imported.owned.find((item) => item.id === "c-shift");
    expect(shifted).toMatchObject({ fromId: shipId("RAFT"), toId: shipId("Vulture"), paid: 1500, unpriced: false });
    expect(bundledCatalog.ships.find((ship) => ship.id === shifted?.toId)?.price).toBeLessThan(
      bundledCatalog.ships.find((ship) => ship.id === shifted?.fromId)?.price ?? 0,
    );
  });

  it("uses each owned CCU and each start pledge once", () => {
    const joint = planJoint({
      ships: bundledCatalog.ships,
      warbonds: [],
      custom: [],
      owned: imported.owned,
      pledges: imported.pledges,
      targets: [
        { id: "to-300i", targetId: shipId("300i"), startId: shipId("Aurora Mk I MR"), pledgeId: "p-aurora" },
        { id: "to-cutlass", targetId: shipId("Cutlass Black"), startId: shipId("Aurora Mk I MR"), pledgeId: "p-aurora-2" },
      ],
      ownedAsZero: true,
      useBuybacks: false,
    });
    expect(joint.missed).toEqual([]);
    expect(joint.spend).toBe(8000);
    expect(joint.hops).toBe(2);
    expect(joint.melt).toBe(1000);
    expect(joint.credit).toBe(8000);
    const ownedIds = joint.chains.flatMap((chain) => chain.plan.steps.map((step) => step.ownedId).filter((id): id is string => Boolean(id)));
    expect(ownedIds).toEqual(["c-owned"]);
    expect(joint.chains.map((chain) => chain.plan.pledge?.id).sort()).toEqual(["p-aurora", "p-aurora-2"]);
    const cheap = joint.chains.find((chain) => chain.plan.targetName === "300i");
    const direct = joint.chains.find((chain) => chain.plan.targetName === "Cutlass Black");
    expect(cheap?.plan.steps.map((step) => `${step.fromName} → ${step.toName} ${step.kind} ${step.cost}`)).toEqual(["Aurora Mk I MR → 300i owned 0"]);
    expect(direct?.plan.steps.map((step) => `${step.fromName} → ${step.toName} ${step.kind} ${step.cost}`)).toEqual(["Aurora Mk I MR → Cutlass Black standard 8000"]);
  });

  it("uses a price-shifted owned CCU when it reaches a warbond the start ship cannot buy", () => {
    const warbonds = [{ shipId: shipId("Hurricane"), price: 18500, label: "Warbond Edition", skuId: "synthetic-hurricane" }];
    const shared = {
      ships: bundledCatalog.ships,
      warbonds,
      custom: [],
      owned: imported.owned,
      pledges: imported.pledges,
      targetId: shipId("Hurricane"),
      startId: shipId("RAFT"),
      pledgeId: "p-raft",
      useBuybacks: false,
    };
    const free = planUpgrade({ ...shared, ownedAsZero: true });
    expect(free.best?.steps.map((step) => `${step.fromName} → ${step.toName} ${step.kind} ${step.cost}`)).toEqual([
      "RAFT → Vulture owned 0",
      "Vulture → Hurricane warbond 1000",
    ]);
    expect(free.best?.total).toBe(1000);
    const charged = planUpgrade({ ...shared, ownedAsZero: false });
    expect(charged.best?.steps.map((step) => `${step.fromName} → ${step.toName} ${step.kind} ${step.cost}`)).toEqual(["RAFT → Hurricane standard 2000"]);
  });
});
