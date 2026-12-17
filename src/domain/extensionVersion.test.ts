import { describe, expect, it } from "vitest";
import { compareVersions, isExtensionOutdated } from "./extensionVersion";

describe("extension version", () => {
  it("treats a lower version as older, including a longer number", () => {
    expect(compareVersions("1.0.0", "1.1.1")).toBe(-1);
    expect(compareVersions("1.1.1", "1.1.1")).toBe(0);
    expect(compareVersions("1.2.0", "1.1.1")).toBe(1);
    expect(compareVersions("1.10.0", "1.9.0")).toBe(1);
    expect(isExtensionOutdated("1.1.0", "1.1.1")).toBe(true);
    expect(isExtensionOutdated("1.1.1", "1.1.1")).toBe(false);
    expect(isExtensionOutdated("1.2.0", "1.1.1")).toBe(false);
  });

  it("asks for a new download when the extension did not report a version", () => {
    expect(isExtensionOutdated(null, "1.1.1")).toBe(true);
    expect(isExtensionOutdated("", "1.1.1")).toBe(true);
    expect(isExtensionOutdated("v1.1.1", "1.1.1")).toBe(true);
    expect(compareVersions("nope", "1.1.1")).toBeNull();
  });
});
