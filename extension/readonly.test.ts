import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LADDER_ORIGINS, ladderContentMatches } from "./src/ladderOrigins";

const root = join(dirname(fileURLToPath(import.meta.url)));
const source = readdirSync(join(root, "src"))
  .filter((name) => name.endsWith(".ts"))
  .map((name) => readFileSync(join(root, "src", name), "utf8"))
  .join("\n");

describe("hangar extension", () => {
  it("stays read-only", () => {
    for (const banned of [".click(", "addToCart", "js-apply-upgrade", "js-reclaim", "js-gift", 'type="password"', "mutation "]) {
      expect(source.includes(banned), banned).toBe(false);
    }
  });

  it("only asks RSI for pages, and only while the browser is already signed in", () => {
    const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8")) as {
      manifest_version: number;
      permissions: string[];
      host_permissions: string[];
      content_scripts: { matches: string[] }[];
    };
    const matches = ladderContentMatches();
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(["storage"]);
    expect(manifest.host_permissions).toEqual([
      "https://robertsspaceindustries.com/*",
      "https://www.robertsspaceindustries.com/*",
      ...matches,
    ]);
    expect(manifest.content_scripts[0].matches).toEqual([
      "https://robertsspaceindustries.com/*",
      "https://www.robertsspaceindustries.com/*",
    ]);
    expect(manifest.content_scripts[1].matches).toEqual(matches);
    expect(LADDER_ORIGINS).toEqual(["https://ladder.apps.grok.bot"]);
    expect(matches).toEqual(["https://ladder.apps.grok.bot/*"]);
    expect(JSON.stringify(manifest)).not.toContain("127.0.0.1");
    expect(JSON.stringify(manifest)).not.toContain("localhost");
    expect(source).not.toContain("127.0.0.1");
    expect(source).not.toContain("localhost");
    expect(source).toContain("isLadderOrigin");
    expect(source).not.toContain("DOMParser");
    expect(source).not.toContain("parseHangarDocument");
    expect(source).not.toContain("ul.list-items");
    expect(source).not.toContain("js-pledge-id");
    expect(source).toContain('credentials: "include"');
    const reads = ["rsiFetch.ts", "pledgePages.ts"].map((name) => readFileSync(join(root, "src", name), "utf8")).join("\n");
    expect(reads).toContain('method: "GET"');
    expect(reads).not.toContain('method: "POST"');
    expect(reads).not.toContain("method: \"PUT\"");
    expect(reads).not.toContain("method: \"DELETE\"");
  });
});
