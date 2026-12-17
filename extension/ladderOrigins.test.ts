import { describe, expect, it } from "vitest";
import { isLadderOrigin, ladderContentMatches } from "./src/ladderOrigins";

describe("Ladder origins", () => {
  it("accepts only the hosted app", () => {
    expect(isLadderOrigin("https://ladder.apps.grok.bot")).toBe(true);
    for (const rejected of [
      "http://127.0.0.1:5173",
      "http://localhost:5173",
      "http://127.0.0.1",
      "http://127.0.0.1:4173",
      "http://127.0.0.1:5174",
      "https://ladder.apps.grok.bot:443",
      "https://evil.example",
    ]) {
      expect(isLadderOrigin(rejected), rejected).toBe(false);
    }
    expect(ladderContentMatches()).toEqual(["https://ladder.apps.grok.bot/*"]);
    expect(JSON.stringify(ladderContentMatches())).not.toContain("127.0.0.1");
  });
});