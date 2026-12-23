import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importHangar } from "../src/domain/transfer";
import { hangarRows } from "../src/hangar/hangarView";
import { bundledCatalog } from "../src/bundledCatalog";
import {
  BILLING_LIST_URL,
  BUYBACK_LIST_URL,
  HANGAR_LIST_URL,
  MAX_PAGES,
  PAGE_GAP_MS,
  createSyncGate,
  isSignInUrl,
  pledgePageUrl,
  syncAllPledgePages,
  type FetchedPage,
  type PageFetch,
} from "./src/pledgePages";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hangarHtml = readFileSync(join(root, "fixtures/rsi-pledges-native.html"), "utf8");
const buybackHtml = readFileSync(join(root, "fixtures/rsi-buyback-native.html"), "utf8");
const extraShip = `
  <ul class="list-items"><li>
    <input class="js-pledge-id" type="hidden" value="777" />
    <input class="js-pledge-name" type="hidden" value="Standalone Ships - Mustang Alpha" />
    <div class="item"><div class="title">Mustang Alpha</div><div class="kind">Ship</div></div>
  </li></ul>`;

function page(url: string, html: string, status = 200): FetchedPage {
  return { ok: status >= 200 && status < 300, status, url, text: async () => html };
}

function scripted(pages: Record<string, FetchedPage>): { fetchPage: PageFetch; calls: string[]; gaps: number[] } {
  const calls: string[] = [];
  const gaps: number[] = [];
  const fetchPage: PageFetch = async (url) => {
    calls.push(url);
    const found = pages[url];
    if (!found) throw new Error(`Unexpected page ${url}`);
    return found;
  };
  return { fetchPage, calls, gaps };
}

describe("pledge page sync", () => {
  it("uses the native hangar and buy-back URLs", () => {
    expect(HANGAR_LIST_URL).toBe("https://robertsspaceindustries.com/account/pledges");
    expect(pledgePageUrl(HANGAR_LIST_URL, 9, null)).toBe("https://robertsspaceindustries.com/account/pledges?page=9");
    expect(pledgePageUrl(BUYBACK_LIST_URL, 1, 10)).toBe(
      "https://robertsspaceindustries.com/en/account/buy-back-pledges?page=1&pagesize=10",
    );
    expect(MAX_PAGES).toBeGreaterThanOrEqual(79);
  });

  it("pages the hangar and the separate buy-back list, then stops", async () => {
    const urls = {
      [pledgePageUrl(HANGAR_LIST_URL, 1, null)]: page(pledgePageUrl(HANGAR_LIST_URL, 1, null), hangarHtml),
      [pledgePageUrl(HANGAR_LIST_URL, 2, null)]: page(pledgePageUrl(HANGAR_LIST_URL, 2, null), extraShip),
      [pledgePageUrl(HANGAR_LIST_URL, 3, null)]: page(pledgePageUrl(HANGAR_LIST_URL, 3, null), "<ul class='list-items'></ul>"),
      [pledgePageUrl(BUYBACK_LIST_URL, 1, 10)]: page(pledgePageUrl(BUYBACK_LIST_URL, 1, 10), buybackHtml),
      [pledgePageUrl(BUYBACK_LIST_URL, 2, 10)]: page(pledgePageUrl(BUYBACK_LIST_URL, 2, 10), "<div></div>"),
    };
    const { fetchPage, calls, gaps } = scripted(urls);
    const result = await syncAllPledgePages(fetchPage, {
      includeBilling: false,
      delay: async (ms) => {
        gaps.push(ms);
      },
    });
    expect(result.status).toBe("ok");
    expect(result.outcome).toBe("warning");
    expect(result.pages.hangar).toEqual({ seen: 3, last: 4 });
    expect(result.pages.buyback).toEqual({ seen: 2, last: 3 });
    expect(calls.map((url) => new URL(url).pathname)).toEqual([
      "/account/pledges",
      "/account/pledges",
      "/account/pledges",
      "/en/account/buy-back-pledges",
      "/en/account/buy-back-pledges",
    ]);
    expect(calls.every((url) => !url.includes("/en/account/pledges"))).toBe(true);
    expect(calls.slice(0, 3).every((url) => !new URL(url).searchParams.has("pagesize"))).toBe(true);
    expect(gaps).toEqual([PAGE_GAP_MS, PAGE_GAP_MS, PAGE_GAP_MS, PAGE_GAP_MS]);
    expect(result.hangar.pledges.map((item) => item.shipName).sort()).toEqual(["Aurora Mk I MR", "Avenger Titan", "Mustang Alpha"]);
    expect(result.hangar.upgrades.map((item) => [item.fromShip, item.toShip])).toEqual([
      ["Aurora Mk I MR", "Avenger Titan"],
      ["Cutlass Black", "Freelancer"],
      ["Cutlass Black", "Freelancer"],
      ["Cutlass Black", "Freelancer"],
      ["Prospector", "Constellation Mk IV Taurus"],
      ["Avenger Titan", "Cutlass Black"],
    ]);
    expect(result.buyback.pledges.map((item) => item.shipName)).toContain("Prospector");
    expect(result.buyback.upgrades.map((item) => [item.fromShip, item.toShip, item.value])).toEqual([["Freelancer", "Prospector", null]]);
    expect(result.counts).toEqual({ ships: 3, ccus: 6, buybacks: 6 });
    expect(result.steps.some((step) => step.step === "fetch hangar page 1" && step.httpStatus === 200)).toBe(true);
  });

  it("keeps reading until the hangar pages run out, past the old 30 page cap", async () => {
    let reads = 0;
    const fetchPage: PageFetch = async (url) => {
      reads += 1;
      const parsed = new URL(url);
      const pageNumber = Number(parsed.searchParams.get("page"));
      if (parsed.pathname.endsWith("/buy-back-pledges")) return page(url, "<div></div>");
      const html =
        pageNumber <= 79
          ? `<ul class="list-items"><li><input class="js-pledge-id" type="hidden" value="p${pageNumber}" /><input class="js-pledge-name" type="hidden" value="Standalone Ships - Cutter" /><div class="item"><div class="kind">Ship</div><div class="title">Cutter</div></div></li></ul>`
          : `<ul class="list-items"></ul>`;
      return page(url, html);
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("ok");
    expect(result.counts.ships).toBe(79);
    expect(reads).toBe(81);
  });

  it("keeps going when page 1 is only paints and gear, then reads every pager page and the buy-backs", async () => {
    const paintPage = (current: number, last: number, body: string) => `
      <div class="pager clearfix"><div class="right">
        <a class="trans-02s trans-color${current === 1 ? " active" : ""}" href="/account/pledges?page=${current}">${current}</a>
        <a class="raquo btn" href="/account/pledges?page=${last}"></a>
      </div></div>
      <ul class="list-items">${body}</ul>`;
    const paint = `
      <li>
        <input class="js-pledge-id" type="hidden" value="paint-1" />
        <input class="js-pledge-name" type="hidden" value="Paints - Cutter - Noble Paint" />
        <div class="item"><div class="title">Cutter - Noble Paint</div><div class="kind">Skin</div></div>
      </li>
      <li>
        <input class="js-pledge-id" type="hidden" value="gear-1" />
        <input class="js-pledge-name" type="hidden" value="Add-Ons - Kruger Wolf - Flight Blades Kit" />
        <div class="item"><div class="title">Flight Blades</div><div class="kind">Component</div></div>
      </li>`;
    const ship = (id: string, name: string) => `
      <li>
        <input class="js-pledge-id" type="hidden" value="${id}" />
        <input class="js-pledge-name" type="hidden" value="Standalone Ships - ${name}" />
        <div class="item"><div class="title">${name}</div><div class="kind">Ship</div></div>
      </li>`;
    const ccu = `
      <li>
        <input class="js-pledge-id" type="hidden" value="ccu-1" />
        <input class="js-pledge-name" type="hidden" value="Upgrade - RAFT to Vulcan Standard Edition" />
        <input class="js-pledge-value" type="hidden" value="$10.00 USD" />
        <input class="js-upgrade-data" type="hidden" value='{"match_items":[{"name":"RAFT"}],"target_items":[{"name":"Vulcan"}]}' />
      </li>`;
    const urls: Record<string, FetchedPage> = {};
    for (const number of [1, 2, 3]) {
      const body = number === 1 ? paint : number === 2 ? `${ship("s2", "Cutter")}${ccu}` : ship("s3", "Corsair");
      const address = pledgePageUrl(HANGAR_LIST_URL, number, null);
      urls[address] = page(address, paintPage(number, 3, body));
    }
    const buyback = (number: number) => {
      const address = pledgePageUrl(BUYBACK_LIST_URL, number, 10);
      const row =
        number === 1
          ? `<ul class="pledges"><li><article class="pledge"><h1>Standalone Ships - Nomad - 10 Year</h1><a href="/en/pledge/buyback/900"></a></article></li></ul><div class="pager"><a class="raquo btn" href="/en/account/buy-back-pledges?page=2&amp;pagesize=10"></a></div>`
          : `<ul class="pledges"></ul><div class="pager"><a class="raquo btn" href="/en/account/buy-back-pledges?page=2&amp;pagesize=10"></a></div>`;
      urls[address] = page(address, row);
    };
    buyback(1);
    buyback(2);
    const { fetchPage, calls } = scripted(urls);
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("ok");
    expect(result.outcome).toBe("ok");
    expect(calls).toEqual([
      pledgePageUrl(HANGAR_LIST_URL, 1, null),
      pledgePageUrl(HANGAR_LIST_URL, 2, null),
      pledgePageUrl(HANGAR_LIST_URL, 3, null),
      pledgePageUrl(BUYBACK_LIST_URL, 1, 10),
      pledgePageUrl(BUYBACK_LIST_URL, 2, 10),
    ]);
    expect(result.hangar.pledges.map((item) => item.shipName)).toEqual(["Cutter", "Corsair"]);
    expect(result.hangar.upgrades.map((item) => [item.fromShip, item.toShip])).toEqual([["RAFT", "Vulcan"]]);
    expect(result.buyback.pledges.map((item) => item.shipName)).toEqual(["Nomad"]);
    expect(result.pages).toEqual({ hangar: { seen: 3, last: 3 }, buyback: { seen: 2, last: 2 } });
    expect(result.steps.some((step) => step.step === "hangar pages" && step.outcome === "seen 3 of 3")).toBe(true);
  });

  it("warns with every CCU endpoint that is still not in the catalog", async () => {
    const hangar = `
      <div class="pager"><a class="raquo" href="/account/pledges?page=1"></a></div>
      <ul class="list-items">
        <li>
          <input class="js-pledge-id" type="hidden" value="9" />
          <input class="js-pledge-name" type="hidden" value="Upgrade - Not A Real Ship to Also Missing" />
          <input class="js-pledge-value" type="hidden" value="$5.00 USD" />
        </li>
      </ul>`;
    const buyback = `<div class="pager"><a class="raquo" href="/en/account/buy-back-pledges?page=1&pagesize=10"></a></div><ul class="pledges"></ul>`;
    const hangarUrl = pledgePageUrl(HANGAR_LIST_URL, 1, null);
    const buybackUrl = pledgePageUrl(BUYBACK_LIST_URL, 1, 10);
    const { fetchPage } = scripted({
      [hangarUrl]: page(hangarUrl, hangar),
      [buybackUrl]: page(buybackUrl, buyback),
    });
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.outcome).toBe("warning");
    expect(result.warnings.some((warning) => warning.includes("2 CCU endpoints are not in the catalog"))).toBe(true);
    expect(result.message).toContain("Not A Real Ship");
    expect(result.message).toContain("Also Missing");
    expect(result.hangar.upgrades[0]).toMatchObject({ fromShipId: null, toShipId: null, shipIdSource: "unresolved" });
  });

  it("warns when a raw-empty page stops the read before the pager's last page", async () => {
    const first = pledgePageUrl(HANGAR_LIST_URL, 1, null);
    const second = pledgePageUrl(HANGAR_LIST_URL, 2, null);
    const pager = `<div class="pager"><a class="raquo btn" href="/account/pledges?page=4"></a></div>`;
    const { fetchPage, calls } = scripted({
      [first]: page(first, `${pager}<ul class="list-items"><li><input class="js-pledge-id" value="paint" /><input class="js-pledge-name" value="Paints - Sample" /></li></ul>`),
      [second]: page(second, `${pager}<ul class="list-items"></ul>`),
      [pledgePageUrl(BUYBACK_LIST_URL, 1, 10)]: page(
        pledgePageUrl(BUYBACK_LIST_URL, 1, 10),
        `<div class="pager"><a class="raquo btn" href="/en/account/buy-back-pledges?page=1&pagesize=10"></a></div><ul class="pledges"></ul>`,
      ),
    });
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.outcome).toBe("warning");
    expect(result.pages.hangar).toEqual({ seen: 2, last: 4 });
    expect(calls).not.toContain(pledgePageUrl(HANGAR_LIST_URL, 3, null));
    expect(calls).toContain(pledgePageUrl(BUYBACK_LIST_URL, 1, 10));
    expect(result.warnings.some((warning) => warning.includes("0 pledges"))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes("seen 2 of 4"))).toBe(true);
  });

  it("records the requested hangar URL when RSI redirects it to /en/", async () => {
    const request = pledgePageUrl(HANGAR_LIST_URL, 1, null);
    const fetchPage: PageFetch = async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/buy-back-pledges")) {
        return page(url, `<ul class="pledges"></ul><div class="pager"><a class="raquo btn" href="/en/account/buy-back-pledges?page=1&pagesize=10"></a></div>`);
      }
      return {
        ok: true,
        status: 200,
        url: "https://robertsspaceindustries.com/en/account/pledges?page=1",
        text: async () =>
          `<div class="pager"><a class="raquo btn" href="/account/pledges?page=1"></a></div><ul class="list-items"><li><input class="js-pledge-id" value="1" /><input class="js-pledge-name" value="Standalone Ships - Cutter" /><div class="item"><div class="kind">Ship</div><div class="title">Cutter</div></div></li></ul>`,
      };
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.steps.find((step) => step.step === "fetch hangar page 1")?.url).toBe(request);
    expect(result.hangar.pledges.map((item) => item.shipName)).toEqual(["Cutter"]);
  });

  it("treats an RSI sign-in redirect as signed out and does not keep reading", async () => {
    const calls: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      return page("https://robertsspaceindustries.com/connect?jumpto=%2Faccount%2Fpledges", "<html>Sign in</html>");
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("signed-out");
    expect(calls).toEqual([pledgePageUrl(HANGAR_LIST_URL, 1, null)]);
    expect(isSignInUrl(calls[0] ?? "")).toBe(false);
    expect(result.steps[0]).toMatchObject({ httpStatus: 200, outcome: "ok" });
  });

  it("treats a sign-in form on the hangar URL as signed out", async () => {
    const calls: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      return page(url, `<html><body><h1>Sign in</h1><form action="/connect"><input type="password" /></form></body></html>`);
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("signed-out");
    expect(calls).toHaveLength(1);
  });

  it("reports a gateway page as a parse failure and does not call it an empty hangar", async () => {
    const calls: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      return page(url, `<html><head><title>502 Bad Gateway</title></head><body><h1>Bad Gateway</h1></body></html>`);
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("unreadable");
    expect(result.message).toMatch(/parse failure/);
    expect(result.message).toMatch(/hangar page 1/);
    expect(calls.map((url) => new URL(url).pathname)).toEqual(["/account/pledges", "/en/account/buy-back-pledges"]);
  });

  it("reports an HTTP status separately from a parse failure", async () => {
    const fetchPage: PageFetch = async (url) => page(url, "", 503);
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("failed");
    expect(result.message).toMatch(/HTTP 503/);
    expect(result.message).toMatch(/hangar page 1/);
    expect(result.steps.some((step) => step.httpStatus === 503 && step.outcome === "http")).toBe(true);
  });

  it("reports a network failure with the step and URL", async () => {
    const fetchPage: PageFetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(result.status).toBe("failed");
    expect(result.message).toMatch(/Network error/);
    expect(result.message).toContain(pledgePageUrl(HANGAR_LIST_URL, 1, null));
    expect(result.steps[0]).toMatchObject({ step: "fetch hangar page 1", httpStatus: null, outcome: "network" });
  });

  it("runs one sync when two callers ask together", async () => {
    let reads = 0;
    const fetchPage: PageFetch = async (url) => {
      reads += 1;
      const path = new URL(url).pathname;
      const html = path.endsWith("/pledges") ? extraShip : "<div></div>";
      const pageNumber = new URL(url).searchParams.get("page");
      if (pageNumber !== "1") return page(url, "<div></div>");
      return page(url, html);
    };
    const once = createSyncGate(() => syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false }));
    const [first, second] = await Promise.all([once(), once()]);
    expect(first).toBe(second);
    expect(reads).toBe(3);
  });

  it("reports the page it is reading and stops when cancelled", async () => {
    const controller = new AbortController();
    const seen: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      const path = new URL(url).pathname;
      return page(url, path.endsWith("/pledges") ? hangarHtml : buybackHtml);
    };
    const result = await syncAllPledgePages(fetchPage, {
      includeBilling: false,
      delay: async () => undefined,
      signal: controller.signal,
      onProgress: (progress) => {
        seen.push(`${progress.section} ${progress.page}`);
        controller.abort();
      },
    });
    expect(result.status).toBe("cancelled");
    expect(result.message).toBe("Sync cancelled.");
    expect(seen[0]).toBe("hangar 1");
    expect(result.counts).toEqual({ ships: 0, ccus: 0, buybacks: 0 });
  });
});

const SECRETS = ["Avery Quinn", "742 Evergreen Terrace", "avery.quinn@example.com", "555-014-8831", "ORD-88421", "Visa ending 4242", "PayPal"];

const privateBilling = `
<ul class="orders-item"><li>
  <div class="basic-infos">
    <span class="status-C">Closed</span>
    <span class="payment-green">Paid</span>
    <time datetime="2024-01-15"></time>
    <div>Avery Quinn</div>
    <div>742 Evergreen Terrace</div>
    <div>avery.quinn@example.com</div>
    <div>555-014-8831</div>
    <div>ORD-88421</div>
    <div>Visa ending 4242</div>
    <div>PayPal</div>
  </div>
  <div class="amount">$0.00</div>
  <div class="more js-more"><table class="billing-summary">
    <tr><td>Standalone Ships - Cutlass Black</td><td>$200.00</td><td>1</td><td>$0.00</td><td>$200.00</td></tr>
  </table></div>
</li></ul>`;

describe("billing sync privacy", () => {
  it("prices the buy-back from the line total and leaves personal data out of the payload", async () => {
    const calls: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      const parsed = new URL(url);
      if (parsed.searchParams.get("page") !== "1") return page(url, "<div></div>");
      if (parsed.pathname.endsWith("/billing")) return page(url, privateBilling);
      if (parsed.pathname.endsWith("/buy-back-pledges")) {
        return page(
          url,
          `<ul class="pledges"><li><article class="pledge"><h1>Standalone Ships - Cutlass Black</h1><dl><dt>Contained</dt><dd>Cutlass Black</dd><dt>Reclaim Date</dt><dd>March 2, 2024</dd></dl></article></li></ul>`,
        );
      }
      return page(url, `<ul class="list-items"></ul>`);
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined });
    expect(result.status).toBe("ok");
    const cutlass = result.buyback.pledges.find((item) => item.shipName === "Cutlass Black");
    expect(cutlass).toMatchObject({ value: 20000, priceStatus: "known", priceNote: "Billing price" });
    expect(calls.some((url) => url.startsWith(BILLING_LIST_URL) && url.includes("pagesize=100"))).toBe(true);
    const encoded = JSON.stringify(result);
    for (const secret of SECRETS) expect(encoded, secret).not.toContain(secret);
    expect(encoded).not.toContain("$0.00");
    expect(result.warnings.join(" ")).not.toMatch(/Avery|Evergreen|ORD-|PayPal|Visa/);
  });

  it("keeps paging when a full billing page has no paid lines", async () => {
    const calls: string[] = [];
    const unpaid = `<li><div class="basic-infos"><span class="status-O"></span><span class="payment-red"></span></div><table class="billing-summary"><tr><td>Standalone Ships - Gladius</td><td>$90.00</td><td>1</td><td>$0.00</td><td>$90.00</td></tr></table></li>`;
    const pageOne = `<ul class="orders-item">${Array.from({ length: 100 }, () => unpaid).join("")}</ul><a class="raquo btn" href="/en/account/billing?page=2&amp;pagesize=100"></a>`;
    const pageTwo = `<ul class="orders-item"><li><div class="basic-infos"><span class="status-C"></span><span class="payment-green"></span><time datetime="2024-01-15"></time></div><table class="billing-summary"><tr><td>Standalone Ships - Gladius</td><td>$90.00</td><td>1</td><td>$0.00</td><td>$90.00</td></tr></table></li></ul>`;
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/billing")) return page(url, parsed.searchParams.get("page") === "1" ? pageOne : pageTwo);
      if (parsed.pathname.endsWith("/buy-back-pledges") && parsed.searchParams.get("page") === "1") {
        return page(url, `<ul class="pledges"><li><article class="pledge"><h1>Standalone Ship - Gladius</h1><dl><dt>Contained</dt><dd>Gladius</dd></dl></article></li></ul>`);
      }
      return page(url, `<ul class="list-items"></ul>`);
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined });
    expect(calls.filter((url) => url.includes("/billing")).length).toBeGreaterThanOrEqual(2);
    expect(result.buyback.pledges.find((item) => item.shipName === "Gladius")).toMatchObject({ value: 9000, priceNote: "Billing price" });
  });

  it("skips billing when the reader turns it off", async () => {
    const calls: string[] = [];
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      return page(url, `<ul class="list-items"></ul>`);
    };
    await syncAllPledgePages(fetchPage, { delay: async () => undefined, includeBilling: false });
    expect(calls.some((url) => url.includes("/billing"))).toBe(false);
  });

  it("stops on the first empty billing page and prices singular buy-back titles", async () => {
    const calls: string[] = [];
    const row = (title: string) =>
      `<li><div class="basic-infos"><span class="status-C"></span><span class="payment-green"></span><time datetime="2024-01-15"></time></div><table class="billing-summary"><tr><td>${title}</td><td>$90.00</td><td>1</td><td>$0.00</td><td>$90.00</td></tr></table></li>`;
    const full = `<ul class="orders-item">${row("Packs - Talon Twin Pack - Warbond")}${Array.from({ length: 99 }, () => row("Standalone Ships - Gladius")).join("")}</ul><a class="raquo btn" href="/en/account/billing?page=2&amp;pagesize=100"></a>`;
    const empty = `<ul class="orders-item"><li><div>Avery Quinn ORD-88421</div></li></ul><a class="raquo btn" href="/en/account/billing?page=8&amp;pagesize=100"></a>`;
    const buyback = `<ul class="pledges">
      <li><article class="pledge"><h1>Standalone Ship - Gladius</h1><dl><dt>Contained</dt><dd>Gladius</dd><dt>Reclaim Date</dt><dd>March 2, 2024</dd></dl></article></li>
      <li><article class="pledge"><h1>Packs - Talon Twin Pack - Warbond</h1><dl><dt>Contained</dt><dd>2 ships</dd><dt>Reclaim Date</dt><dd>March 2, 2024</dd></dl></article></li>
    </ul>`;
    const fetchPage: PageFetch = async (url) => {
      calls.push(url);
      const parsed = new URL(url);
      const pageNumber = parsed.searchParams.get("page");
      if (parsed.pathname.endsWith("/billing")) return page(url, pageNumber === "1" ? full : empty);
      if (parsed.pathname.endsWith("/buy-back-pledges")) return page(url, pageNumber === "1" ? buyback : "<div></div>");
      return page(url, `<ul class="list-items"></ul>`);
    };
    const result = await syncAllPledgePages(fetchPage, { delay: async () => undefined });
    expect(calls.filter((url) => url.includes("/billing"))).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain("Avery");
    expect(JSON.stringify(result)).not.toContain("ORD-88421");
    const gladius = result.buyback.pledges.find((item) => item.shipName === "Gladius");
    const pack = result.buyback.pledges.find((item) => /Talon Twin Pack/i.test(item.name));
    expect(gladius).toMatchObject({ value: 9000, priceStatus: "known", priceNote: "Billing price" });
    expect(pack).toMatchObject({ value: 9000, priceStatus: "known", priceNote: "Pack · Billing price" });
    const imported = importHangar(result.buyback, bundledCatalog.ships);
    const rows = hangarRows(imported.pledges, [], bundledCatalog.ships);
    expect(rows.find((item) => item.name === "Gladius")?.priceNote).toBe("Billing price");
    expect(rows.filter((item) => item.priceNote === "Pack · Billing price").length).toBeGreaterThan(1);
  });
});
