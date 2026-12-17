import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXTENSION_FILES } from "../scripts/pack-extension";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("production extension origin", () => {
  it("keeps localhost out of the shipped reader and out of the zip file list", () => {
    expect([...EXTENSION_FILES]).toEqual(["manifest.json", "dist/background.js", "dist/bridge.js", "dist/rsi.js"]);
    const packed = EXTENSION_FILES.join("\n");
    expect(packed).not.toMatch(/\.env|secret|localhost|127\.0\.0\.1|\.test\.|\/src\//);
    const script = readFileSync(join(root, "scripts/build-extension.ts"), "utf8");
    expect(script).toContain('dev ? "extension/dev" : "extension/dist"');
    expect(script).toContain('writeFileSync("extension/manifest.json"');
    expect(script).toContain('process.argv.includes("--dev")');
    const manifest = readFileSync(join(root, "extension/manifest.json"), "utf8");
    expect(manifest).not.toContain("localhost");
    expect(manifest).not.toContain("127.0.0.1");
    expect(manifest).toContain("https://ladder.apps.grok.bot/*");
  });
});
