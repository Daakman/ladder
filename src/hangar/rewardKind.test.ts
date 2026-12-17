import { describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import type { HangarPledge } from "../domain/types";
import { hangarRows, pledgeValueLabel, savingsLabel, sortHangarRows } from "./hangarView";
import { classifyReward, rewardFromTitle, rewardTooltip } from "./rewardKind";

function ship(name: string) {
  const found = bundledCatalog.ships.find((item) => item.name === name);
  if (!found) throw new Error(name);
  return found;
}

function pledge(name: string, value: number | null, extra: Partial<HangarPledge> = {}): HangarPledge {
  const hull = ship("Aurora Mk I MR");
  return {
    id: name,
    pledgeId: name,
    name,
    shipId: hull.id,
    shipName: hull.name,
    inBuyback: false,
    buybackEligible: true,
    upgraded: false,
    value,
    priceStatus: value === null ? "unknown" : "known",
    ...extra,
  };
}

describe("reward pledges", () => {
  it("reads Concierge, Referral, and other $0 titles", () => {
    expect(rewardFromTitle("VIP Wing Commander")).toBe("Concierge reward");
    expect(rewardFromTitle("Chairman's Club reward")).toBe("Concierge reward");
    expect(rewardFromTitle("high admiral package")).toBe("Concierge reward");
    expect(rewardFromTitle("Foundation Festival Referral Bonus")).toBe("Referral reward");
    expect(rewardFromTitle("Promotional Reward")).toBeNull();
    expect(rewardTooltip("Concierge reward")).toBe("$0 Concierge reward");
    expect(rewardTooltip("Referral reward")).toBe("$0 Referral reward");
    expect(rewardTooltip("Reward")).toBe("$0 reward");
    expect(classifyReward({ title: "Promotional Reward", value: 0, priceStatus: "known" })).toBe("Reward");
    expect(classifyReward({ title: "Promotional Reward", value: 0, priceStatus: "unknown" })).toBeNull();
    expect(classifyReward({ title: "Promotional Reward", value: 0, priceStatus: "known", pack: true })).toBeNull();
  });

  it("labels a free reward instead of 100% savings, and keeps an upgraded referral's real savings", () => {
    const rows = hangarRows(
      [
        pledge("VIP Wing Commander", 0),
        pledge("Foundation Festival Referral Bonus", 0),
        pledge("Promotional Reward", 0),
        pledge("Foundation Festival Referral Bonus - upgraded", 1500, { id: "upgraded", pledgeId: "upgraded", upgraded: true }),
        pledge("Standalone Ship - Aurora Mk I MR", 3000, { id: "paid", pledgeId: "paid" }),
      ],
      [],
      bundledCatalog.ships,
    );
    const byPledge = Object.fromEntries(rows.map((row) => [row.pledge, row]));
    expect(pledgeValueLabel(byPledge["VIP Wing Commander"]!)).toBe("$0");
    expect(savingsLabel(byPledge["VIP Wing Commander"]!)).toBe("Concierge reward");
    expect(byPledge["VIP Wing Commander"]?.savings).toBeNull();
    expect(savingsLabel(byPledge["Foundation Festival Referral Bonus"]!)).toBe("Referral reward");
    expect(savingsLabel(byPledge["Promotional Reward"]!)).toBe("Reward");
    expect(byPledge["Foundation Festival Referral Bonus - upgraded"]?.reward).toBe("Referral reward");
    expect(pledgeValueLabel(byPledge["Foundation Festival Referral Bonus - upgraded"]!)).toBe("$15");
    expect(savingsLabel(byPledge["Foundation Festival Referral Bonus - upgraded"]!)).toBe("50%");
    expect(byPledge["Standalone Ship - Aurora Mk I MR"]?.reward).toBeNull();
    expect(savingsLabel(byPledge["Standalone Ship - Aurora Mk I MR"]!)).toBe("0%");
    expect(pledgeValueLabel(byPledge["Standalone Ship - Aurora Mk I MR"]!)).toBe("$30");

    const ordered = sortHangarRows(rows, "savings", "asc");
    expect(ordered.every((row) => row.savings === null || Number.isFinite(row.savings))).toBe(true);
    const labels = ordered.map((row) => (row.reward && row.value === 0 ? "reward" : "percent"));
    expect(labels).toEqual(["percent", "percent", "reward", "reward", "reward"]);
  });

  it("leaves a pack estimate as a percent, not a reward label", () => {
    const aurora = ship("Aurora Mk I MR");
    const rows = hangarRows(
      [
        {
          id: "starter",
          pledgeId: "starter",
          name: "Package - Starter Pack",
          shipId: aurora.id,
          shipName: aurora.name,
          inBuyback: false,
          buybackEligible: true,
          upgraded: false,
          value: 4500,
          priceStatus: "known",
        },
      ],
      [],
      bundledCatalog.ships,
    );
    expect(rows[0]?.reward).toBeNull();
    expect(rows[0]?.packEstimate).toBe(true);
    expect(pledgeValueLabel(rows[0]!)).toBe("~$45");
    expect(savingsLabel(rows[0]!)).toBe("-50%");
  });
});
