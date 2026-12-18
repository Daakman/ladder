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
  await expect(page.locator(".hero-counts")).toContainText(String(heavyHangar.pledgeCount));
  await expect(page.locator(".hero-counts")).toContainText(String(heavyHangar.upgradeCount));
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
  await page.locator("#chip-ccu-all").click();
  await page.locator("#chip-ccu-hangar").click();
  await page.locator("#toggle-ccu-buyback").click();
  await page.locator("#chip-ccu-unpriced").click();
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
  await page.locator("#save-chain").click();
  await page.locator("#save-chain-name").fill("Generic sample chain");
  await page.locator("#save-chain").click();
  await expect(page.locator("#save-confirmation")).toContainText("Generic sample chain");

  await page.locator("#plan-mode-joint").check();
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
  await page.getByRole("button", { name: "Open" }).first().click();
  await expect(page.locator("#view-builder")).toBeVisible();
  await expectClean(page, problems);
});
