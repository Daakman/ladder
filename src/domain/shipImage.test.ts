import { describe, expect, it } from "vitest";
import { completeCatalog } from "./chooseCatalog";
import { isPriceCatalog, normalizeRsiPayload } from "./rsiCatalog";
import { rsiImageUrl } from "./shipImage";
import type { PriceCatalog } from "./types";

describe("RSI ship thumbnails", () => {
  it("resolves a relative media path and rejects a non-RSI URL", () => {
    expect(rsiImageUrl("/media/abc/product_thumb_medium_and_small.jpg")).toBe(
      "https://robertsspaceindustries.com/media/abc/product_thumb_medium_and_small.jpg",
    );
    expect(rsiImageUrl("https://media.robertsspaceindustries.com/abc/product_thumb_medium_and_small.jpg")).toBe(
      "https://media.robertsspaceindustries.com/abc/product_thumb_medium_and_small.jpg",
    );
    expect(rsiImageUrl("https://evil.example/ship.jpg")).toBeNull();
    expect(rsiImageUrl("http://media.robertsspaceindustries.com/abc/thumb.jpg")).toBeNull();
    expect(rsiImageUrl("")).toBeNull();
    expect(rsiImageUrl(null)).toBeNull();
  });

  it("reads the verified product thumbnail and leaves a missing media field empty", () => {
    const catalog = normalizeRsiPayload(
      {
        data: {
          ships: [
            {
              id: 4,
              name: "Aurora Mk I MR",
              manufacturer: { name: "Roberts Space Industries" },
              msrp: 3000,
              medias: { productThumbMediumAndSmall: "/media/aurora/product_thumb_medium_and_small.jpg" },
              skus: [],
            },
            {
              id: 7,
              name: "300i",
              manufacturer: { name: "Origin Jumpworks" },
              msrp: 6000,
              medias: { productThumbMediumAndSmall: "https://cdn.example/300i.jpg" },
              skus: [],
            },
            {
              id: 8,
              name: "315p",
              manufacturer: { name: "Origin Jumpworks" },
              msrp: 6500,
              skus: [],
            },
          ],
        },
      },
      "2026-12-16T00:00:00.000Z",
    );
    expect(catalog.ships.find((ship) => ship.id === "4")?.image).toBe(
      "https://robertsspaceindustries.com/media/aurora/product_thumb_medium_and_small.jpg",
    );
    expect(catalog.ships.find((ship) => ship.id === "7")?.image).toBeNull();
    expect(catalog.ships.find((ship) => ship.id === "8")?.image).toBeNull();
  });

  it("keeps a live thumbnail and falls back to the bundled thumbnail", () => {
    const bundled: PriceCatalog = {
      source: "bundled",
      sourceUrl: "https://robertsspaceindustries.com/test",
      retrievedAt: "2026-01-01T00:00:00.000Z",
      ships: [
        {
          id: "4",
          name: "Aurora Mk I MR",
          manufacturer: "RSI",
          focus: null,
          status: null,
          price: 3000,
          image: "https://media.robertsspaceindustries.com/bundled/aurora.jpg",
        },
        {
          id: "9",
          name: "Off Sale Hull",
          manufacturer: "RSI",
          focus: null,
          status: null,
          price: 1000,
          image: "https://media.robertsspaceindustries.com/bundled/off-sale.jpg",
        },
      ],
      warbonds: [],
    };
    const live: PriceCatalog = {
      ...bundled,
      retrievedAt: "2026-12-01T00:00:00.000Z",
      ships: [
        {
          id: "4",
          name: "Aurora Mk I MR",
          manufacturer: "RSI",
          focus: null,
          status: "Flyable",
          price: 2500,
          image: "https://media.robertsspaceindustries.com/live/aurora.jpg",
        },
      ],
    };
    const merged = completeCatalog(live, bundled);
    expect(merged.ships.find((ship) => ship.name === "Aurora Mk I MR")?.image).toBe(
      "https://media.robertsspaceindustries.com/live/aurora.jpg",
    );
    expect(merged.ships.find((ship) => ship.name === "Off Sale Hull")?.image).toBe(
      "https://media.robertsspaceindustries.com/bundled/off-sale.jpg",
    );

    const liveWithoutImage: PriceCatalog = {
      ...live,
      ships: [{ ...live.ships[0]!, image: null }],
    };
    expect(completeCatalog(liveWithoutImage, bundled).ships.find((ship) => ship.name === "Aurora Mk I MR")?.image).toBe(
      "https://media.robertsspaceindustries.com/bundled/aurora.jpg",
    );
  });

  it("strips data and non-RSI image URLs when a saved catalog is loaded or merged", () => {
    const saved = {
      source: "saved",
      sourceUrl: "https://robertsspaceindustries.com/test",
      retrievedAt: "2026-12-01T00:00:00.000Z",
      ships: [
        {
          id: "4",
          name: "Aurora Mk I MR",
          manufacturer: "RSI",
          focus: null,
          status: null,
          price: 3000,
          image: "data:image/png;base64,abc",
        },
        {
          id: "7",
          name: "300i",
          manufacturer: "Origin",
          focus: null,
          status: null,
          price: 6000,
          image: "https://cdn.example/300i.jpg",
        },
        {
          id: "8",
          name: "315p",
          manufacturer: "Origin",
          focus: null,
          status: null,
          price: 6500,
          image: "https://media.robertsspaceindustries.com/live/315p.jpg",
        },
      ],
      warbonds: [],
    };
    expect(isPriceCatalog(saved)).toBe(true);
    expect(saved.ships[0]?.image).toBeNull();
    expect(saved.ships[1]?.image).toBeNull();
    expect(saved.ships[2]?.image).toBe("https://media.robertsspaceindustries.com/live/315p.jpg");

    const crafted: PriceCatalog = {
      source: "saved",
      sourceUrl: "https://robertsspaceindustries.com/test",
      retrievedAt: "2026-12-01T00:00:00.000Z",
      ships: [
        {
          id: "4",
          name: "Aurora Mk I MR",
          manufacturer: "RSI",
          focus: null,
          status: null,
          price: 3000,
          image: "javascript:alert(1)",
        },
        {
          id: "7",
          name: "300i",
          manufacturer: "Origin",
          focus: null,
          status: null,
          price: 6000,
          image: "http://media.robertsspaceindustries.com/live/300i.jpg",
        },
      ],
      warbonds: [],
    };
    const bundled: PriceCatalog = {
      ...crafted,
      ships: [
        {
          id: "4",
          name: "Aurora Mk I MR",
          manufacturer: "RSI",
          focus: null,
          status: null,
          price: 3000,
          image: "https://media.robertsspaceindustries.com/bundled/aurora.jpg",
        },
      ],
    };
    const merged = completeCatalog(crafted, bundled);
    expect(merged.ships.find((ship) => ship.name === "Aurora Mk I MR")?.image).toBe(
      "https://media.robertsspaceindustries.com/bundled/aurora.jpg",
    );
    expect(merged.ships.find((ship) => ship.name === "300i")?.image).toBeNull();
  });
});
