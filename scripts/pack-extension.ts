import { readFileSync } from "node:fs";
import { join } from "node:path";
import { zipStore } from "./zipStore";

export const EXTENSION_FOLDER = "ladder-hangar-reader";

/** Files an unpacked install needs. Source, tests, and anything else stay out. */
export const EXTENSION_FILES = ["manifest.json", "dist/background.js", "dist/bridge.js", "dist/rsi.js"] as const;

export function packExtensionDirectory(dir: string): Buffer {
  return zipStore(
    EXTENSION_FILES.map((rel) => ({
      name: `${EXTENSION_FOLDER}/${rel}`,
      data: readFileSync(join(dir, rel)),
    })),
  );
}

export function bundledExtensionVersion(dir: string): string {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { version?: unknown };
  if (typeof manifest.version !== "string" || !manifest.version) {
    throw new Error("The extension manifest has no version.");
  }
  return manifest.version;
}
