import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "extension/dist");

const hangarHtml = `
  <div class="pager"><a class="raquo" href="/account/pledges?page=1"></a></div>
  <ul class="list-items">
    <li>
      <input class="js-pledge-id" type="hidden" value="900000001" />
      <input class="js-pledge-name" type="hidden" value="Upgrade - F7C-M Super Hornet Mk I to Sabre Raven EX" />
      <input class="js-pledge-value" type="hidden" value="$5.00 USD" />
      <input class="js-upgrade-data" type="hidden" value='{"match_items":[{"id":113,"name":"F7C-M Super Hornet Mk I"}],"target_items":[{"id":999001,"name":"Sabre Raven EX"}]}' />
    </li>
    <li>
      <input class="js-pledge-id" type="hidden" value="200" />
      <input class="js-pledge-name" type="hidden" value="Upgrade - Hercules Starlifter M2 to Nova Tank" />
      <input class="js-pledge-value" type="hidden" value="$10.00 USD" />
    </li>
    <li>
      <input class="js-pledge-id" type="hidden" value="pack" />
      <input class="js-pledge-name" type="hidden" value="Packs - Sample Pack" />
      <input class="js-pledge-value" type="hidden" value="$80.00 USD" />
      <div class="item"><div class="kind">Ship</div><div class="title">Aurora Mk I MR</div></div>
      <div class="item"><div class="kind">Ship</div><div class="title">Cutter</div></div>
    </li>
  </ul>`;

const buybackHtml = `
  <div class="pager"><a class="raquo" href="/en/account/buy-back-pledges?page=1&pagesize=10"></a></div>
  <ul class="pledges">
    <li><article class="pledge" data-pledgeid="900000022">
      <h1>Packs - Starlancer Twin Pack - 10 Year Insurance</h1>
      <dl><dt>Contained</dt><dd>2 ships and 4 items</dd></dl>
    </article></li>
    <li><article class="pledge">
      <h1>Upgrade - Retaliator Bomber to Sabre Raven EX</h1>
      <a class="holosmallbtn js-open-ship-upgrades" data-pledgeid="300" data-fromshipid="99" data-toshipid="328" href="/en/pledge/buyback/300">Apply</a>
    </article></li>
    <li><article class="pledge" data-pledgeid="400">
      <h1>Standalone Ship - Corsair - 10 Year Insurance</h1>
      <dl><dt>Contained</dt><dd>Corsair and 2 items</dd></dl>
    </article></li>
  </ul>`;

describe("built extension files", () => {
  beforeAll(async () => {
    await build({
      entryPoints: {
        rsi: join(root, "extension/src/rsi-content.ts"),
        bridge: join(root, "extension/src/bridge-content.ts"),
        background: join(root, "extension/src/background.ts"),
      },
      bundle: true,
      outdir: dist,
      format: "iife",
      globalName: "LadderHangarBuild",
      platform: "browser",
      target: "chrome114",
      legalComments: "none",
      logLevel: "silent",
    });
  }, 20000);

  it("ships the alias table and the diagnostics merge inside dist", () => {
    const background = readFileSync(join(dist, "background.js"), "utf8");
    const rsi = readFileSync(join(dist, "rsi.js"), "utf8");
    for (const source of [background, rsi]) {
      expect(source).toContain("hercules starlifter m2");
      expect(source).toContain("retaliator bomber");
      expect(source).toContain("600i exploration module");
      expect(source).toContain("nova tank");
      expect(source).toContain("Reliant Mako - News Van");
      expect(source).toContain("F7C-M Hornet Heartseeker Mk I");
      expect(source).toContain("Reliant Kore - Mini Hauler");
      expect(source).toContain("325a Fighter");
      expect(source).toContain("Ursa Rover Fortuna");
      expect(source).toContain("Vanduul Glaive");
      expect(source).toContain("315p Explorer");
      expect(source).toContain("not in the catalog");
      expect(source).toContain("store estimate (not your paid price)");
      expect(source).not.toContain("DOMParser");
    }
    expect(background).toContain("patch.diagnostics");
    expect(background).toContain("base.diagnostics");
    expect(rsi).toContain("data-original-ship");
    expect(rsi).toContain("Hangar seen");
    expect(rsi).toContain("diagnostics");
    const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8")) as {
      version: string;
      host_permissions: string[];
      content_scripts: unknown;
    };
    expect(manifest.version).toBe("1.3.8");
    const bridge = readFileSync(join(dist, "bridge.js"), "utf8");
    const shipped = [background, rsi, bridge, JSON.stringify(manifest)].join("\n");
    expect(shipped).not.toContain("127.0.0.1");
    expect(shipped).not.toContain("localhost");
    expect(manifest.host_permissions).not.toContain("http://127.0.0.1:5173/*");
    expect(JSON.stringify(manifest.content_scripts)).not.toContain("127.0.0.1");
    expect(JSON.stringify(manifest)).not.toContain("localhost");
  });

  it("runs the RSI panel path from dist/rsi.js and keeps diagnostics, catalog ids, and estimates", async () => {
    const background = readFileSync(join(dist, "background.js"), "utf8");
    const rsi = readFileSync(join(dist, "rsi.js"), "utf8");
    const stored: Record<string, unknown> = {
      ladderSnapshot: {
        kind: "ladder-hangar",
        exportedAt: "2026-12-16T23:48:58.100Z",
        pledges: [],
        upgrades: [],
        prices: null,
        storeCredit: 2500,
        diagnostics: {
          outcome: "ok",
          message: "previous read",
          at: "2026-12-16T23:48:58.100Z",
          steps: [],
          pages: { hangar: { seen: 1, last: 1 }, buyback: { seen: 1, last: 1 } },
        },
      },
    };
    const clicks = new Map<string, () => void>();
    class HTMLAnchorElement {
      href = "";
      download = "";
      addEventListener(_type: string, fn: () => void): void {
        clicks.set("#ladder-download", fn);
      }
      click(): void {}
      remove(): void {}
    }
    const download = new HTMLAnchorElement();
    const blobs: string[] = [];
    const texts: string[] = [];
    const status = {
      _text: "",
      set textContent(value: string) {
        this._text = value;
        texts.push(value);
      },
      get textContent() {
        return this._text;
      },
    };
    let listener: ((message: unknown, sender: unknown, sendResponse: (value: unknown) => void) => boolean) | null = null;
    const context: Record<string, unknown> = {
      console,
      setTimeout,
      clearTimeout,
      AbortController,
      Blob: class {
        constructor(parts: unknown[]) {
          blobs.push(parts.map((part) => String(part)).join(""));
        }
      },
      HTMLAnchorElement,
      URL: class extends URL {
        static createObjectURL(): string {
          return "blob:ladder";
        }
      },
      location: { pathname: "/account/pledges" },
      navigator: { clipboard: { writeText: async () => undefined } },
      chrome: {
        runtime: {
          lastError: undefined,
          id: "ladder-extension",
          getManifest: () => ({ version: "1.3.8" }),
          onMessage: { addListener(fn: typeof listener) { listener = fn; } },
          sendMessage(message: unknown, callback: (value: unknown) => void) {
            if (!listener) {
              callback({});
              return;
            }
            listener(
              message,
              { id: "ladder-extension", url: "https://robertsspaceindustries.com/account/pledges" },
              callback,
            );
          },
        },
        storage: {
          local: {
            get: async (key: string) => ({ [key]: stored[key] }),
            set: async (items: Record<string, unknown>) => Object.assign(stored, items),
          },
          session: {
            get: async () => ({}),
            set: async () => undefined,
          },
        },
      },
      document: {
        documentElement: { appendChild() {} },
        createElement() {
          return {
            appendChild() {},
            textContent: "",
            innerHTML: "",
            addEventListener() {},
            querySelector(selector: string) {
              if (selector === "#ladder-status") return status;
              if (selector === "#ladder-download") return download;
              if (selector === "#ladder-read" || selector === "#ladder-copy" || selector === "#ladder-prices") {
                return {
                  addEventListener(_type: string, fn: () => void) {
                    clicks.set(selector, fn);
                  },
                };
              }
              return { addEventListener() {} };
            },
            click() {},
            remove() {},
          };
        },
        getElementById() {
          return { addEventListener() {} };
        },
      },
      fetch: async (url: string) => {
        const href = String(url);
        if (href.includes("graphql")) {
          return {
            ok: true,
            status: 200,
            url: href,
            json: async () => [{ data: { ships: [{ id: 1, name: "Cutter", manufacturer: { name: "Drake" }, focus: "Starter", flyableStatus: "Flyable", msrp: 4500, skus: [] }] } }],
          };
        }
        return {
          ok: true,
          status: 200,
          url: href,
          text: async () => (href.includes("buy-back") ? buybackHtml : hangarHtml),
        };
      },
    };
    context.window = context;
    context.top = context;
    context.globalThis = context;
    createContext(context);
    runInContext(background, context);
    runInContext(rsi, context);
    const started = Date.now();
    while (Date.now() - started < 4000) {
      if (String(status.textContent).includes("Prices as of") && String(status.textContent).includes("Hangar seen")) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const snapshot = stored.ladderSnapshot as {
      diagnostics?: { outcome?: string; pages?: { hangar?: { seen?: number; last?: number | null }; buyback?: { seen?: number } } } | null;
      pledges?: Array<{ shipName?: string; pledgeId?: string; value?: number | null; priceStatus?: string; unknownHulls?: boolean; hullCount?: number | null; insurance?: string | null; samePledge?: boolean }>;
      upgrades?: Array<{ id?: string; fromShip?: string; toShip?: string; fromShipId?: string | null; toShipId?: string | null; value?: number | null; priceStatus?: string; estimate?: number | null }>;
    };
    expect(snapshot, status.textContent).toBeTruthy();
    expect(snapshot.diagnostics?.outcome).toBe("ok");
    expect(snapshot.diagnostics?.pages?.hangar).toEqual({ seen: 1, last: 1 });
    expect(snapshot.diagnostics?.pages?.buyback?.seen).toBe(1);
    expect(texts.join("\n"), status.textContent).toContain("Hangar seen 1 of 1");
    expect(status.textContent).toContain("Hangar seen 1 of 1");
    expect(status.textContent).toContain("Buy-backs seen 1 of 1");
    expect(status.textContent).toContain("Prices as of");
    const hornet = snapshot.upgrades?.find((item) => item.id === "900000001");
    expect(hornet?.fromShip).toBe("F7C-M Super Hornet Mk I");
    expect(hornet?.toShip).toBe("Sabre Raven EX");
    expect(hornet?.fromShipId).toBe("15");
    expect(hornet?.fromShipId).not.toBe("113");
    expect(hornet?.toShipId).toBe("328");
    const hercules = snapshot.upgrades?.find((item) => item.id === "200");
    expect(hercules?.fromShip).toBe("M2 Hercules");
    expect(hercules?.toShip).toBe("Nova");
    const bomber = snapshot.upgrades?.find((item) => item.fromShip === "Retaliator");
    expect(bomber?.toShip).toBe("Sabre Raven EX");
    expect(bomber?.priceStatus).toBe("estimated");
    expect(bomber?.value).toBeNull();
    expect(bomber?.estimate).toBeGreaterThan(0);
    const pack = snapshot.pledges?.find((item) => item.pledgeId === "900000022");
    expect(pack?.unknownHulls).toBe(true);
    expect(pack?.shipName).toBe("");
    expect(pack?.hullCount).toBe(2);
    expect(pack?.insurance).toBe("120 Month");
    expect(pack?.priceStatus).toBe("unknown");
    const hulls = snapshot.pledges?.filter((item) => item.pledgeId === "pack") ?? [];
    expect(hulls.map((item) => item.shipName).sort()).toEqual(["Aurora Mk I MR", "Cutter"]);
    expect(hulls.filter((item) => item.value !== null)).toHaveLength(1);
    expect(hulls.find((item) => item.value === null)?.samePledge).toBe(true);
    const corsair = snapshot.pledges?.find((item) => item.shipName === "Corsair");
    expect(corsair?.insurance).toBe("120 Month");
    expect(corsair?.priceStatus).toBe("unknown");
    expect(corsair?.value).toBeNull();
    const downloaded = JSON.parse(blobs.at(-1) ?? "{}") as {
      exportedAt?: string;
      prices?: { retrievedAt?: string } | null;
      storeCredit?: number | null;
      diagnostics?: { at?: string; pages?: { hangar?: { seen?: number } } };
    };
    expect(downloaded.exportedAt).toBeTruthy();
    expect(downloaded.diagnostics?.at).toBe(downloaded.exportedAt);
    expect(downloaded.prices?.retrievedAt).toBe(downloaded.exportedAt);
    expect(downloaded.storeCredit).toBe(2500);
    expect(downloaded.exportedAt).not.toBe("2026-12-16T23:48:58.100Z");
    expect(downloaded.diagnostics?.pages?.hangar?.seen).toBe(1);
    expect(status.textContent).toContain(`Exported ${downloaded.exportedAt}.`);
    expect(status.textContent).toContain("Prices as of");
    expect(status.textContent).toContain("Hangar seen");

    await new Promise<void>((resolve) => {
      listener?.(
        { type: "sync-hangar" },
        { id: "ladder-extension", url: "https://robertsspaceindustries.com/account/pledges" },
        () => resolve(),
      );
    });
    const synced = stored.ladderSnapshot as {
      exportedAt: string;
      prices: { retrievedAt: string } | null;
      storeCredit: number | null;
      diagnostics: { at: string };
    };
    expect(synced.exportedAt).not.toBe(downloaded.exportedAt);
    expect(synced.prices?.retrievedAt).toBe(downloaded.prices?.retrievedAt);
    expect(synced.storeCredit).toBe(2500);
    expect(synced.diagnostics.at).toBe(synced.exportedAt);
    clicks.get("#ladder-download")?.();
    clicks.get("#ladder-copy")?.();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const refreshed = JSON.parse(blobs.at(-1) ?? "{}") as { exportedAt?: string; storeCredit?: number | null; prices?: { retrievedAt?: string } | null };
    expect(refreshed.exportedAt).toBe(synced.exportedAt);
    expect(refreshed.storeCredit).toBe(2500);
    expect(refreshed.prices?.retrievedAt).toBe(synced.prices?.retrievedAt);
    expect(status.textContent).toContain(`Exported ${synced.exportedAt}.`);
    expect(status.textContent).toContain("Prices as of");
    expect(status.textContent).toContain("Hangar seen");

    const beforeRead = synced.exportedAt;
    clicks.get("#ladder-read")?.();
    const readStarted = Date.now();
    while (Date.now() - readStarted < 4000) {
      const next = stored.ladderSnapshot as { exportedAt?: string };
      if (next.exportedAt && next.exportedAt !== beforeRead) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const reread = stored.ladderSnapshot as {
      exportedAt: string;
      prices: { retrievedAt: string } | null;
      storeCredit: number | null;
      diagnostics: { at: string; pages?: { hangar?: { seen?: number } } };
    };
    expect(reread.exportedAt).not.toBe(beforeRead);
    expect(reread.diagnostics.at).toBe(reread.exportedAt);
    expect(reread.prices?.retrievedAt).toBe(downloaded.prices?.retrievedAt);
    expect(reread.storeCredit).toBe(2500);
    expect(reread.diagnostics.pages?.hangar?.seen).toBe(1);
    expect(status.textContent).toContain(`Exported ${reread.exportedAt}.`);
    expect(status.textContent).toContain(`Prices as of ${reread.prices?.retrievedAt}.`);
    expect(status.textContent).toContain("Hangar seen");
    const manual = JSON.parse(blobs.at(-1) ?? "{}") as { exportedAt?: string; prices?: unknown; storeCredit?: number | null; diagnostics?: { at?: string } };
    expect(manual.exportedAt).toBe(reread.exportedAt);
    expect(manual.prices).toBeTruthy();
    expect(manual.storeCredit).toBe(2500);
    expect(manual.diagnostics?.at).toBe(reread.exportedAt);
  });

  it("resolves the round-4 example names through the built bundle", () => {
    const background = readFileSync(join(dist, "background.js"), "utf8");
    const context = {
      chrome: { runtime: { onMessage: { addListener() {} } } },
      console,
    } as Record<string, unknown>;
    context.window = context;
    context.globalThis = context;
    createContext(context);
    runInContext(background, context);
    const catalogHangar = (
      context as {
        LadderHangarBuild?: {
          catalogHangar: (hangar: unknown) => {
            upgrades: Array<{ id: string; fromShip: string; fromShipId: string | null; shipIdSource: string }>;
          };
        };
      }
    ).LadderHangarBuild?.catalogHangar;
    expect(typeof catalogHangar).toBe("function");
    const examples: Array<[string, string]> = [
      ["Reliant Mako - News Van", "Reliant Mako"],
      ["F7C-M Hornet Heartseeker Mk I", "F7C-M Super Hornet Heartseeker Mk I"],
      ["Reliant Kore - Mini Hauler", "Reliant Kore"],
      ["325a Fighter", "325a"],
      ["Ursa Rover Fortuna", "Ursa Fortuna"],
      ["Vanduul Glaive", "Glaive"],
      ["315p Explorer", "315p"],
    ];
    const distinct: Array<[string, string]> = [
      ["M2 Hercules", "M2 Hercules"],
      ["C2 Hercules", "C2 Hercules"],
      ["A2 Hercules", "A2 Hercules"],
      ["600i Explorer", "600i Explorer"],
      ["600i Touring", "600i Touring"],
    ];
    const upgrade = (from: string, id: string) => ({
      id,
      name: `Upgrade - ${from} to Aurora Mk I MR`,
      fromShip: from,
      toShip: "Aurora Mk I MR",
      fromShipId: null,
      toShipId: null,
      shipIdSource: "item",
      value: 500,
      priceStatus: "known",
      estimate: null,
      buybackEligible: null,
      inBuyback: false,
      insurance: null,
      giftable: false,
      warbond: false,
    });
    const resolved = catalogHangar?.({
      pledges: [],
      upgrades: [
        ...examples.map(([from], index) => upgrade(from, `ex-${index}`)),
        ...distinct.map(([from], index) => upgrade(from, `hull-${index}`)),
        upgrade("600i", "bare-600i"),
        upgrade("Not A Real Ship", "missing"),
      ],
    });
    let resolvedCount = 0;
    examples.forEach(([from, name], index) => {
      const item = resolved?.upgrades.find((row) => row.id === `ex-${index}`);
      expect(item?.fromShip, from).toBe(name);
      expect(item?.fromShipId, from).toBeTruthy();
      expect(item?.shipIdSource, from).toBe("catalog");
      if (item?.fromShip === name && item.fromShipId) resolvedCount += 1;
    });
    expect(resolvedCount).toBe(7);
    distinct.forEach(([from, name], index) => {
      const item = resolved?.upgrades.find((row) => row.id === `hull-${index}`);
      expect(item?.fromShip, from).toBe(name);
      expect(item?.shipIdSource, from).toBe("catalog");
    });
    const bare = resolved?.upgrades.find((row) => row.id === "bare-600i");
    expect(bare?.fromShip).toBe("600i");
    expect(bare?.fromShipId).toBeNull();
    expect(bare?.shipIdSource).toBe("unresolved");
    const missing = resolved?.upgrades.find((row) => row.id === "missing");
    expect(missing?.fromShipId).toBeNull();
    expect(missing?.shipIdSource).toBe("unresolved");
  });
});
