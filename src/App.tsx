import { useEffect, useMemo, useRef, useState } from "react";
import { AppNav } from "./components/AppNav";
import { CcusView } from "./components/CcusView";
import { ChainBuilder } from "./components/ChainBuilder";
import { DashboardView } from "./components/DashboardView";
import { SavedChainsView } from "./components/SavedChainsView";
import { ShipsView } from "./components/ShipsView";
import type { ViewId } from "./components/views";
import { planUpgrade, type PlanStep } from "./domain/applyPlan";
import { planFleet } from "./domain/fleetPlan";
import type { JointTarget } from "./domain/jointPlan";
import { usablePledges } from "./domain/planChoices";
import { chooseCatalog, type PriceVia } from "./domain/chooseCatalog";
import { formatWhen } from "./domain/money";
import { isPriceCatalog } from "./domain/rsiCatalog";
import { RSI_SHIP_UPGRADES_PAGE } from "./domain/rsiQuery";
import { defaultChainName, deleteSavedChain, loadSavedChains, renameSavedChain, saveSavedChains, type SavedChain, type SavedLink } from "./domain/savedChains";
import { loadPersisted, savePersisted, type Persisted } from "./domain/storage";
import { importHangar, isLadderExport, parseTransfer } from "./domain/transfer";
import type { CustomOffer, OwnedCcu, PriceCatalog } from "./domain/types";
import { BUNDLED_EXTENSION_VERSION, isExtensionOutdated } from "./domain/extensionVersion";
import { pingExtension, requestHangarSync } from "./hangar/syncClient";
import { diagnosticsReport } from "./hangar/syncCopy";
import { syncDiagnostics, type SyncPhase } from "./hangar/syncTypes";
import { askExtension } from "./prices/askExtension";
import { bundledCatalog } from "./bundledCatalog";

const SESSION_KEY = "ladder.priceAttempted";

type PriceLoad = {
  catalog: PriceCatalog;
  via: PriceVia;
  note: string | null;
  snapshot: unknown;
};

let priceTask: Promise<PriceLoad> | null = null;

async function fetchLive(refresh: boolean): Promise<PriceCatalog | null> {
  try {
    const response = await fetch(refresh ? "/api/live-prices?refresh=1" : "/api/live-prices");
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return isPriceCatalog(body) ? body : null;
  } catch {
    return null;
  }
}

function catalogFromSnapshot(snapshot: unknown): PriceCatalog | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const prices = (snapshot as { prices?: unknown }).prices;
  return isPriceCatalog(prices) ? prices : null;
}

function sessionTried(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markSession(): void {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* This tab will ask RSI again on the next load. */
  }
}

function loadPrices(refresh: boolean, cached: PriceCatalog | null): Promise<PriceLoad> {
  if (refresh) priceTask = null;
  if (!priceTask) {
    const wantLive = refresh || !sessionTried();
    if (wantLive) markSession();
    priceTask = (async () => {
      const [live, snapshot] = await Promise.all([wantLive ? fetchLive(refresh) : Promise.resolve(null), askExtension()]);
      const choice = chooseCatalog({
        live,
        extensionCatalog: catalogFromSnapshot(snapshot),
        cached,
        bundled: bundledCatalog,
      });
      const note =
        wantLive && !live && choice.via !== "extension"
          ? choice.via === "bundled"
            ? "Live RSI prices didn't load. Showing the bundled catalog."
            : "Live RSI prices didn't load. Showing the saved catalog."
          : null;
      return { ...choice, note, snapshot };
    })();
  }
  return priceTask;
}

function priceLine(via: PriceVia, catalog: PriceCatalog, checking: boolean): string {
  if (checking) return "Checking RSI prices…";
  const when = formatWhen(catalog.retrievedAt);
  const counts = `${catalog.ships.length} ships · ${catalog.warbonds.length} warbond editions`;
  const asOf = `prices as of ${when}`;
  if (via === "rsi") return `RSI upgrade catalog · ${asOf} · ${counts}`;
  if (via === "extension") return `RSI prices from the Ladder extension · ${asOf} · ${counts}`;
  if (via === "cache") return `Saved RSI catalog · ${asOf} · ${counts}`;
  return `Bundled RSI catalog · ${asOf} · ${counts}`;
}

export function App() {
  const saved = useMemo(() => loadPersisted(), []);
  const [catalog, setCatalog] = useState<PriceCatalog>(saved.priceCache ?? bundledCatalog);
  const [via, setVia] = useState<PriceVia>(saved.priceCache ? "cache" : "bundled");
  const [priceCache, setPriceCache] = useState<PriceCatalog | null>(saved.priceCache);
  const [note, setNote] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [custom, setCustom] = useState<CustomOffer[]>(saved.custom);
  const [owned, setOwned] = useState<OwnedCcu[]>(saved.owned);
  const [pledges, setPledges] = useState(saved.pledges);
  const [useBuybacks, setUseBuybacks] = useState(saved.useBuybacks);
  const [useStoreEstimates, setUseStoreEstimates] = useState(saved.useStoreEstimates);
  const [ownedAsZero, setOwnedAsZero] = useState(saved.ownedAsZero);
  const [optimizePledge, setOptimizePledge] = useState(saved.optimizePledge);
  const [startId, setStartId] = useState<string | null>(saved.startId);
  const [startPledgeId, setStartPledgeId] = useState<string | null>(saved.startPledgeId);
  const [targetId, setTargetId] = useState<string | null>(saved.targetId);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [hangarSync, setHangarSync] = useState(saved.hangarSync);
  const [syncPhase, setSyncPhase] = useState<SyncPhase>(
    saved.hangarSync ? { phase: "synced", ...saved.hangarSync } : { phase: "idle" },
  );
  const [installedVersion, setInstalledVersion] = useState<string | null | undefined>(undefined);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<string | null>(null);
  const [planMode, setPlanMode] = useState<"one" | "joint">("one");
  const [startSource, setStartSource] = useState<"hangar" | "catalog">(saved.startPledgeId || !saved.startId ? "hangar" : "catalog");
  const [jointRows, setJointRows] = useState<JointTarget[]>([]);
  const [view, setView] = useState<ViewId>("dashboard");
  const [savedChains, setSavedChains] = useState<SavedChain[]>(() => loadSavedChains());
  const [builderNote, setBuilderNote] = useState<string | null>(null);
  const loadGeneration = useRef(0);
  const syncing = useRef(false);

  function applyPrices(result: PriceLoad, takeHangar: boolean) {
    setCatalog(result.catalog);
    setVia(result.via);
    setNote(result.note);
    if (result.via === "rsi" || result.via === "extension") setPriceCache(result.catalog);
    if (
      takeHangar &&
      isLadderExport(result.snapshot) &&
      (result.snapshot.pledges.length > 0 || result.snapshot.upgrades.length > 0)
    ) {
      const imported = importHangar(
        { pledges: result.snapshot.pledges, upgrades: result.snapshot.upgrades },
        result.catalog.ships,
      );
      setPledges(imported.pledges);
      setOwned((current) => [...current.filter((item) => item.origin === "manual"), ...imported.owned]);
      setWarnings(imported.warnings);
      setStartPledgeId(null);
      if (!saved.startId && imported.pledges.some((pledge) => !pledge.inBuyback)) setOptimizePledge(true);
    }
    setChecking(false);
  }

  useEffect(() => {
    void pingExtension().then((found) => {
      if (found) setInstalledVersion(found.version);
    });
  }, []);

  useEffect(() => {
    const generation = ++loadGeneration.current;
    let cancel = false;
    void loadPrices(false, saved.priceCache).then((result) => {
      if (cancel || generation !== loadGeneration.current) return;
      applyPrices(result, true);
    });
    return () => {
      cancel = true;
    };
  }, [saved.priceCache]);

  useEffect(() => {
    const state: Persisted = {
      version: 1,
      custom,
      owned,
      pledges,
      useBuybacks,
      useStoreEstimates,
      ownedAsZero,
      optimizePledge,
      startId,
      startPledgeId,
      targetId,
      priceCache,
      hangarSync,
    };
    savePersisted(state);
  }, [custom, owned, pledges, useBuybacks, useStoreEstimates, ownedAsZero, optimizePledge, startId, startPledgeId, targetId, priceCache, hangarSync]);

  useEffect(() => {
    saveSavedChains(savedChains);
  }, [savedChains]);

  const openPledges = usablePledges(pledges, useBuybacks);
  const goal = ownedAsZero ? "new-money" : "total";
  const fleet = useMemo(() => {
    if (planMode !== "joint") return null;
    return planFleet({
      ships: catalog.ships,
      warbonds: catalog.warbonds,
      custom,
      owned,
      pledges,
      targets: jointRows.flatMap((row) => (row.targetId ? [{ id: row.id, targetId: row.targetId }] : [])),
      goal,
      useEstimates: useStoreEstimates,
    });
  }, [planMode, jointRows, catalog, custom, owned, pledges, goal, useStoreEstimates]);
  const plan = useMemo(
    () =>
      planUpgrade({
        ships: catalog.ships,
        warbonds: catalog.warbonds,
        custom,
        owned,
        pledges,
        targetId,
        startId: startSource === "hangar" && optimizePledge && openPledges.length > 0 ? null : startId,
        pledgeId: startSource === "catalog" ? null : optimizePledge && openPledges.length > 0 ? null : startPledgeId,
        ownedAsZero,
        catalogStart: startSource === "catalog",
        goal,
        useBuybacks,
        useEstimates: useStoreEstimates,
      }),
    [catalog, custom, owned, pledges, targetId, startId, startPledgeId, startSource, optimizePledge, ownedAsZero, goal, useBuybacks, useStoreEstimates, openPledges.length],
  );

  function refreshPrices() {
    const generation = ++loadGeneration.current;
    setChecking(true);
    void loadPrices(true, priceCache).then((result) => {
      if (generation !== loadGeneration.current) return;
      applyPrices(result, false);
    });
  }

  function onImportText(text: string) {
    const parsed = parseTransfer(text);
    if ("error" in parsed) {
      setWarnings([parsed.error]);
      return;
    }
    if (parsed.hangar.pledges.length > 0 || parsed.hangar.upgrades.length > 0) {
      const imported = importHangar(parsed.hangar, catalog.ships);
      setPledges(imported.pledges);
      setOwned((current) => [...current.filter((item) => item.origin === "manual"), ...imported.owned]);
      setWarnings(imported.warnings);
      setHangarSync(null);
      setSyncPhase({ phase: "idle" });
      setStartPledgeId(null);
      if (!startId && imported.pledges.some((pledge) => !pledge.inBuyback)) setOptimizePledge(true);
    }
    if (parsed.prices) {
      setCatalog(parsed.prices);
      setVia("extension");
      setPriceCache(parsed.prices);
      setNote(null);
    }
  }

  async function onSyncHangar() {
    if (syncing.current) return;
    syncing.current = true;
    setSyncPhase({ phase: "syncing" });
    try {
      const result = await requestHangarSync();
      if (result.status === "missing") {
        setInstalledVersion(undefined);
        setSyncPhase({ phase: "missing" });
        return;
      }
      setInstalledVersion(result.extensionVersion);
      const pages = result.status === "ok" ? result.pages ?? null : null;
      const report = (outcome: string, message: string, counts: { ships: number; ccus: number; buybacks: number } | null) =>
        diagnosticsReport({
          extensionVersion: result.extensionVersion,
          outcome,
          message,
          diagnostics: syncDiagnostics(result),
          counts,
          pages,
        });
      if (pages) {
        setCoverage(`Hangar seen ${pages.hangar.seen} of ${pages.hangar.last ?? "?"}. Buy-backs seen ${pages.buyback.seen} of ${pages.buyback.last ?? "?"}. Outcome ${result.status === "ok" ? result.outcome ?? "ok" : "error"}.`);
      }
      if (result.status === "signed-out") {
        setSyncPhase({ phase: "signed-out" });
        setDiagnostics(report("signed-out", "You are not signed in to RSI.", null));
        return;
      }
      if (result.status === "error") {
        setSyncPhase({ phase: "error", message: result.message });
        setDiagnostics(report("error", result.message, null));
        return;
      }
      const imported = importHangar({ pledges: result.pledges, upgrades: result.upgrades }, catalog.ships);
      setPledges(imported.pledges);
      setOwned((current) => [...current.filter((item) => item.origin === "manual"), ...imported.owned]);
      setWarnings([...result.warnings, ...imported.warnings]);
      const record = { at: result.syncedAt, ...result.counts };
      setHangarSync(record);
      const outcome = result.outcome ?? "ok";
      const kept = result.counts.ships + result.counts.ccus + result.counts.buybacks;
      const note = result.warnings.join(" ") || "The hangar read looks incomplete.";
      if (outcome === "warning" && kept === 0) setSyncPhase({ phase: "error", message: note });
      else setSyncPhase({ phase: "synced", ...record });
      setDiagnostics(report(outcome, outcome === "warning" ? note : "Sync finished.", result.counts));
      setStartPledgeId(null);
      if (!startId && imported.pledges.some((pledge) => !pledge.inBuyback)) setOptimizePledge(true);
    } catch {
      setSyncPhase({ phase: "error", message: "Sync failed before a result came back." });
      setDiagnostics(
        diagnosticsReport({
          extensionVersion: null,
          outcome: "error",
          message: "Sync failed before a result came back.",
          diagnostics: [],
          counts: null,
        }),
      );
    } finally {
      syncing.current = false;
    }
  }

  const rowsForCounts = pledges.length + owned.filter((item) => item.origin === "hangar").length;
  const shipCount = pledges.length;
  const ccuCount = owned.filter((item) => item.origin === "hangar").length;
  const buybackCount = pledges.filter((pledge) => pledge.inBuyback).length + owned.filter((item) => item.origin === "hangar" && item.inBuyback).length;
  const prices = priceLine(via, catalog, checking);
  const jointTargetCount = fleet ? fleet.chains.length + fleet.missed.length : 0;
  const suggestedName =
    planMode === "joint"
      ? defaultChainName({ mode: "joint", startName: "", targetName: "", targetCount: jointTargetCount })
      : plan.best
        ? defaultChainName({ mode: "one", startName: plan.best.startName, targetName: plan.best.targetName, targetCount: 1 })
        : "";
  const canSave = planMode === "joint" ? Boolean(fleet && fleet.chains.length > 0) : plan.best !== null;

  function linkOf(steps: PlanStep[], startName: string, targetName: string, total: number, parts: { melt: number; cash: number; credit: number }): SavedLink {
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
    if (planMode === "joint" && fleet) {
      for (const chain of fleet.chains) {
        links.push(
          linkOf(chain.steps, chain.startName, chain.targetName, chain.totalCost, {
            melt: chain.startSource === "hangar" ? chain.hullCost : 0,
            cash: chain.newMoney,
            credit: chain.credit,
          }),
        );
      }
    } else if (plan.best) {
      let melt = 0;
      let cash = 0;
      let credit = 0;
      for (const step of plan.best.steps) {
        if (step.kind === "owned") melt += step.paid ?? 0;
        else if (step.kind === "warbond") cash += step.cost;
        else credit += step.cost;
      }
      links.push(linkOf(plan.best.steps, plan.best.startName, plan.best.targetName, plan.best.total, { melt, cash, credit }));
    }
    if (!links.length) return;
    const chain: SavedChain = {
      id: crypto.randomUUID(),
      name: name.trim() || suggestedName,
      savedAt: new Date().toISOString(),
      mode: planMode,
      startName: planMode === "one" ? plan.best?.startName ?? null : null,
      targetName: planMode === "one" ? plan.best?.targetName ?? null : null,
      targetCount: planMode === "joint" ? jointTargetCount : 1,
      stepCount: links.reduce((sum, link) => sum + link.steps.length, 0),
      spend: links.reduce((sum, link) => sum + link.total, 0),
      cash: links.reduce((sum, link) => sum + link.cash, 0),
      credit: links.reduce((sum, link) => sum + link.credit, 0),
      melt: links.reduce((sum, link) => sum + link.melt, 0),
      links,
      draft: { planMode, startId, startPledgeId, targetId, optimizePledge, jointRows, startSource, goal },
    };
    setSavedChains((current) => [chain, ...current]);
    setBuilderNote(`Saved “${chain.name}”.`);
  }

  function onOpenChain(chain: SavedChain) {
    setPlanMode(chain.draft.planMode);
    setStartId(chain.draft.startId);
    setStartPledgeId(chain.draft.startPledgeId);
    setTargetId(chain.draft.targetId);
    setOptimizePledge(chain.draft.optimizePledge);
    setJointRows(chain.draft.jointRows);
    setStartSource(chain.draft.startSource ?? (chain.draft.startPledgeId ? "hangar" : chain.draft.startId ? "catalog" : "hangar"));
    if (chain.draft.goal) setOwnedAsZero(chain.draft.goal === "new-money");
    setView("builder");
    setBuilderNote(`Loaded “${chain.name}”.`);
  }

  return (
    <div className="app-frame">
      <AppNav view={view} onView={setView} />
      <div className="workspace">
        <header className="workspace-bar">
          <p className="hint" id="workspace-prices">
            {prices}
            {note ? ` ${note}` : ""}{" "}
            <a href={RSI_SHIP_UPGRADES_PAGE} target="_blank" rel="noreferrer">
              RSI ship upgrades
            </a>
          </p>
        </header>
        {view === "dashboard" ? (
          <DashboardView
            pledges={pledges}
            owned={owned}
            warnings={warnings}
            sync={syncPhase}
            diagnostics={diagnostics}
            coverage={coverage}
            outdated={installedVersion !== undefined && isExtensionOutdated(installedVersion, BUNDLED_EXTENSION_VERSION)}
            shown={rowsForCounts}
            counts={{ ships: shipCount, ccus: ccuCount, buybacks: buybackCount }}
            priceStatus={prices}
            priceNote={note}
            checkingPrices={checking}
            onSync={() => void onSyncHangar()}
            onImportText={onImportText}
            onRefreshPrices={() => void refreshPrices()}
            onClearHangar={() => {
              setPledges([]);
              setOwned((current) => current.filter((item) => item.origin === "manual"));
              setWarnings([]);
              setHangarSync(null);
              setSyncPhase({ phase: "idle" });
              setDiagnostics(null);
              setCoverage(null);
              setStartPledgeId(null);
              setOptimizePledge(false);
            }}
          />
        ) : null}
        {view === "ships" ? <ShipsView ships={catalog.ships} pledges={pledges} owned={owned} /> : null}
        {view === "ccus" ? (
          <CcusView
            ships={catalog.ships}
            pledges={pledges}
            owned={owned}
            useStoreEstimates={useStoreEstimates}
            onUseStoreEstimates={setUseStoreEstimates}
            onBuybackPrice={(id, cents) =>
              setOwned((current) =>
                current.map((item) => {
                  if (item.id !== id) return item;
                  if (cents === null || cents <= 0) {
                    const estimate = item.estimate ?? (item.estimated ? item.paid : null);
                    if (estimate === null || estimate <= 0) {
                      return { ...item, estimated: false, paid: 0, estimate: null, unpriced: true };
                    }
                    return { ...item, estimated: true, paid: estimate, estimate, unpriced: false };
                  }
                  return {
                    ...item,
                    estimated: false,
                    paid: cents,
                    unpriced: false,
                    estimate: item.estimate ?? (item.estimated ? item.paid : null),
                  };
                }),
              )
            }
            onAddOwned={(item) => setOwned((current) => [...current, item])}
            onDeleteOwned={(id) => setOwned((current) => current.filter((item) => item.id !== id))}
          />
        ) : null}
        {view === "builder" ? (
          <ChainBuilder
            ships={catalog.ships}
            pledges={pledges}
            useBuybacks={useBuybacks}
            ownedAsZero={ownedAsZero}
            optimizePledge={optimizePledge}
            startId={startId}
            startPledgeId={startPledgeId}
            targetId={targetId}
            planMode={planMode}
            jointRows={jointRows}
            startSource={startSource}
            plan={plan}
            joint={fleet}
            custom={custom}
            suggestedName={suggestedName}
            canSave={canSave}
            note={builderNote}
            onSave={onSaveChain}
            onAddCustom={(item) => setCustom((current) => [...current, item])}
            onDeleteCustom={(id) => setCustom((current) => current.filter((item) => item.id !== id))}
            onStartSource={(source) => {
              setStartSource(source);
              setOptimizePledge(false);
              if (source === "catalog") setStartPledgeId(null);
            }}
            onPlanMode={(mode) => {
              setPlanMode(mode);
              if (mode === "joint" && jointRows.length === 0) setJointRows([{ id: crypto.randomUUID(), targetId: null, startId: null, pledgeId: null }]);
            }}
            onJointRows={setJointRows}
            onUseBuybacks={setUseBuybacks}
            onOwnedAsZero={setOwnedAsZero}
            onBest={() => {
              setStartSource("hangar");
              setOptimizePledge(true);
              setStartPledgeId(null);
            }}
            onPledge={(pledge) => {
              setStartSource("hangar");
              setOptimizePledge(false);
              setStartPledgeId(pledge.id);
              setStartId(pledge.shipId);
              if (pledge.inBuyback) setUseBuybacks(true);
            }}
            onShip={(id) => {
              setStartSource("catalog");
              setOptimizePledge(false);
              setStartPledgeId(null);
              setStartId(id);
            }}
            onTarget={setTargetId}
          />
        ) : null}
        {view === "saved" ? (
          <SavedChainsView
            chains={savedChains}
            onOpen={onOpenChain}
            onRename={(id, name) => setSavedChains((current) => renameSavedChain(current, id, name))}
            onDelete={(id) => setSavedChains((current) => deleteSavedChain(current, id))}
            onBuild={() => setView("builder")}
          />
        ) : null}
      </div>
    </div>
  );
}
