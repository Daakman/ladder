import { useEffect, useMemo, useState } from "react";
import { planUpgrade, type PlanStep } from "../domain/applyPlan";
import { planFleet } from "../domain/fleetPlan";
import type { JointTarget } from "../domain/jointPlan";
import { usablePledges } from "../domain/planChoices";
import {
  defaultChainName,
  deleteSavedChain,
  duplicateSavedChain,
  loadSavedChains,
  renameSavedChain,
  saveSavedChains,
  savedMoney,
  type SavedChain,
  type SavedLink,
} from "../domain/savedChains";
import type { CustomOffer, HangarPledge, OwnedCcu, PriceCatalog } from "../domain/types";

type ChainInput = {
  catalog: PriceCatalog;
  custom: CustomOffer[];
  owned: OwnedCcu[];
  pledges: HangarPledge[];
  useBuybacks: boolean;
  useStoreEstimates: boolean;
  ownedAsZero: boolean;
  optimizePledge: boolean;
  startId: string | null;
  startPledgeId: string | null;
  targetId: string | null;
  initialStartSource: "hangar" | "catalog";
  setCustom: (value: CustomOffer[] | ((current: CustomOffer[]) => CustomOffer[])) => void;
  setUseBuybacks: (value: boolean) => void;
  setOwnedAsZero: (value: boolean) => void;
  setOptimizePledge: (value: boolean) => void;
  setStartId: (value: string | null) => void;
  setStartPledgeId: (value: string | null) => void;
  setTargetId: (value: string | null) => void;
  setView: (view: "builder") => void;
};

export function useChainPlan(input: ChainInput) {
  const [planMode, setPlanMode] = useState<"one" | "joint">("one");
  const [startSource, setStartSource] = useState<"hangar" | "catalog">(input.initialStartSource);
  const [jointRows, setJointRows] = useState<JointTarget[]>([]);
  const [savedChains, setSavedChains] = useState<SavedChain[]>(() => loadSavedChains());
  const [builderNote, setBuilderNote] = useState<string | null>(null);

  useEffect(() => {
    if (!builderNote?.startsWith("Saved")) return;
    const timer = window.setTimeout(() => {
      setBuilderNote((current) => (current === builderNote ? null : current));
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [builderNote]);

  useEffect(() => {
    saveSavedChains(savedChains);
  }, [savedChains]);

  const openPledges = usablePledges(input.pledges, input.useBuybacks);
  const goal = input.ownedAsZero ? "new-money" : "total";
  const fleet = useMemo(() => {
    if (planMode !== "joint") return null;
    return planFleet({
      ships: input.catalog.ships,
      warbonds: input.catalog.warbonds,
      custom: input.custom,
      owned: input.owned,
      pledges: input.pledges,
      targets: jointRows.flatMap((row) => (row.targetId ? [{ id: row.id, targetId: row.targetId }] : [])),
      goal,
      useEstimates: input.useStoreEstimates,
      useBuybacks: input.useBuybacks,
    });
  }, [planMode, jointRows, input.catalog, input.custom, input.owned, input.pledges, goal, input.useStoreEstimates, input.useBuybacks]);
  const plan = useMemo(
    () =>
      planUpgrade({
        ships: input.catalog.ships,
        warbonds: input.catalog.warbonds,
        custom: input.custom,
        owned: input.owned,
        pledges: input.pledges,
        targetId: input.targetId,
        startId: startSource === "hangar" && input.optimizePledge && openPledges.length > 0 ? null : input.startId,
        pledgeId: startSource === "catalog" ? null : input.optimizePledge && openPledges.length > 0 ? null : input.startPledgeId,
        ownedAsZero: input.ownedAsZero,
        catalogStart: startSource === "catalog",
        goal,
        useBuybacks: input.useBuybacks,
        useEstimates: input.useStoreEstimates,
      }),
    [
      input.catalog,
      input.custom,
      input.owned,
      input.pledges,
      input.targetId,
      input.startId,
      input.startPledgeId,
      startSource,
      input.optimizePledge,
      input.ownedAsZero,
      goal,
      input.useBuybacks,
      input.useStoreEstimates,
      openPledges.length,
    ],
  );

  const jointTargetCount = fleet ? fleet.chains.length + fleet.missed.length : 0;
  const suggestedName =
    planMode === "joint"
      ? defaultChainName({ mode: "joint", startName: "", targetName: "", targetCount: jointTargetCount })
      : plan.best
        ? defaultChainName({ mode: "one", startName: plan.best.startName, targetName: plan.best.targetName, targetCount: 1 })
        : "";
  const canSave = planMode === "joint" ? Boolean(fleet && fleet.chains.length > 0) : plan.best !== null;

  function linkOf(
    steps: PlanStep[],
    startName: string,
    targetName: string,
    total: number,
    parts: { melt: number; cash: number; credit: number },
  ): SavedLink {
    return {
      startName,
      targetName,
      total,
      melt: parts.melt,
      cash: parts.cash,
      credit: parts.credit,
      steps: steps.map((step) => ({
        fromName: step.fromName,
        toName: step.toName,
        kind: step.kind,
        label: step.label,
        cost: step.cost,
        buy: step.buy,
        paid: step.paid,
      })),
    };
  }

  function onSaveChain(name: string) {
    const links: SavedLink[] = [];
    const totals = planMode === "joint" && fleet
      ? savedMoney(fleet)
      : plan.best
        ? savedMoney(plan.best)
        : null;
    if (planMode === "joint" && fleet) {
      for (const chain of fleet.chains) {
        const money = savedMoney(chain);
        links.push(linkOf(chain.steps, chain.startName, chain.targetName, chain.totalCost, { melt: money.melt, cash: money.newMoney, credit: money.credit }));
      }
    } else if (plan.best && totals) {
      links.push(linkOf(plan.best.steps, plan.best.startName, plan.best.targetName, plan.best.totalCost, { melt: totals.melt, cash: totals.newMoney, credit: totals.credit }));
    }
    if (!links.length || !totals) return;
    const chain: SavedChain = {
      id: crypto.randomUUID(),
      name: name.trim() || suggestedName,
      savedAt: new Date().toISOString(),
      mode: planMode,
      startName: planMode === "one" ? plan.best?.startName ?? null : null,
      targetName: planMode === "one" ? plan.best?.targetName ?? null : null,
      targetCount: planMode === "joint" ? jointTargetCount : 1,
      stepCount: links.reduce((sum, link) => sum + link.steps.length, 0),
      spend: totals.totalCost,
      cash: totals.newMoney,
      credit: totals.credit,
      melt: totals.melt,
      newMoney: totals.newMoney,
      totalCost: totals.totalCost,
      savings: planMode === "one" ? (plan.best?.savings ?? 0) : (fleet?.savings ?? 0),
      links,
      draft: {
        planMode,
        startId: input.startId,
        startPledgeId: input.startPledgeId,
        targetId: input.targetId,
        optimizePledge: input.optimizePledge,
        jointRows,
        startSource,
        goal,
        useBuybacks: input.useBuybacks,
      },
    };
    setSavedChains((current) => [chain, ...current]);
    setBuilderNote(`Saved “${chain.name}”.`);
  }

  function onOpenChain(chain: SavedChain) {
    setPlanMode(chain.draft.planMode);
    input.setStartId(chain.draft.startId);
    input.setStartPledgeId(chain.draft.startPledgeId);
    input.setTargetId(chain.draft.targetId);
    input.setOptimizePledge(chain.draft.optimizePledge);
    setJointRows(chain.draft.jointRows);
    setStartSource(chain.draft.startSource ?? (chain.draft.startPledgeId ? "hangar" : chain.draft.startId ? "catalog" : "hangar"));
    if (chain.draft.goal) input.setOwnedAsZero(chain.draft.goal === "new-money");
    if (typeof chain.draft.useBuybacks === "boolean") input.setUseBuybacks(chain.draft.useBuybacks);
    input.setView("builder");
    setBuilderNote(`Loaded “${chain.name}”.`);
  }

  return {
    planMode,
    startSource,
    jointRows,
    savedChains,
    builderNote,
    fleet,
    plan,
    suggestedName,
    canSave,
    onSaveChain,
    onOpenChain,
    setPlanMode: (mode: "one" | "joint") => {
      setPlanMode(mode);
      setBuilderNote(null);
    },
    dismissNote: () => setBuilderNote(null),
    setStartSource,
    setJointRows,
    rename: (id: string, name: string) => setSavedChains((current) => renameSavedChain(current, id, name)),
    remove: (id: string) => setSavedChains((current) => deleteSavedChain(current, id)),
    duplicate: (id: string) => setSavedChains((current) => duplicateSavedChain(current, id, crypto.randomUUID(), new Date().toISOString())),
    addCustom: (item: CustomOffer) => input.setCustom((current) => [...current, item]),
    deleteCustom: (id: string) => input.setCustom((current) => current.filter((item) => item.id !== id)),
  };
}
