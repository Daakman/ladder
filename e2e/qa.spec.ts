import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { heavyHangar } from "./fixtures/heavyHangar";

function isPhone(info: TestInfo): boolean {
  return info.project.name === "mobile";
}

function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/favicon/i.test(text)) return;
    problems.push(text);
  });
  page.on("pageerror", (error) => {
    problems.push(error.message);
  });
  return problems;
}

async function expectClean(page: Page, problems: string[]): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(overflow, "horizontal overflow").toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
}

async function openTab(page: Page, id: "dashboard" | "ships" | "ccus" | "builder" | "saved"): Promise<number> {
  return page.evaluate(async (view) => {
    const button = document.querySelector(`#nav-${view}`);
    const sectionId = `#view-${view}`;
    if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing nav ${view}`);
    const start = performance.now();
    button.click();
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    if (!document.querySelector(sectionId)) throw new Error(`Missing ${sectionId}`);
    return performance.now() - start;
  }, id);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function optionNamed(page: Page, name: string) {
  return page.locator('[role="option"]').filter({
    has: page.locator("strong", { hasText: new RegExp(`^${escapeRegex(name)}$`) }),
  });
}

async function reset(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/live-prices**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false }),
    }),
  );
  await reset(page);
});

test("empty dashboard, brand, and navigation stay clean", async ({ page }, info) => {
  const problems = watch(page);
  await reset(page);
  await expect(page.getByRole("button", { name: "Sync hangar" })).toBeVisible();
  await expect(page.locator("#include-billing")).toBeChecked();
  await expect(page.locator("#billing-privacy")).toContainText("order ids are discarded");
  await expect(page.locator("#hangar-json")).toBeVisible();
  await expect(page.locator(".data-drawer")).toHaveJSProperty("open", true);
  if (isPhone(info)) {
    await expect(page.locator(".mobile-brand")).toBeVisible();
    await expect(page.locator(".mobile-brand strong")).toHaveText("LADDER");
  } else {
    await expect(page.locator(".desktop-brand")).toBeVisible();
    await expect(page.locator(".desktop-brand strong")).toHaveText("LADDER");
  }
  await expectClean(page, problems);
  for (const view of ["ships", "ccus", "builder", "saved", "dashboard"] as const) {
    await page.locator(`#nav-${view}`).click();
    await expect(page.locator(`#view-${view}`)).toBeVisible();
    await expectClean(page, problems);
  }
});

test("heavy hangar covers dashboard, lists, chains, and a fast return", async ({ page }, info) => {
  const problems = watch(page);
  await reset(page);
  await page.locator("#hangar-json").fill(heavyHangar.json);
  await page.getByRole("button", { name: "Import paste" }).click();
  await expect(page.locator("#pledge-value")).not.toHaveText("$0");
  await expect(page.getByRole("heading", { name: "Savings potential" })).toBeVisible();
  await expect(page.locator("#count-active-ships")).toBeVisible();
  await expect(page.locator("#count-buyback-ships")).toBeVisible();
  await expect(page.locator("#count-active-ccus")).toBeVisible();
  await expect(page.locator("#count-buyback-ccus")).toBeVisible();
  const shipTotal =
    Number(await page.locator("#count-active-ships").innerText()) + Number(await page.locator("#count-buyback-ships").innerText());
  const ccuTotal =
    Number(await page.locator("#count-active-ccus").innerText()) + Number(await page.locator("#count-buyback-ccus").innerText());
  expect(shipTotal).toBe(heavyHangar.pledgeCount);
  expect(ccuTotal).toBe(heavyHangar.upgradeCount);
  await expect(page.locator("#hangar-json")).toBeHidden();
  await expectClean(page, problems);

  const times: Record<string, number> = {};
  for (const view of ["ships", "ccus", "builder", "saved", "dashboard"] as const) {
    times[view] = await openTab(page, view);
    await expect(page.locator(`#view-${view}`)).toBeVisible();
    await expectClean(page, problems);
  }
  console.log(`dashboard tab ${info.project.name}: ${times.dashboard.toFixed(1)} ms`);
  expect(times.dashboard).toBeLessThan(300);

  await openTab(page, "ships");
  await expect(page.locator("#ship-summary")).toContainText("Pledge cost");
  await expect(page.locator(".ship-row").first()).toBeVisible();
  await expect(page.locator(".ship-row").first().locator(".metric")).toHaveCount(3);
  if (isPhone(info)) await expect(page.locator(".ledger-head")).toBeHidden();
  else await expect(page.locator(".ledger-head")).toBeVisible();
  await expect(page.locator("#view-ships")).toContainText(heavyHangar.ltiName);
  await expectClean(page, problems);

  await openTab(page, "builder");
  const toggleElapsed = await page.evaluate(async () => {
    const click = (selector: string) => {
      const node = document.querySelector(selector);
      if (node instanceof HTMLElement) node.click();
    };
    const start = performance.now();
    click("#plan-mode-joint");
    click("#include-buybacks");
    click("#goal-total");
    click("#goal-new-money");
    click("#plan-mode-one");
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    return performance.now() - start;
  });
  expect(toggleElapsed).toBeLessThan(300);

  await openTab(page, "ccus");
  if (isPhone(info)) {
    const chipOverflow = await page.locator(".chips").evaluate((node) => node.scrollWidth <= node.clientWidth + 1);
    expect(chipOverflow, "CCU filter chips overflow").toBe(true);
  }
  await expect(page.locator("#chip-ccu-custom")).toHaveCount(0);
  await page.locator("#chip-ccu-all").click();
  await page.locator("#chip-ccu-hangar").click();
  await page.locator("#toggle-ccu-buyback").click();
  await page.locator(`#edit-price-${heavyHangar.unpricedId}`).click();
  const price = page.locator(`#paid-${heavyHangar.unpricedId}`);
  await expect(price).toBeVisible();
  await price.fill("25");
  await price.press("Tab");
  await page.reload();
  await openTab(page, "ccus");
  await page.locator("#toggle-ccu-buyback").click();
  const priced = page.locator(".ccu-row", { hasText: `${heavyHangar.unpricedFrom} → ${heavyHangar.unpricedTo}` });
  await expect(priced).toContainText("$25");
  await expectClean(page, problems);

  await openTab(page, "builder");
  await page.getByRole("combobox", { name: "Start" }).click();
  await optionNamed(page, "Best hangar ship").click();
  const target = page.getByRole("combobox", { name: "Target", exact: true });
  await target.click();
  await expect.poll(async () => page.getByRole("option").count()).toBeGreaterThanOrEqual(heavyHangar.catalogCount);
  await target.fill(heavyHangar.chainTarget);
  await optionNamed(page, heavyHangar.chainTarget).click();
  await expect(page.locator("#new-money")).toBeVisible();
  await expect(page.locator("#total-cost")).toBeVisible();
  await expect(page.locator("#total-savings")).toContainText("Total savings");
  const savingsNow = await page.locator("#total-savings").innerText();
  const costNow = await page.locator("#total-cost").innerText();
  expect(savingsNow.startsWith("Total savings")).toBe(true);
  expect(costNow.startsWith("$")).toBe(true);
  await page.locator("label", { has: page.locator("#goal-total") }).click();
  await expect(page.locator("#total-cost")).toBeVisible();
  await expect(page.locator("#total-savings")).toContainText("Total savings");
  await page.locator("label", { has: page.locator("#goal-new-money") }).click();
  const modeRadio = await page.locator("#plan-mode-one").evaluate((node) => node.getBoundingClientRect().width < 2);
  const goalRadio = await page.locator("#goal-new-money").evaluate((node) => node.getBoundingClientRect().width < 2);
  expect(modeRadio).toBe(true);
  expect(goalRadio).toBe(true);
  await page.locator(".cost-info summary").click();
  await expect(page.locator(".cost-info")).toHaveJSProperty("open", true);
  await page.locator(".cost-info").press("Escape");
  await expect(page.locator(".cost-info")).toHaveJSProperty("open", false);
  await expect(page.locator(".cost-info summary")).toBeFocused();
  await page.locator("#save-chain").click();
  await page.locator("#save-chain-name").fill("Generic sample chain");
  await page.locator("#save-chain").click();
  await expect(page.locator("#save-confirmation")).toContainText("Generic sample chain");
  await openTab(page, "ships");
  await openTab(page, "builder");
  await expect(page.locator("#save-confirmation")).toHaveCount(0);

  await page.locator("label", { has: page.locator("#plan-mode-joint") }).click();
  await page.locator("#add-joint-target").click();
  const fleetNames = ["Target 1", "Target 2"] as const;
  for (const [index, label] of fleetNames.entries()) {
    const box = page.getByRole("combobox", { name: label });
    await box.click();
    await box.fill(heavyHangar.fleetTargets[index]);
    await optionNamed(page, heavyHangar.fleetTargets[index]).click();
  }
  await expect(page.locator("#fleet-panel")).toBeVisible();
  await expectClean(page, problems);

  await openTab(page, "saved");
  await expect(page.locator("#saved-chains")).toContainText("Generic sample chain");
  await expect(page.locator("#saved-chains")).toContainText("New money");
  await expect(page.locator("#saved-chains")).toContainText("Total cost");
  await expect(page.locator("#saved-chains")).not.toContainText("New spend");
  await page.getByRole("button", { name: "Open" }).first().click();
  await expect(page.locator("#view-builder")).toBeVisible();
  await page.locator("#include-buybacks").check();
  await page.getByRole("combobox", { name: "Start" }).click();
  await optionNamed(page, heavyHangar.buybackShip).click();
  await page.locator("#include-buybacks").uncheck();
  await expect(page.locator("#start-switch-note")).toContainText("switched start ship to active hangar");
  await expect(page.getByRole("combobox", { name: "Start" })).toHaveValue("Best hangar ship");
  await expect(page.locator("#chain-panel")).not.toContainText("Buy-back · Buy-back");
  await expectClean(page, problems);
});

test("other routes stay on the current target after buy-backs turn off", async ({ page }) => {
  const problems = watch(page);
  await reset(page);
  await page.locator("#hangar-json").fill(
    JSON.stringify({
      pledges: [
        { id: "nox", ship: "Nox", name: "Nox", value: 4500 },
        { id: "galaxy", ship: "Galaxy", name: "Galaxy", value: 40000, inBuyback: true },
      ],
      upgrades: [],
    }),
  );
  await page.getByRole("button", { name: "Import paste" }).click();
  await openTab(page, "builder");
  await page.locator("#include-buybacks").check();
  const target = page.getByRole("combobox", { name: "Target", exact: true });
  await target.click();
  await target.fill("Paladin");
  await optionNamed(page, "Paladin").click();
  await expect(page.locator("#chain-panel .rung.target")).toContainText("Paladin");
  await target.click();
  await target.fill("Pioneer");
  await optionNamed(page, "Pioneer").click();
  await page.getByRole("combobox", { name: "Start" }).click();
  await optionNamed(page, "Galaxy").click();
  await expect(page.locator("#chain-panel .rung.start")).toContainText("Galaxy");
  await page.locator("#include-buybacks").uncheck();
  await expect(page.locator("#start-switch-note")).toContainText("switched start ship to active hangar");
  await expect(page.getByRole("combobox", { name: "Start" })).toHaveValue("Best hangar ship");
  await expect(page.locator("#chain-panel .rung.start")).toContainText("Nox");
  await expect(page.locator("#chain-panel .rung.target")).toContainText("Pioneer");
  await expect(page.locator("#chain-panel .rung .badge")).toHaveCount(0);
  const paths = await page.locator(".alts .route-path").allTextContents();
  for (const path of paths) {
    expect(path.startsWith("Nox")).toBe(true);
    expect(path.endsWith("Pioneer")).toBe(true);
    expect(path.startsWith("Galaxy")).toBe(false);
    expect(path.endsWith("Paladin")).toBe(false);
  }
  await expectClean(page, problems);
});

test("dropped CCU value stays out of the summary and clear stays above the nav", async ({ page }, info) => {
  const problems = watch(page);
  await reset(page);
  await page.locator("#hangar-json").fill(
    JSON.stringify({
      pledges: [{ ship: "Aurora Mk I MR", name: "Aurora", value: 3000, id: "hull" }],
      upgrades: [
        { from: "Aurora Mk I MR", to: "300i", paid: 1000, id: "kept" },
        { from: "Not A Real Hull", to: "Also Not Real", paid: 2500, id: "dropped" },
      ],
    }),
  );
  await page.getByRole("button", { name: "Import paste" }).click();
  await openTab(page, "ccus");
  await expect(page.locator("#ccu-import-notices")).toContainText("Not A Real Hull");
  await expect(page.locator("#view-ccus")).not.toContainText("Not A Real Hull →");
  await expect(page.locator("#ccu-summary")).toContainText("$10");
  await expect(page.locator("#ccu-summary")).not.toContainText("$25");
  await openTab(page, "dashboard");
  await page.locator(".data-drawer summary").click();
  await page.locator("#clear-hangar").click();
  await expect(page.locator("#cancel-clear-hangar")).toBeVisible();
  if (isPhone(info)) {
    const cancel = await page.locator("#cancel-clear-hangar").boundingBox();
    const nav = await page.locator("#app-nav").boundingBox();
    expect(cancel).not.toBeNull();
    expect(nav).not.toBeNull();
    if (cancel && nav) expect(cancel.y + cancel.height).toBeLessThanOrEqual(nav.y + 1);
  }
  await expectClean(page, problems);
});

test("buy-back estimates, $0 CCUs, and ship price edits stay consistent", async ({ page }) => {
  const problems = watch(page);
  await reset(page);
  await page.locator("#hangar-json").fill(
    JSON.stringify({
      pledges: [{ id: "aurora-bb", ship: "Aurora Mk I MR", name: "Aurora buy-back", value: null, priceStatus: "unknown", inBuyback: true }],
      upgrades: [
        { id: "up", from: "Aurora Mk I MR", to: "300i", inBuyback: true },
        { id: "down", from: "300i", to: "Aurora Mk I MR", inBuyback: true },
        { id: "wb", from: "Aurora Mk I MR", to: "300i", inBuyback: true, warbond: true, name: "Warbond Aurora to 300i" },
      ],
    }),
  );
  await page.getByRole("button", { name: "Import paste" }).click();
  await openTab(page, "ccus");
  await expect(page.locator("#use-store-estimates")).toHaveCount(0);
  await expect(page.locator("#ccu-buyback-note")).toContainText("billing price");
  await openTab(page, "ships");
  await page.locator("#ships-buyback-tab").click();
  const ship = page.locator(".ship-row", { hasText: "Aurora Mk I MR" });
  await expect(ship).toContainText("Store estimate");
  await ship.locator("#edit-price-aurora-bb").click();
  await page.locator("#paid-aurora-bb").fill("12");
  await page.locator("#paid-aurora-bb").press("Tab");
  await page.reload();
  await openTab(page, "ships");
  await page.locator("#ships-buyback-tab").click();
  await expect(page.locator(".ship-row", { hasText: "Aurora Mk I MR" })).toContainText("$12");
  await expect(page.locator(".ship-row", { hasText: "Aurora Mk I MR" })).not.toContainText("Store estimate");

  await openTab(page, "ccus");
  await page.locator("#toggle-ccu-buyback").click();
  const priced = page.locator(".ccu-row", { hasText: "Aurora Mk I MR → 300i" }).filter({ hasNotText: "Warbond" });
  const zero = page.locator(".ccu-row", { hasText: "300i → Aurora Mk I MR" });
  const warbond = page.locator(".ccu-row", { hasText: "Warbond" });
  await expect(priced).toContainText("Store estimate");
  await expect(priced).not.toContainText("Unknown");
  await expect(zero).toContainText("$0");
  await expect(warbond).toBeVisible();
  await expect(page.locator("#ccu-buyback-note")).toContainText("current retail price difference");
  await expect(page.locator("#ccu-estimate-notice")).toHaveCount(0);
  await expect(page.getByText(/use the current retail price difference as a store estimate/)).toHaveCount(0);
  const badge = await page.locator("#toggle-ccu-buyback").innerText();
  const rows = await page.locator(".ccu-row").count();
  expect(badge).toContain(String(rows));
  await page.locator("#chip-ccu-unpriced").click();
  await expect(page.locator(".ccu-row")).toHaveCount(0);
  await page.locator("#chip-ccu-unpriced").click();
  await expect(page.locator(".ccu-row")).toHaveCount(0);
  await page.locator("#toggle-ccu-buyback").click();
  await expect(warbond).toBeVisible();
  await expect(priced).toContainText("Store estimate");
  await expect(page.locator("#ccu-buyback-note")).toBeVisible();
  await expect(page.locator("#ccu-estimate-notice")).toHaveCount(0);
  await expectClean(page, problems);
});

test("a saved hangar drops the old buy-back notice and prices a blank hull", async ({ page }) => {
  const problems = watch(page);
  await page.evaluate(() => {
    localStorage.setItem(
      "ladder.v1",
      JSON.stringify({
        version: 1,
        custom: [],
        owned: [],
        pledges: [
          {
            id: "f8",
            name: "F8C Lightning",
            shipId: "",
            shipName: "F8C Lightning",
            inBuyback: true,
            buybackEligible: true,
            upgraded: false,
            value: null,
            priceStatus: "unknown",
          },
        ],
        notices: [
          "1 buy-back CCU uses the current retail price difference as a store estimate (not your paid price). Enter the price you paid on the row if you bought it for less.",
        ],
        useStoreEstimates: true,
        includeBilling: true,
      }),
    );
  });
  await page.reload();
  await expect(page.locator("#import-notices")).toHaveCount(0);
  await expect(page.getByText(/retail price difference as a store estimate/)).toHaveCount(0);
  await openTab(page, "ships");
  await page.locator("#ships-buyback-tab").click();
  const row = page.locator(".ship-row", { hasText: "F8C Lightning" });
  await expect(row).toContainText("Store estimate");
  await expect(row).toContainText("$300");
  await expectClean(page, problems);
});

test("billing prices show on the ships tab", async ({ page }) => {
  const problems = watch(page);
  await page.locator("#hangar-json").fill(
    JSON.stringify({
      pledges: [
        {
          id: "gladius",
          name: "Standalone Ship - Gladius",
          ship: "Gladius",
          value: 9000,
          priceStatus: "known",
          priceNote: "Billing price",
          inBuyback: true,
        },
        {
          id: "talon",
          name: "Packs - Talon Twin Pack - Warbond",
          ship: "2 ships",
          unknownHulls: true,
          value: 20000,
          priceStatus: "known",
          priceNote: "Pack · Billing price",
          inBuyback: true,
        },
      ],
      upgrades: [],
    }),
  );
  await page.getByRole("button", { name: "Import paste" }).click();
  await expect(page.locator("#import-notices")).toHaveCount(0);
  await openTab(page, "ships");
  await page.locator("#ships-buyback-tab").click();
  await expect(page.locator(".ship-row", { hasText: "Gladius" })).toContainText("Billing price");
  await expect(page.locator(".ship-row", { hasText: "Talon Shrike" })).toContainText("Pack · Billing price");
  await expectClean(page, problems);
});

test("clear hangar stays cleared after reload, and Enter saves a ship price", async ({ page }) => {
  const problems = watch(page);
  await page.locator("#hangar-json").fill(
    JSON.stringify({
      pledges: [{ id: "aurora-bb", ship: "Aurora Mk I MR", name: "Aurora buy-back", value: null, priceStatus: "unknown", inBuyback: true }],
      upgrades: [],
    }),
  );
  await page.getByRole("button", { name: "Import paste" }).click();
  await openTab(page, "ships");
  await page.locator("#ships-buyback-tab").click();
  const ship = page.locator(".ship-row", { hasText: "Aurora Mk I MR" });
  await ship.locator("#edit-price-aurora-bb").click();
  await page.locator("#paid-aurora-bb").fill("18");
  await page.locator("#paid-aurora-bb").press("Enter");
  await expect(ship).toContainText("$18");
  await ship.locator("#edit-price-aurora-bb").click();
  await page.locator("#paid-aurora-bb").fill("199");
  await page.locator("#paid-aurora-bb").press("Escape");
  await expect(page.locator("#paid-aurora-bb")).toHaveCount(0);
  await expect(ship).toContainText("$18");
  await expect(ship).not.toContainText("$199");
  await openTab(page, "dashboard");
  await page.locator(".data-drawer summary").click();
  await page.locator("#clear-hangar").click();
  await page.locator("#confirm-clear-hangar").click();
  await expect(page.locator("#pledge-value")).toContainText("$0");
  await page.reload();
  await expect(page.locator("#pledge-value")).toContainText("$0");
  await expect(page.locator("#count-active-ships")).toHaveText("0");
  await expectClean(page, problems);
});

test("saved chains can be searched, duplicated, copied, and deleted with confirm", async ({ page }) => {
  const problems = watch(page);
  await page.evaluate(() => {
    localStorage.setItem(
      "ladder.savedChains.v1",
      JSON.stringify({
        version: 1,
        chains: [
          {
            id: "one",
            name: "Aurora route",
            savedAt: "2026-01-02T00:00:00.000Z",
            mode: "one",
            startName: "Aurora Mk I MR",
            targetName: "300i",
            targetCount: 1,
            stepCount: 1,
            spend: 6000,
            cash: 3000,
            credit: 0,
            melt: 3000,
            newMoney: 3000,
            totalCost: 6000,
            savings: 1000,
            links: [
              {
                startName: "Aurora Mk I MR",
                targetName: "300i",
                steps: [{ fromName: "Aurora Mk I MR", toName: "300i", kind: "standard", label: "Standard", cost: 3000, buy: true }],
                total: 3000,
                melt: 3000,
                cash: 3000,
                credit: 0,
              },
            ],
            draft: { planMode: "one", startId: "4", startPledgeId: null, targetId: "7", optimizePledge: false, jointRows: [] },
          },
        ],
      }),
    );
  });
  await page.reload();
  await openTab(page, "saved");
  await expect(page.locator("#mini-ladder-one")).toContainText("Aurora Mk I MR → 300i");
  await expect(page.locator("#saved-one")).toContainText("Total cost");
  await expect(page.locator("#saved-one")).toContainText("Total savings");
  await expect(page.locator("#saved-one")).toContainText("New money");
  await page.locator("#saved-search").fill("no-such-route");
  await expect(page.locator("#saved-one")).toHaveCount(0);
  await page.locator("#saved-search").fill("Aurora");
  await page.locator("#saved-sort").selectOption("name");
  await page.locator("#duplicate-chain-one").click();
  await expect(page.locator(".saved-chain")).toHaveCount(2);
  await page.locator("#copy-chain-one").click();
  const copied = page.locator("#copy-chain-one");
  const fallback = page.locator("#copy-fallback-one");
  await expect.poll(async () => (await copied.innerText()) === "Copied" || (await fallback.count()) > 0).toBe(true);
  await page.locator("#delete-chain-one").click();
  await expect(page.locator("#confirm-delete-one")).toBeVisible();
  await page.locator("#cancel-delete-one").click();
  await expect(page.locator("#saved-one")).toBeVisible();
  await expectClean(page, problems);
});

test("ship and CCU rows show destination thumbnails and fall back cleanly", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.locator("#hangar-json").fill(
    JSON.stringify({
      pledges: [
        { id: "hull", ship: "Aurora Mk I MR", name: "Aurora", value: 3000 },
        { id: "melted", ship: "300i", name: "300i buy-back", value: 6000, inBuyback: true },
      ],
      upgrades: [{ id: "up", from: "Aurora Mk I MR", to: "300i", paid: 1000 }],
    }),
  );
  await page.getByRole("button", { name: "Import paste" }).click();
  await openTab(page, "ships");
  const shipThumb = page.locator("#view-ships .ship-row .ship-thumb").first();
  await expect(shipThumb).toBeVisible();
  await expect(page.locator("#view-ships .ship-row img").first()).toHaveAttribute("alt", "Aurora Mk I MR");
  await page.locator("#ships-buyback-tab").click();
  await expect(page.locator("#view-ships .ship-row img").first()).toHaveAttribute("alt", "300i");
  await openTab(page, "ccus");
  await expect(page.locator("#view-ccus .ccu-row img").first()).toHaveAttribute("alt", "300i");
  await page.locator("#group-ccu-from").click();
  await expect(page.locator("#view-ccus .ccu-row img").first()).toHaveAttribute("alt", "300i");

  await page.route("https://*.robertsspaceindustries.com/**", (route) => route.abort());
  await page.route("https://robertsspaceindustries.com/**", (route) => route.abort());
  await page.reload();
  await openTab(page, "ships");
  await expect(page.locator("#view-ships .ship-thumb-fallback").first()).toBeVisible();
  await expect(page.locator("#view-ships .ship-row img")).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(overflow, "horizontal overflow").toBe(true);
  expect(problems.filter((text) => !/favicon|robertsspaceindustries|Failed to load resource|net::ERR/i.test(text))).toEqual([]);
});

test("each view stays inside a 390px phone layout", async ({ page }, info) => {
  const problems = watch(page);
  if (!isPhone(info)) return;
  for (const view of ["dashboard", "ships", "ccus", "builder", "saved"] as const) {
    await openTab(page, view);
    await expectClean(page, problems);
  }
  await expect(page.locator(".mobile-brand strong")).toHaveText("LADDER");
  await openTab(page, "builder");
  await expect(page.locator(".builder-sticky")).toBeVisible();
});
