import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "extension/dist");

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
    expect(rsi).not.toContain("ladder-panel");
    expect(rsi).not.toContain("Read this page");
    for (const source of [background]) {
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
    expect(rsi).not.toContain("ladder-panel");
    const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8")) as {
      version: string;
      host_permissions: string[];
      content_scripts: unknown;
    };
    expect(manifest.version).toBe("1.3.10");
    const bridge = readFileSync(join(dist, "bridge.js"), "utf8");
    const shipped = [background, rsi, bridge, JSON.stringify(manifest)].join("\n");
    expect(shipped).not.toContain("127.0.0.1");
    expect(shipped).not.toContain("localhost");
    expect(manifest.host_permissions).not.toContain("http://127.0.0.1:5173/*");
    expect(JSON.stringify(manifest.content_scripts)).not.toContain("127.0.0.1");
    expect(JSON.stringify(manifest)).not.toContain("localhost");
  });

  it("does not inject a panel on the RSI hangar page", () => {
    const rsi = readFileSync(join(dist, "rsi.js"), "utf8");
    const background = readFileSync(join(dist, "background.js"), "utf8");
    expect(rsi).not.toContain("ladder-panel");
    expect(rsi).not.toContain("Read this page");
    expect(background).toContain("clear-snapshot");
    expect(background).toContain("trustedSender");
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
