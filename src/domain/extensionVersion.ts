import extensionManifest from "../../extension/manifest.json";

export const BUNDLED_EXTENSION_VERSION = extensionManifest.version;

function parts(version: string): number[] | null {
  const pieces = version.trim().split(".");
  if (!pieces.length || pieces.some((piece) => !/^\d+$/.test(piece))) return null;
  return pieces.map((piece) => Number(piece));
}

/** Negative when installed is older than bundled. */
export function compareVersions(installed: string, bundled: string): number | null {
  const left = parts(installed);
  const right = parts(bundled);
  if (!left || !right) return null;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

/** Missing or unreadable versions count as older, so an old install is asked to download again. */
export function isExtensionOutdated(installed: string | null | undefined, bundled: string): boolean {
  if (!installed) return true;
  const compared = compareVersions(installed, bundled);
  if (compared === null) return true;
  return compared < 0;
}
