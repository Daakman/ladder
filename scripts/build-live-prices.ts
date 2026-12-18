import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

/** One self-contained ESM file. Vercel Node runs it with no relative imports to resolve. */
await build({
  entryPoints: ["server/livePricesHandler.ts"],
  outfile: "api/live-prices.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  legalComments: "none",
});

const bundled = readFileSync("api/live-prices.js", "utf8").replace(
  /export\s*\{\s*handler as default\s*\};/,
  "export default handler;",
);
writeFileSync("api/live-prices.js", bundled);
