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
