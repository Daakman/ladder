import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { ladderContentMatches } from "../extension/src/ladderOrigins";

const matches = ladderContentMatches();
const manifestPath = "extension/manifest.json";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  host_permissions: string[];
  content_scripts: { matches: string[] }[];
};
manifest.content_scripts[1].matches = matches;
manifest.host_permissions = [
  "https://robertsspaceindustries.com/*",
  "https://www.robertsspaceindustries.com/*",
  ...matches,
];
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

await build({
  entryPoints: {
    rsi: "extension/src/rsi-content.ts",
    bridge: "extension/src/bridge-content.ts",
    background: "extension/src/background.ts",
  },
  bundle: true,
  outdir: "extension/dist",
  format: "iife",
  globalName: "LadderHangarBuild",
  platform: "browser",
  target: "chrome114",
  legalComments: "none",
  logLevel: "info",
});
