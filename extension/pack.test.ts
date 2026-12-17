import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { EXTENSION_FOLDER, packExtensionDirectory } from "../scripts/pack-extension";

describe("extension zip", () => {
  it("packs only the unpacked-install files", () => {
    const dir = mkdtempSync(join(tmpdir(), "ladder-ext-"));
    mkdirSync(join(dir, "dist"));
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ manifest_version: 3, version: "9.9.9", name: "Ladder hangar reader" }));
    for (const name of ["background.js", "bridge.js", "rsi.js"]) {
      writeFileSync(join(dir, "dist", name), `/* ${name} */`);
    }
    writeFileSync(join(dir, ".env"), "RSI_PASSWORD=nope");
    writeFileSync(join(dir, "secret.txt"), "token");
    const zip = packExtensionDirectory(dir);
    const zipPath = join(dir, "out.zip");
    writeFileSync(zipPath, zip);
    execFileSync("unzip", ["-t", zipPath], { encoding: "utf8" });
    const listing = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" }).trim().split("\n").sort();
    expect(listing).toEqual(
      [
        `${EXTENSION_FOLDER}/dist/background.js`,
        `${EXTENSION_FOLDER}/dist/bridge.js`,
        `${EXTENSION_FOLDER}/dist/rsi.js`,
        `${EXTENSION_FOLDER}/manifest.json`,
      ].sort(),
    );
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { version: string };
    expect(manifest.version).toBe("9.9.9");
    expect(listing.join("\n")).not.toContain(".env");
    expect(listing.join("\n")).not.toContain("secret");
  });
});