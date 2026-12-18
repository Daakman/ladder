import { describe, expect, it } from "vitest";
import { formatWhen } from "./money";

describe("local timestamps", () => {
  it("uses the browser timezone and does not label a zone", () => {
    const iso = "2026-12-16T20:00:00.000Z";
    const expected = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
    expect(formatWhen(iso)).toBe(expected);
    expect(formatWhen(iso)).not.toMatch(/UTC|GMT|time zone/i);
    expect(formatWhen("not-a-date")).toBe("not-a-date");
  });
});