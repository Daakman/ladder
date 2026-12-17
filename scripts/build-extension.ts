import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const dev = process.argv.includes("--dev");
const devOrigins = dev ? ["http://127.0.0.1", "http://localhost"] : [];
const config = JSON.parse(readFileSync("extension/ladder-origins.json", "utf8")) as { origins: string[] };
const origins = [...config.origins, ...devOrigins];
const matches = origins.map((origin) => `${origin}/*`);
const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8")) as {
  host_permissions: string[];
  content_scripts: { matches: string[]; js: string[] }[];
  background: { service_worker: string };
};
manifest.content_scripts[1].matches = matches;
manifest.host_permissions = [
  "https://robertsspaceindustries.com/*",
  "https://www.robertsspaceindustries.com/*",
  ...matches,
];

const outdir = dev ? "extension/dev" : "extension/dist";
if (dev) {
  manifest.background.service_worker = "background.js";
  manifest.content_scripts[0].js = ["rsi.js"];
  manifest.content_scripts[1].js = ["bridge.js"];
  mkdirSync(outdir, { recursive: true });
  writeFileSync(`${outdir}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
} else {
  writeFileSync("extension/manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
}

await build({
  entryPoints: {
    rsi: "extension/src/rsi-content.ts",
    bridge: "extension/src/bridge-content.ts",
    background: "extension/src/background.ts",
  },
  bundle: true,
  outdir,
  format: "iife",
  globalName: "LadderHangarBuild",
  platform: "browser",
  target: "chrome114",
  legalComments: "none",
  logLevel: "info",
  define: {
    __LADDER_DEV_ORIGINS__: JSON.stringify(devOrigins),
  },
});
