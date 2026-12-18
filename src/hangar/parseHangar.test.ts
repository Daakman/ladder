import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { catalogHangar } from "./catalogHangar";
import { classifyHangarHtml, hangarPageWasRewritten, lastPagerPage, parseHangarHtml, rawListRowCount } from "./parseHangar";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const pledgesHtml = readFileSync(join(root, "fixtures/rsi-pledges-native.html"), "utf8");
const buybackHtml = readFileSync(join(root, "fixtures/rsi-buyback-native.html"), "utf8");

describe("RSI hangar parser", () => {
  const hangar = parseHangarHtml(pledgesHtml);

  it("reads the native hangar page, including a pack ship and upgrade JSON", () => {
    expect(pledgesHtml).toContain("SYNTHETIC FIXTURE");
    expect(hangar.upgrades.find((item) => item.id === "100000001")).toMatchObject({
      fromShip: "Aurora MR",
      toShip: "Avenger Titan",
      value: 1000,
      inBuyback: false,
      fromShipId: null,
      toShipId: null,
      shipIdSource: "item",
      priceStatus: "known",
      warbond: false,
      giftable: false,
    });
    expect(hangar.upgrades.filter((item) => item.fromShip === "Cutlass Black" && item.toShip === "Freelancer")).toHaveLength(3);
    expect(hangar.upgrades.find((item) => item.id === "100000005")).toMatchObject({
      fromShip: "Prospector",
      toShip: "Constellation Taurus",
      value: 1000,
    });
    expect(hangar.upgrades.find((item) => item.id === "100000010")).toMatchObject({
      fromShip: "Avenger Titan",
      toShip: "Cutlass Black",
      value: 1500,
      fromShipId: null,
      toShipId: null,
      shipIdSource: "item",
      warbond: true,
      giftable: true,
      insurance: "120 Month",
    });
    expect(hangar.pledges.map((item) => item.shipName).sort()).toEqual(["Aurora MR", "Avenger Titan"]);
    expect(hangar.pledges.find((item) => item.shipName === "Avenger Titan")).toMatchObject({
      id: "100000008",
      value: 5100,
      buybackEligible: true,
      insurance: "120 Month",
      giftable: false,
    });
    expect(hangar.pledges.find((item) => item.id === "100000006")).toMatchObject({
      shipName: "Aurora MR",
      value: 0,
      buybackEligible: false,
      insurance: "LTI",
    });
    expect(hangar.pledges.some((item) => /armor|add-ons|paint/i.test(item.name))).toBe(false);
    expect(hangar.upgrades).toHaveLength(6);
    expect(classifyHangarHtml(pledgesHtml)).toBe("hangar");
    expect(hangarPageWasRewritten(pledgesHtml)).toBe(false);
    expect(lastPagerPage(pledgesHtml)).toBe(4);
    expect(rawListRowCount(pledgesHtml, "list-items")).toBe(10);
  });

  it("reads native buy-backs and does not invent a price", () => {
    expect(buybackHtml).toContain("SYNTHETIC FIXTURE");
    expect(buybackHtml).toContain("pagesize=10");
    const parsed = parseHangarHtml(buybackHtml);
    expect(parsed.pledges.map((item) => item.shipName)).toEqual([
      "Cutlass Black",
      "Freelancer",
      "Prospector",
      "Constellation Taurus",
      "Cutter",
    ]);
    expect(parsed.pledges.every((item) => item.value === null && item.inBuyback)).toBe(true);
    expect(parsed.upgrades).toEqual([
      expect.objectContaining({
        id: "100000099",
        fromShip: "Freelancer",
        toShip: "Prospector",
        fromShipId: "16",
        toShipId: "109",
        value: null,
        priceStatus: "unknown",
        shipIdSource: "catalog",
        inBuyback: true,
      }),
    ]);
    expect(parsed.pledges.some((item) => /paint/i.test(item.name))).toBe(false);
    expect(classifyHangarHtml(buybackHtml)).toBe("hangar");
    expect(lastPagerPage(buybackHtml)).toBe(3);
    expect(rawListRowCount(buybackHtml, "pledges")).toBe(11);
  });

  it("parses the native page when DOMParser is missing", () => {
    const saved = globalThis.DOMParser;
    // @ts-expect-error The service worker does not provide this.
    delete globalThis.DOMParser;
    try {
      expect(parseHangarHtml(pledgesHtml).upgrades).toHaveLength(6);
      expect(parseHangarHtml(buybackHtml).pledges).toHaveLength(5);
    } finally {
      globalThis.DOMParser = saved;
    }
  });

  it("does not call DOMParser from the parser source", () => {
    const parser = readFileSync(join(root, "src/hangar/parseHangar.ts"), "utf8");
    const markup = readFileSync(join(root, "src/hangar/markup.ts"), "utf8");
    expect(parser.includes("DOMParser")).toBe(false);
    expect(markup.includes("DOMParser")).toBe(false);
  });

  it("ignores an empty buy-back placeholder row", () => {
    const parsed = parseHangarHtml(`<ul class="pledges"><li class="no-buy-backs">No pledges available</li></ul>`);
    expect(parsed.pledges).toEqual([]);
    expect(parsed.upgrades).toEqual([]);
  });

  it("reads the contained hull, splits a pack, and skips a conversion kit", () => {
    const parsed = parseHangarHtml(`
      <ul class="pledges">
        <li><article class="pledge">
          <h1>Standalone Ship - Aurora ES - upgraded</h1>
          <dl><dt>Contained</dt><dd>Valkyrie and 2 items</dd></dl>
          <a href="/en/pledge/buyback/900000030">Buy Back</a>
        </article></li>
        <li><article class="pledge">
          <h1>Standalone Ship - F7C Hornet Mk II plus Ironscale Paint</h1>
          <dl><dt>Contained</dt><dd>F7C Hornet Mk II plus Ironscale Paint and 1 item</dd></dl>
          <a href="/en/pledge/buyback/10">Buy Back</a>
        </article></li>
        <li><article class="pledge">
          <h1>Packs - Starlancer Twin Pack</h1>
          <dl><dt>Contained</dt><dd>Starlancer TAC, Starlancer MAX and 4 items</dd></dl>
          <a href="/en/pledge/buyback/20">Buy Back</a>
        </article></li>
        <li><article class="pledge">
          <h1>Ship Upgrades - Hornet to Gladius Conversion Kit</h1>
          <dl><dt>Contained</dt><dd>Hornet to Gladius Conversion Kit</dd></dl>
          <a href="/en/pledge/buyback/30">Buy Back</a>
        </article></li>
      </ul>
    `);
    expect(parsed.pledges.map((item) => item.shipName)).toEqual([
      "Valkyrie",
      "F7C Hornet Mk II",
      "Starlancer TAC",
      "Starlancer MAX",
    ]);
    expect(parsed.pledges.filter((item) => item.shipName.startsWith("Starlancer")).map((item) => item.pledgeId)).toEqual(["20", "20"]);
    expect(parsed.pledges.every((item) => item.value === null && item.priceStatus === "unknown")).toBe(true);
    expect(parsed.upgrades).toEqual([]);
  });

  it("marks an unnamed multi-ship pack and reads insurance from the title", () => {
    const parsed = parseHangarHtml(`
      <ul class="pledges">
        <li><article class="pledge" data-pledgeid="900000022">
          <h1>Packs - Starlancer Twin Pack - 10 Year Insurance</h1>
          <dl><dt>Contained</dt><dd>2 ships and 4 items</dd></dl>
        </article></li>
        <li><article class="pledge" data-pledgeid="900000023">
          <h1>Mirai Complete Pack 2953</h1>
          <dl><dt>Contained</dt><dd>6 ships and 8 items</dd></dl>
        </article></li>
        <li><article class="pledge" data-pledgeid="900000024">
          <h1>Packs - Galaxy Complete - IAE</h1>
          <dl><dt>Contained</dt><dd>Galaxy and 5 items</dd></dl>
        </article></li>
      </ul>
    `);
    expect(parsed.pledges.map((item) => ({ id: item.pledgeId, ship: item.shipName, unknown: item.unknownHulls, hulls: item.hullCount, insurance: item.insurance }))).toEqual([
      { id: "900000022", ship: "", unknown: true, hulls: 2, insurance: "120 Month" },
      { id: "900000023", ship: "", unknown: true, hulls: 6, insurance: null },
      { id: "900000024", ship: "Galaxy", unknown: false, hulls: null, insurance: null },
    ]);
    expect(parsed.pledges.some((item) => item.shipName === "2 ships" || item.shipName === "6 ships")).toBe(false);
  });

  it("splits a pledge that contains two ships", () => {
    const parsed = parseHangarHtml(`
      <ul class="list-items">
        <li>
          <input class="js-pledge-id" type="hidden" value="777" />
          <input class="js-pledge-name" type="hidden" value="Packs - Sample Pack" />
          <div class="item"><div class="kind">Ship</div><div class="title">Aurora Mk I MR</div></div>
          <div class="item"><div class="kind">Ship</div><div class="title">Pisces</div></div>
        </li>
      </ul>
    `);
    expect(parsed.pledges.map((pledge) => pledge.shipName)).toEqual(["Aurora Mk I MR", "Pisces"]);
    expect(parsed.pledges.map((pledge) => pledge.pledgeId)).toEqual(["777", "777"]);
  });

  it("keeps an applied upgrade inside a pack, including what it cost", () => {
    const parsed = parseHangarHtml(`
      <ul class="list-items">
        <li>
          <input class="js-pledge-id" type="hidden" value="pack-up" />
          <input class="js-pledge-name" type="hidden" value="Packs - Explorer" />
          <input class="js-pledge-value" type="hidden" value="$100.00 USD" />
          <div class="item">
            <div class="kind">Ship</div>
            <div class="title">Avenger Titan</div>
            <span class="upgraded">Upgraded</span>
          </div>
          <div class="item"><div class="kind">Ship</div><div class="title">Cutlass Black</div></div>
          <div class="item">
            <div class="kind">Upgrade</div>
            <div class="title">Upgrade - Aurora MR to Avenger Titan</div>
            <div class="price">$15.00 USD</div>
          </div>
        </li>
      </ul>
    `);
    expect(parsed.pledges.map((item) => item.shipName)).toEqual(["Avenger Titan", "Cutlass Black"]);
    expect(parsed.pledges[0]?.upgraded).toBe(true);
    expect(parsed.pledges[0]?.appliedUpgrades).toEqual([{ fromShip: "Aurora MR", toShip: "Avenger Titan", paid: 1500 }]);
    expect(parsed.pledges[1]?.appliedUpgrades).toEqual(parsed.pledges[0]?.appliedUpgrades);
    expect(parsed.upgrades).toEqual([]);
  });

  it("reads an original hull from the ship row when the page names one", () => {
    const parsed = parseHangarHtml(`
      <ul class="list-items">
        <li>
          <input class="js-pledge-id" type="hidden" value="one" />
          <input class="js-pledge-name" type="hidden" value="Package - Starter Pack" />
          <input class="js-pledge-value" type="hidden" value="$45.00 USD" />
          <div class="item" data-original-ship="Aurora MR" data-upgrade-price="$5.00">
            <div class="kind">Ship</div>
            <div class="title">Avenger Titan</div>
          </div>
        </li>
      </ul>
    `);
    expect(parsed.pledges[0]?.appliedUpgrades).toEqual([{ fromShip: "Aurora MR", toShip: "Avenger Titan", paid: 500 }]);
  });

  it("tells a sign-in page and an error page from an empty hangar", () => {
    expect(classifyHangarHtml(`<html><body><form action="/connect"><input type="password" /></form></body></html>`)).toBe("sign-in");
    expect(classifyHangarHtml(`<html><head><title>502 Bad Gateway</title></head><body><h1>Bad Gateway</h1></body></html>`)).toBe("unreadable");
    expect(classifyHangarHtml("<div></div>")).toBe("blank");
  });

  it("keeps MPUV Tractor when the title adds a paint", () => {
    const painted = (contained: string, title: string) =>
      parseHangarHtml(`<ul class="pledges"><li><article class="pledge"><h1>${title}</h1><dl><dt>Contained</dt><dd>${contained}</dd></dl></article></li></ul>`);
    expect(painted("MPUV Tractor plus VIP paint", "Standalone Ship - MPUV Tractor plus VIP paint").pledges[0]?.shipName).toBe("MPUV Tractor");
    expect(painted("MPUV Tractor + VIP paint", "Standalone Ship - MPUV Tractor + VIP paint").pledges[0]?.shipName).toBe("MPUV Tractor");
    expect(painted("MPUV Tractor with VIP paint", "Standalone Ship - MPUV Tractor with VIP paint").pledges[0]?.shipName).toBe("MPUV Tractor");
    const short = painted("MPUV", "Standalone Ship - MPUV Tractor plus VIP paint");
    expect(short.pledges[0]?.shipName).toBe("MPUV");
    expect(catalogHangar(short).pledges[0]?.shipName).toBe("MPUV Tractor");
  });

  it("notices Hangar XPLORer markup in the download itself", () => {
    expect(hangarPageWasRewritten(`<ul class="list-items js-inventory"></ul>`)).toBe(true);
    expect(hangarPageWasRewritten(`<!-- Hangar XPLORer was off --><ul class="list-items"></ul>`)).toBe(false);
  });
});
