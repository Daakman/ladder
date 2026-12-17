import { describe, expect, it } from "vitest";
import { describeSync, diagnosticsReport, formatSyncTime } from "./syncCopy";

describe("sync status copy", () => {
  it("copies the step, status, and URL without pledge names", () => {
    const text = diagnosticsReport({
      extensionVersion: "1.3.0",
      outcome: "error",
      message: "Network error while fetching the hangar page 1.",
      diagnostics: [{ step: "fetch hangar page 1", url: "https://robertsspaceindustries.com/account/pledges?page=1", httpStatus: null, outcome: "network" }],
      counts: null,
    });
    expect(text).toContain("extension: 1.3.0");
    expect(text).toContain("fetch hangar page 1");
    expect(text).toContain("HTTP none");
    expect(text).not.toMatch(/cookie/i);
  });

  it("says the hangar has not been synced", () => {
    expect(describeSync({ phase: "idle" }, 0)).toMatchObject({ title: "Not synced yet", showEmpty: true });
  });

  it("names why a sync produced nothing", () => {
    expect(describeSync({ phase: "missing" }, 0).title).toBe("The extension is not reachable in this browser.");
    expect(describeSync({ phase: "signed-out" }, 0).title).toBe("You are not signed in to RSI.");
    expect(describeSync({ phase: "error", message: "RSI returned a page Ladder could not read as a hangar. That is a parse failure, not an empty hangar." }, 0).title).toMatch(/parse failure/);
    expect(describeSync({ phase: "synced", at: "2026-12-16T20:00:00.000Z", ships: 0, ccus: 0, buybacks: 0 }, 0).title).toBe(
      "Sync finished. RSI returned no ships, CCUs, or buy-backs.",
    );
    expect(describeSync({ phase: "synced", at: "2026-12-16T20:00:00.000Z", ships: 2, ccus: 0, buybacks: 0 }, 0).title).toBe(
      "Sync finished, but nothing matched the price catalog.",
    );
  });

  it("names the page being read and a cancelled sync", () => {
    expect(describeSync({ phase: "syncing", progress: { section: "hangar", page: 4, last: 79 } }, 0).title).toBe(
      "Reading hangar page 4 of 79…",
    );
    expect(describeSync({ phase: "cancelled" }, 3).title).toBe("Sync cancelled. The last hangar is unchanged.");
  });

  it("shows the time once rows are on the page", () => {
    const at = "2026-12-16T20:15:00.000Z";
    expect(describeSync({ phase: "synced", at, ships: 1, ccus: 1, buybacks: 1 }, 3)).toMatchObject({
      title: `Last synced ${formatSyncTime(at)}`,
      tone: "ok",
      showEmpty: false,
    });
  });
});
