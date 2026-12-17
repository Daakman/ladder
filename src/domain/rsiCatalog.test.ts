import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeRsiPayload } from "./rsiCatalog";

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/rsi-catalog-sample.json");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as unknown;

describe("RSI upgrade catalog", () => {
  const catalog = normalizeRsiPayload([fixture], "2026-12-16T00:00:00.000Z");

  it("reads the public catalog shape, including a note on the fixture", () => {
    expect(JSON.parse(readFileSync(fixturePath, "utf8")).note).toMatch(/TEST FIXTURE/);
    expect(catalog.ships.find((ship) => ship.id === "4")).toMatchObject({
      name: "Aurora Mk I MR",
      price: 3000,
      manufacturer: "Roberts Space Industries",
    });
    expect(catalog.warbonds.find((deal) => deal.shipId === "7")).toMatchObject({
      price: 5500,
      label: "Warbond Edition",
      skuId: "14886",
    });
    expect(catalog.warbonds.find((deal) => deal.shipId === "16")?.price).toBe(10000);
  });

  it("keeps the cheapest warbond and ignores other SKUs priced under the standard value", () => {
    expect(catalog.warbonds.find((deal) => deal.shipId === "24")).toBeUndefined();
    expect(catalog.warbonds.find((deal) => deal.shipId === "62")).toMatchObject({
      price: 56000,
      label: "BIS Warbond Edition",
    });
    expect(catalog.warbonds.find((deal) => deal.shipId === "270")).toBeUndefined();
  });

  it("trims names and skips unavailable or full-price warbond SKUs", () => {
    const extra = normalizeRsiPayload(
      {
        data: {
          ships: [
            {
              id: 50,
              name: "  C8X Pisces Expedition  ",
              manufacturer: { name: "Anvil Aerospace" },
              focus: "Snub",
              flyableStatus: "Flyable",
              msrp: 4500,
              skus: [
                { id: 1, title: "Warbond Edition", price: 4000, available: false },
                { id: 2, title: "Warbond Edition", price: 4500, available: true },
              ],
            },
          ],
        },
      },
      "2026-12-16T00:00:00.000Z",
    );
    expect(extra.ships[0].name).toBe("C8X Pisces Expedition");
    expect(extra.warbonds).toEqual([]);
  });
});
