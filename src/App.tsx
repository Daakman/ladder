import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChainPlan } from "./app/useChainPlan";
import { useHangarSync } from "./app/useHangarSync";
import { usePriceCatalog } from "./app/usePriceCatalog";
import { AppNav } from "./components/AppNav";
import { CcusView } from "./components/CcusView";
import { ChainBuilder } from "./components/ChainBuilder";
import { DashboardView } from "./components/DashboardView";
import { SavedChainsView } from "./components/SavedChainsView";
import { ShipsView } from "./components/ShipsView";
import type { ViewId } from "./components/views";
import { BUNDLED_EXTENSION_VERSION, isExtensionOutdated } from "./domain/extensionVersion";
import { RSI_SHIP_UPGRADES_PAGE } from "./domain/rsiQuery";
import { suggestNextChains } from "./domain/portfolio";
import { referenceStandalonePrice } from "./domain/referencePrices";
import { dropStaleNotices, refreshSavedBuybacks } from "./domain/billing";
import { loadPersisted, savePersisted, type Persisted } from "./domain/storage";
import { clearExtensionHangar } from "./hangar/syncClient";
import { hangarRows } from "./hangar/hangarView";
import { importHangar, isLadderExport, parseTransfer } from "./domain/transfer";
import type { CustomOffer, OwnedCcu } from "./domain/types";
import type { SyncPhase } from "./hangar/syncTypes";
import type { SavedChain } from "./domain/savedChains";

export function App() {
  const saved = useMemo(() => loadPersisted(), []);
  const [custom, setCustom] = useState<CustomOffer[]>(saved.custom);
  const [owned, setOwned] = useState<OwnedCcu[]>(saved.owned);
  const [pledges, setPledges] = useState(saved.pledges);
  const [useBuybacks, setUseBuybacks] = useState(saved.useBuybacks);
  const [useStoreEstimates] = useState(saved.useStoreEstimates);
  const [includeBilling, setIncludeBilling] = useState(saved.includeBilling);
  const [hangarCleared, setHangarCleared] = useState(saved.hangarCleared);
  const hangarClearedRef = useRef(hangarCleared);
  hangarClearedRef.current = hangarCleared;
  const [ownedAsZero, setOwnedAsZero] = useState(saved.ownedAsZero);
  const [optimizePledge, setOptimizePledge] = useState(saved.optimizePledge);
  const [startId, setStartId] = useState<string | null>(saved.startId);
  const [startPledgeId, setStartPledgeId] = useState<string | null>(saved.startPledgeId);
  const [targetId, setTargetId] = useState<string | null>(saved.targetId);
  const [warnings, setWarnings] = useState<string[]>(saved.notices);
  const [hangarSync, setHangarSync] = useState(saved.hangarSync);
  const [view, setView] = useState<ViewId>("dashboard");
  const [startNotice, setStartNotice] = useState<string | null>(null);

  function takeImportedHangar(snapshot: unknown, ships: Parameters<typeof importHangar>[1]) {
    if (hangarClearedRef.current) return;
    if (!isLadderExport(snapshot) || (snapshot.pledges.length === 0 && snapshot.upgrades.length === 0)) return;
    const imported = importHangar({ pledges: snapshot.pledges, upgrades: snapshot.upgrades }, ships);
    setPledges(imported.pledges);
    setOwned((current) => [...current.filter((item) => item.origin === "manual"), ...imported.owned]);
    setWarnings(imported.warnings);
    setStartPledgeId(null);
    if (!saved.startId && imported.pledges.some((pledge) => !pledge.inBuyback)) setOptimizePledge(true);
  }

  const prices = usePriceCatalog((snapshot, catalog) => takeImportedHangar(snapshot, catalog.ships));
  const initialSync: SyncPhase = saved.hangarSync ? { phase: "synced", ...saved.hangarSync } : { phase: "idle" };
  const sync = useHangarSync(initialSync, (result) => {
    const imported = importHangar({ pledges: result.pledges, upgrades: result.upgrades }, prices.catalog.ships);
    setHangarCleared(false);
    setPledges(imported.pledges);
    setOwned((current) => [...current.filter((item) => item.origin === "manual"), ...imported.owned]);
    setWarnings(dropStaleNotices([...result.warnings, ...imported.warnings]));
    setHangarSync({ at: result.syncedAt, ...result.counts });
    setStartPledgeId(null);
    if (!startId && imported.pledges.some((pledge) => !pledge.inBuyback)) setOptimizePledge(true);
  });
  const chain = useChainPlan({
    catalog: prices.catalog,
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
    initialStartSource: saved.startPledgeId || !saved.startId ? "hangar" : "catalog",
    setCustom,
    setUseBuybacks,
    setOwnedAsZero,
    setOptimizePledge,
    setStartId,
    setStartPledgeId,
    setTargetId,
    setView,
  });

  useEffect(() => {
    const state: Persisted = {
      version: 1,
      custom,
      owned,
      pledges,
      useBuybacks,
      useStoreEstimates,
      includeBilling,
      hangarCleared,
      ownedAsZero,
      optimizePledge,
      startId,
      startPledgeId,
      targetId,
      priceCache: prices.priceCache,
      hangarSync,
      notices: dropStaleNotices(warnings),
    };
    savePersisted(state);
  }, [custom, owned, pledges, useBuybacks, useStoreEstimates, includeBilling, hangarCleared, ownedAsZero, optimizePledge, startId, startPledgeId, targetId, prices.priceCache, hangarSync, warnings]);

  function onImportText(text: string) {
    const parsed = parseTransfer(text);
    if ("error" in parsed) {
      setWarnings([parsed.error]);
      return;
    }
    if (parsed.hangar.pledges.length > 0 || parsed.hangar.upgrades.length > 0) {
      const imported = importHangar(parsed.hangar, prices.catalog.ships);
      setHangarCleared(false);
      setPledges(imported.pledges);
      setOwned((current) => [...current.filter((item) => item.origin === "manual"), ...imported.owned]);
      setWarnings(imported.warnings);
      setHangarSync(null);
      sync.setSyncPhase({ phase: "idle" });
      setStartPledgeId(null);
      if (!startId && imported.pledges.some((pledge) => !pledge.inBuyback)) setOptimizePledge(true);
    }
    if (parsed.prices) {
      prices.setCatalog(parsed.prices);
      prices.setVia("extension");
      prices.setPriceCache(parsed.prices);
      prices.setNote(null);
    }
  }

  useEffect(() => {
    setPledges((current) => refreshSavedBuybacks(current, prices.catalog.ships));
    setWarnings((current) => {
      const next = dropStaleNotices(current);
      return next.length === current.length ? current : next;
    });
  }, [prices.catalog.ships]);

  const openBuilder = useCallback((targetId: string | null) => {
    chain.setPlanMode("one");
    chain.setStartSource("hangar");
    setOptimizePledge(true);
    setStartPledgeId(null);
    if (targetId) setTargetId(targetId);
    setView("builder");
  }, [chain]);
  const clearStart = useCallback(() => {
    setOptimizePledge(true);
    setStartPledgeId(null);
    setStartId(null);
    setStartNotice("Buy-backs turned off — switched start ship to active hangar.");
  }, []);
  const showView = useCallback((next: ViewId) => {
    setView(next);
    chain.dismissNote();
  }, [chain]);
  const suggestions = useMemo(
    () => suggestNextChains({ ships: prices.catalog.ships, pledges, owned }),
    [prices.catalog.ships, pledges, owned],
  );
  const shipRows = useMemo(
    () => hangarRows(pledges, owned, prices.catalog.ships).filter((row) => row.kind === "ship" && !row.buyback),
    [pledges, owned, prices.catalog.ships],
  );
  const rowsForCounts = pledges.length + owned.filter((item) => item.origin === "hangar").length;
  const activeShips = pledges.filter((pledge) => !pledge.inBuyback).length;
  const activeCcus = owned.filter((item) => item.origin === "hangar" && !item.inBuyback).length;
  const buybackShips = pledges.filter((pledge) => pledge.inBuyback).length;
  const buybackCcus = owned.filter((item) => item.origin === "hangar" && item.inBuyback).length;
  const unappliedCcuPaid = owned
    .filter((item) => item.origin === "hangar" && !item.inBuyback)
    .reduce((sum, item) => sum + item.paid, 0);

  return (
    <div className="app-frame">
      <AppNav view={view} onView={showView} />
      <div className="workspace">
        <header className="workspace-bar">
          <p className="hint" id="workspace-prices">
            {prices.status}
            {prices.note ? ` ${prices.note}` : ""}{" "}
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
            onDismissWarnings={() => setWarnings([])}
            sync={sync.syncPhase}
            diagnostics={sync.diagnostics}
            coverage={sync.coverage}
            outdated={sync.installedVersion !== undefined && isExtensionOutdated(sync.installedVersion, BUNDLED_EXTENSION_VERSION)}
            shown={rowsForCounts}
            counts={{ activeShips, activeCcus, buybackShips, buybackCcus }}
            unappliedCcuPaid={unappliedCcuPaid}
            priceStatus={prices.status}
            priceNote={prices.note}
            checkingPrices={prices.checking}
            includeBilling={includeBilling}
            onIncludeBilling={setIncludeBilling}
            onSync={() => void sync.onSyncHangar(includeBilling)}
            onCancelSync={sync.onCancelSync}
            onImportText={onImportText}
            onRefreshPrices={() => void prices.refreshPrices()}
            ships={prices.catalog.ships}
            suggestions={suggestions}
            shipRows={shipRows}
            savedChains={chain.savedChains}
            onPlanTarget={(targetId) => openBuilder(targetId)}
            onPlanChain={() => openBuilder(null)}
            onOpenChain={(saved: SavedChain) => chain.onOpenChain(saved)}
            onClearHangar={() => {
              setHangarCleared(true);
              clearExtensionHangar();
              setPledges([]);
              setOwned((current) => current.filter((item) => item.origin === "manual"));
              setWarnings([]);
              setHangarSync(null);
              sync.setSyncPhase({ phase: "idle" });
              sync.setDiagnostics(null);
              sync.setCoverage(null);
              setStartPledgeId(null);
              setOptimizePledge(false);
            }}
          />
        ) : null}
        {view === "ships" ? (
          <ShipsView
            ships={prices.catalog.ships}
            pledges={pledges}
            owned={owned}
            onShipPrice={(id, cents) =>
              setPledges((current) =>
                current.map((pledge) => {
                  if (pledge.id !== id) return pledge;
                  if (cents === null) {
                    const retail = prices.catalog.ships.find((ship) => ship.id === pledge.shipId)?.price ?? referenceStandalonePrice(pledge.shipName);
                    if (retail !== null && retail > 0) return { ...pledge, value: retail, priceStatus: "estimated", estimate: retail, priceNote: null };
                    return { ...pledge, value: null, priceStatus: "unknown", estimate: null, priceNote: null };
                  }
                  return { ...pledge, value: cents, priceStatus: "known", estimate: pledge.estimate ?? (pledge.priceStatus === "estimated" ? pledge.value : null), priceNote: null };
                }),
              )
            }
          />
        ) : null}
        {view === "ccus" ? (
          <CcusView
            ships={prices.catalog.ships}
            pledges={pledges}
            owned={owned}
            onBuybackPrice={(id, cents) =>
              setOwned((current) =>
                current.map((item) => {
                  if (item.id !== id) return item;
                  if (cents === null) {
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
            warnings={warnings}
            onDismissWarnings={() => setWarnings([])}
          />
        ) : null}
        {view === "builder" ? (
          <ChainBuilder
            ships={prices.catalog.ships}
            pledges={pledges}
            useBuybacks={useBuybacks}
            ownedAsZero={ownedAsZero}
            optimizePledge={optimizePledge}
            startId={startId}
            startPledgeId={startPledgeId}
            targetId={targetId}
            planMode={chain.planMode}
            jointRows={chain.jointRows}
            startSource={chain.startSource}
            plan={chain.plan}
            joint={chain.fleet}
            custom={custom}
            suggestedName={chain.suggestedName}
            canSave={chain.canSave}
            note={chain.builderNote}
            onSave={chain.onSaveChain}
            onAddCustom={chain.addCustom}
            onDeleteCustom={chain.deleteCustom}
            onStartSource={(source) => {
              chain.setStartSource(source);
              setOptimizePledge(false);
              if (source === "catalog") setStartPledgeId(null);
            }}
            onPlanMode={(mode) => {
              chain.setPlanMode(mode);
              if (mode === "joint" && chain.jointRows.length === 0) {
                chain.setJointRows([{ id: crypto.randomUUID(), targetId: null, startId: null, pledgeId: null }]);
              }
            }}
            onJointRows={chain.setJointRows}
            onUseBuybacks={(value) => {
              setUseBuybacks(value);
              if (value) setStartNotice(null);
            }}
            onOwnedAsZero={setOwnedAsZero}
            onBest={() => {
              chain.setStartSource("hangar");
              setOptimizePledge(true);
              setStartPledgeId(null);
              setStartNotice(null);
            }}
            onPledge={(pledge) => {
              chain.setStartSource("hangar");
              setOptimizePledge(false);
              setStartPledgeId(pledge.id);
              setStartId(pledge.shipId);
              setStartNotice(null);
              if (pledge.inBuyback) setUseBuybacks(true);
            }}
            onShip={(id) => {
              chain.setStartSource("catalog");
              setOptimizePledge(false);
              setStartPledgeId(null);
              setStartId(id);
              setStartNotice(null);
            }}
            onTarget={setTargetId}
            onClearStart={clearStart}
            startNotice={startNotice}
          />
        ) : null}
        {view === "saved" ? (
          <SavedChainsView
            chains={chain.savedChains}
            onOpen={chain.onOpenChain}
            onRename={chain.rename}
            onDelete={chain.remove}
            onDuplicate={chain.duplicate}
            onBuild={() => showView("builder")}
          />
        ) : null}
      </div>
    </div>
  );
}
