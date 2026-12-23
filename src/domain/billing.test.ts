import { beforeEach, describe, expect, it } from "vitest";
import { bundledCatalog } from "../bundledCatalog";
import { parseHangarHtml } from "../hangar/parseHangar";
import type { ParsedPledge } from "../hangar/parseHangar";
import { shipShares } from "./packShare";
import { referenceStandalonePrice } from "./referencePrices";
import { matchShip } from "./shipMatch";
import { emptyPersisted, loadPersisted, savePersisted } from "./storage";
import { importHangar } from "./transfer";
import type { HangarPledge } from "./types";
import { applyBillingCcus, applyBillingPrices, billingShouldContinue, dropStaleNotices, looseBillingKey, matchBillingPrice, parseBillingHtml, refreshSavedBuybacks, type BillingLine } from "./billing";
import { hangarRows } from "../hangar/hangarView";

const SECRETS = [
  "Avery Quinn",
  "742 Evergreen Terrace",
  "avery.quinn@example.com",
  "555-014-8831",
  "ORD-88421",
  "Visa ending 4242",
  "PayPal",
];

const BILLING_HTML = `
<ul class="orders-item">
  <li>
    <div class="basic-infos">
      <span class="status-C">Closed</span>
      <span class="payment-green">Paid</span>
      <time datetime="2024-01-15">January 15, 2024</time>
      <div class="address">Avery Quinn, 742 Evergreen Terrace</div>
      <span class="email">avery.quinn@example.com</span>
      <span class="phone">555-014-8831</span>
      <span class="order-id">ORD-88421</span>
      <span class="payment">Visa ending 4242</span>
      <span class="wallet">PayPal</span>
    </div>
    <div class="row pledge">
      <div class="amount">$0.00</div>
      <div class="more js-more">
        <table class="billing-summary">
          <thead><tr><th>Item</th><th>Price</th><th>Qty</th><th>Discount</th><th>Total</th></tr></thead>
          <tbody>
            <tr>
              <td>Standalone Ships - Cutlass Black</td>
              <td>$200.00</td>
              <td>1</td>
              <td>$0.00</td>
              <td>$200.00</td>
            </tr>
            <tr>
              <td>Pulse</td>
              <td>$150.00</td>
              <td>2</td>
              <td>$0.00</td>
              <td>$250.00</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </li>
  <li>
    <div class="basic-infos">
      <span class="status-C">Closed</span>
      <span class="payment-green">Paid</span>
      <time datetime="2025-06-01"></time>
      <span class="order-id">ORD-88421</span>
    </div>
    <div class="more js-more">
      <table class="billing-summary">
        <tr><td>Standalone Ships - Cutlass Black</td><td>$50.00</td><td>1</td><td>$0.00</td><td>$50.00</td></tr>
      </table>
    </div>
  </li>
  <li>
    <div class="basic-infos">
      <span class="status-O">Open</span>
      <span class="payment-red">Unpaid</span>
      <time datetime="2024-02-01"></time>
      <span>Avery Quinn</span>
    </div>
    <table class="billing-summary">
      <tr><td>Prospector</td><td>$999.00</td><td>1</td><td>$0.00</td><td>$999.00</td></tr>
    </table>
  </li>
</ul>`;

function absent(value: unknown): void {
  const encoded = JSON.stringify(value);
  for (const secret of SECRETS) expect(encoded, secret).not.toContain(secret);
}

const hull = (patch: Partial<HangarPledge>): HangarPledge => ({
  id: "bb",
  name: "Standalone Ships - Cutlass Black",
  shipId: "cutlass",
  shipName: "Cutlass Black",
  inBuyback: true,
  buybackEligible: true,
  upgraded: false,
  value: null,
  priceStatus: "unknown",
  reclaimAt: "2024-03-02",
  ...patch,
});

describe("billing history prices", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the title, unit price, and date, and drops every personal field", () => {
    const lines = parseBillingHtml(BILLING_HTML);
    expect(lines.map((line) => line.title)).toEqual([
      "Standalone Ships - Cutlass Black",
      "Pulse",
      "Standalone Ships - Cutlass Black",
    ]);
    expect(lines[0]).toEqual({ title: "Standalone Ships - Cutlass Black", unitPaid: 20000, orderedAt: "2024-01-15" });
    expect(lines[1]).toEqual({ title: "Pulse", unitPaid: 12500, orderedAt: "2024-01-15" });
    expect(lines.every((line) => Object.keys(line).sort().join() === "orderedAt,title,unitPaid")).toBe(true);
    expect(lines.some((line) => line.unitPaid === 0)).toBe(false);
    expect(lines.some((line) => line.title === "Prospector" || line.unitPaid === 99900)).toBe(false);
    absent(lines);
  });

  it("uses the latest paid order on or before the reclaim date, not the order amount", () => {
    const lines = parseBillingHtml(BILLING_HTML);
    const match = matchBillingPrice("Cutlass Black", lines, "2024-03-02");
    expect(match?.unitPaid).toBe(20000);
    expect(match?.orderedAt).toBe("2024-01-15");
    const later = matchBillingPrice("Cutlass Black", lines, null);
    expect(later?.unitPaid).toBe(5000);
    const priced = applyBillingPrices([hull({})], lines);
    expect(priced[0]).toMatchObject({ value: 20000, priceStatus: "known", priceNote: "Billing price", estimate: null });
    absent(priced);
    const payload = { status: "ok", pledges: priced, upgrades: [], warnings: [] as string[] };
    absent(payload);
    savePersisted({ ...emptyPersisted(), pledges: priced });
    const stored = localStorage.getItem("ladder.v1") ?? "";
    for (const secret of SECRETS) expect(stored, secret).not.toContain(secret);
    expect(stored).not.toContain("ORD-");
    expect(stored).toContain("Billing price");
  });

  it("splits an exact pack billing price across the hulls by retail value", () => {
    const lines: BillingLine[] = [
      { title: "Drake Loot and Scoot Deluxe Package", unitPaid: 12000, orderedAt: "2024-01-15" },
      { title: "Drake Loot and Scoot Deluxe Package", unitPaid: 90000, orderedAt: "2025-06-01" },
    ];
    const pack: ParsedPledge = {
      id: "pack",
      pledgeId: "pack",
      name: "Packs - Drake Loot and Scoot Deluxe Package",
      shipName: "",
      value: null,
      priceStatus: "unknown",
      unknownHulls: true,
      multiShip: true,
      hullCount: 2,
      buybackEligible: true,
      inBuyback: true,
      upgraded: false,
      insurance: null,
      giftable: false,
      warbond: false,
      reclaimAt: "2024-03-02",
    };
    const priced = applyBillingPrices([pack], lines);
    expect(priced[0]).toMatchObject({ value: 12000, priceNote: "Pack · Billing price", priceStatus: "known" });
    const imported = importHangar({ pledges: priced, upgrades: [] }, bundledCatalog.ships);
    expect(imported.pledges.length).toBeGreaterThan(1);
    expect(imported.pledges.every((item) => item.priceNote === "Pack · Billing price" && item.priceStatus === "known")).toBe(true);
    const shares = [...shipShares(imported.pledges, bundledCatalog.ships).values()].map((share) => share.value ?? 0);
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(12000);
    absent(imported);
  });

  it("leaves an unmatched buy-back on the store estimate and drops the old CCU notice", () => {
    const imported = importHangar(
      {
        pledges: [
          {
            id: "aurora",
            pledgeId: "aurora",
            name: "Aurora buy-back",
            shipName: "Aurora Mk I MR",
            value: null,
            priceStatus: "unknown",
            buybackEligible: true,
            inBuyback: true,
            upgraded: false,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
        upgrades: [
          {
            id: "up",
            name: "Upgrade - Aurora Mk I MR to 300i",
            fromShip: "Aurora Mk I MR",
            toShip: "300i",
            fromShipId: null,
            toShipId: null,
            value: null,
            buybackEligible: true,
            inBuyback: true,
            insurance: null,
            giftable: false,
            warbond: false,
          },
        ],
      },
      bundledCatalog.ships,
    );
    expect(imported.pledges[0]?.priceStatus).toBe("estimated");
    expect(imported.pledges[0]?.priceNote ?? null).toBeNull();
    expect(imported.warnings.some((warning) => /retail price difference|store estimate \(not your paid price\)/i.test(warning))).toBe(false);
    const stale = "2 buy-back CCUs use the current retail price difference as a store estimate (not your paid price).";
    expect(dropStaleNotices([stale, "1 pack lists several hulls without naming them (Example)."])).toEqual([
      "1 pack lists several hulls without naming them (Example).",
    ]);
    localStorage.setItem(
      "ladder.v1",
      JSON.stringify({ version: 1, custom: [], owned: [], pledges: [], notices: [stale] }),
    );
    expect(loadPersisted().notices).toEqual([]);
    expect(loadPersisted().includeBilling).toBe(true);
  });

  it("fills a saved buy-back that had no price and keeps a billing price", () => {
    const blank = refreshSavedBuybacks([hull({ id: "f8", name: "F8C Lightning", shipId: "", shipName: "F8C Lightning", reclaimAt: null })], []);
    expect(blank[0]).toMatchObject({ value: 30000, priceStatus: "estimated", priceNote: null });
    const billed = hull({ value: 20000, priceStatus: "known", priceNote: "Billing price" });
    expect(refreshSavedBuybacks([billed], [])[0]).toBe(billed);
  });

  it("matches plural billing titles to singular buy-backs, and keeps an undated line", () => {
    const lines = parseBillingHtml(`
      <ul class="orders-item"><li>
        <div class="basic-infos"><span class="status-C"></span><span class="payment-green"></span><span class="date">December 18th, 2019</span></div>
        <table class="billing-summary">
          <tr><td>Standalone Ships – Gladius</td><td>$90.00</td><td>1</td><td>$0.00</td><td>$90.00</td></tr>
          <tr><td>Packs - Talon Twin Pack - Warbond</td><td>$230.00</td><td>1</td><td>$0.00</td><td>$230.00</td></tr>
          <tr><td>Add-Ons - Decor</td><td>$5.00</td><td>1</td><td>$0.00</td><td>$5.00</td></tr>
        </table>
      </li></ul>`);
    expect(lines.find((line) => line.title.includes("Gladius"))?.orderedAt).toBe("2019-12-18");
    expect(matchBillingPrice("Standalone Ship - Gladius", lines, "2024-03-02")?.unitPaid).toBe(9000);
    expect(matchBillingPrice("Pack - Talon Twin Pack - Warbond", lines, null)?.unitPaid).toBe(23000);
    expect(matchBillingPrice("Add-On - Decor", lines, null)?.unitPaid).toBe(500);
    const undated: BillingLine[] = [{ title: "Standalone Ships - Gladius", unitPaid: 8000, orderedAt: null }];
    expect(matchBillingPrice("Standalone Ship - Gladius", undated, "2024-03-02")?.unitPaid).toBe(8000);
    const ambiguous: BillingLine[] = [
      { title: "Standalone Ships - Gladius - LTI", unitPaid: 9000, orderedAt: "2020-01-01" },
      { title: "Standalone Ships - Gladius - Warbond", unitPaid: 7000, orderedAt: "2020-02-01" },
    ];
    expect(matchBillingPrice("Standalone Ship - Gladius", ambiguous, null)).toBeNull();
    expect(looseBillingKey("Standalone Ships - Gladius - LTI")).toBe("gladius");
    expect(matchBillingPrice("Standalone Ship - Gladius", [ambiguous[0]!], null)?.unitPaid).toBe(9000);
  });

  it("prices a buy-back CCU from billing and keeps savings as CCU value minus paid", () => {
    const lines: BillingLine[] = [{ title: "Ship Upgrades - Aurora Mk I MR to 300i", unitPaid: 1500, orderedAt: "2024-01-15" }];
    const upgrades = applyBillingCcus(
      [
        {
          id: "up",
          name: "Upgrade - Aurora Mk I MR to 300i",
          fromShip: "Aurora Mk I MR",
          toShip: "300i",
          fromShipId: null,
          toShipId: null,
          value: null,
          priceStatus: "unknown" as const,
          buybackEligible: true,
          inBuyback: true,
          insurance: null,
          giftable: false,
          warbond: false,
          reclaimAt: "2024-03-02",
        },
      ],
      lines,
    );
    expect(upgrades[0]).toMatchObject({ value: 1500, priceStatus: "known", priceNote: "Billing price" });
    const imported = importHangar({ pledges: [], upgrades }, bundledCatalog.ships);
    expect(imported.owned[0]).toMatchObject({ paid: 1500, estimated: false, priceNote: "Billing price" });
    const row = hangarRows([], imported.owned, bundledCatalog.ships, { useRetailEstimates: true }).find((item) => item.kind === "ccu");
    const from = bundledCatalog.ships.find((ship) => ship.name === "Aurora Mk I MR");
    const to = bundledCatalog.ships.find((ship) => ship.name === "300i");
    expect(row?.value).toBe(1500);
    expect(row?.priceNote).toBe("Billing price");
    expect(row?.estimated).toBe(false);
    expect((row?.ccuValue ?? 0) - (row?.value ?? 0)).toBe((to?.price ?? 0) - (from?.price ?? 0) - 1500);
    absent(imported);
  });

  it("prices special-edition hulls from the catalog or the public retail table", () => {
    const names = [
      "Constellation Phoenix Emerald",
      "P-72 Archimedes Emerald",
      "Ursa Rover Fortuna",
      "Ursa Medivac",
      "Pulse",
      "Pulse LX",
      "F8C Lightning",
      "F7A Hornet Mk II",
      "Sabre Raven",
      "Mustang Omega",
      "ATLS",
      "MPUV Tractor",
    ];
    for (const name of names) {
      const ship = matchShip(name, bundledCatalog.ships);
      const price = ship && ship.price > 0 ? ship.price : referenceStandalonePrice(name);
      expect(price, name).toBeGreaterThan(0);
    }
    expect(bundledCatalog.ships.find((ship) => ship.name === "MPUV Tractor")?.price).toBe(4000);
    expect(billingShouldContinue({ priced: 0, orderRows: 0, pageSize: 100, hasNext: true })).toBe(false);
    expect(billingShouldContinue({ priced: 0, orderRows: 100, pageSize: 100, hasNext: true })).toBe(true);
    expect(billingShouldContinue({ priced: 6, orderRows: 6, pageSize: 100, hasNext: true })).toBe(false);
    expect(billingShouldContinue({ priced: 100, orderRows: 100, pageSize: 100, hasNext: false })).toBe(false);
    expect(billingShouldContinue({ priced: 100, orderRows: 100, pageSize: 100, hasNext: true })).toBe(true);
  });

  it("reads a reclaim date from a buy-back card", () => {
    const parsed = parseHangarHtml(`
      <ul class="pledges"><li><article class="pledge">
        <h1>Standalone Ships - Cutlass Black</h1>
        <dl><dt>Contained</dt><dd>Cutlass Black</dd><dt>Reclaim Date</dt><dd>March 2, 2024</dd></dl>
      </article></li></ul>`);
    expect(parsed.pledges[0]?.reclaimAt).toBe("2024-03-02");
    expect(parsed.pledges[0]?.shipName).toBe("Cutlass Black");
  });
});
