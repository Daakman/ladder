import { useEffect, useMemo, useRef, useState } from "react";
import { bundledCatalog } from "../bundledCatalog";
import { chooseCatalog, completeCatalog, type PriceVia } from "../domain/chooseCatalog";
import { formatWhen } from "../domain/money";
import { isPriceCatalog } from "../domain/rsiCatalog";
import { loadPersisted } from "../domain/storage";
import type { PriceCatalog } from "../domain/types";
import { askExtension } from "../prices/askExtension";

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
      choice.catalog = completeCatalog(choice.catalog, bundledCatalog);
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

export function priceLine(via: PriceVia, catalog: PriceCatalog, checking: boolean): string {
  if (checking) return "Checking RSI prices…";
  const when = formatWhen(catalog.retrievedAt);
  const counts = `${catalog.ships.length} ships · ${catalog.warbonds.length} warbond editions`;
  const asOf = `prices as of ${when}`;
  if (via === "rsi") return `RSI upgrade catalog · ${asOf} · ${counts}`;
  if (via === "extension") return `RSI prices from the Ladder extension · ${asOf} · ${counts}`;
  if (via === "cache") return `Saved RSI catalog · ${asOf} · ${counts}`;
  return `Bundled RSI catalog · ${asOf} · ${counts}`;
}

export function usePriceCatalog(onHangar: (snapshot: unknown, catalog: PriceCatalog) => void) {
  const saved = useMemo(() => loadPersisted(), []);
  const [catalog, setCatalog] = useState<PriceCatalog>(saved.priceCache ?? bundledCatalog);
  const [via, setVia] = useState<PriceVia>(saved.priceCache ? "cache" : "bundled");
  const [priceCache, setPriceCache] = useState<PriceCatalog | null>(saved.priceCache);
  const [note, setNote] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const loadGeneration = useRef(0);
  const onHangarRef = useRef(onHangar);
  onHangarRef.current = onHangar;

  function applyPrices(result: PriceLoad, takeHangar: boolean) {
    setCatalog(result.catalog);
    setVia(result.via);
    setNote(result.note);
    if (result.via === "rsi" || result.via === "extension") setPriceCache(result.catalog);
    if (takeHangar) onHangarRef.current(result.snapshot, result.catalog);
    setChecking(false);
  }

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

  function refreshPrices() {
    const generation = ++loadGeneration.current;
    setChecking(true);
    void loadPrices(true, priceCache).then((result) => {
      if (generation !== loadGeneration.current) return;
      applyPrices(result, false);
    });
  }

  return {
    catalog,
    setCatalog,
    via,
    setVia,
    priceCache,
    setPriceCache,
    note,
    setNote,
    checking,
    refreshPrices,
    status: priceLine(via, catalog, checking),
  };
}
