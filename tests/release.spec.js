const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const releaseDir = process.env.MARIMBA_RELEASE_DIR || path.resolve(__dirname, "..", "release");
const releaseUrl = pathToFileURL(path.resolve(releaseDir, "index.html")).href;
const saveKey = "marimba-thermopile.static-release.v1";
const pageErrors = new WeakMap();

async function clickCanvas(page, x, y) {
  const bounds = await page.locator("#scene").boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.click(bounds.x + x * bounds.width / 960, bounds.y + y * bounds.height / 500);
}

async function clickNode(page, nodeRailIndex, slotIndex) {
  const railWidth = (960 - 48 - 14 * 2) / 3;
  await clickCanvas(page, 24 + nodeRailIndex * (railWidth + 14) + railWidth / 2, slotIndex === 0 ? 188 : 303);
}

async function placeL1CoolingI(page) {
  await clickNode(page, 1, 1);
  await clickNode(page, 0, 1);
}

async function placeL1CoolingII(page) {
  await clickNode(page, 2, 0);
  await clickNode(page, 1, 1);
}

test.beforeEach(async ({ page }) => {
  pageErrors.set(page, []);
  page.on("pageerror", error => pageErrors.get(page).push(error.message));
  await page.goto(releaseUrl);
  await page.evaluate(key => localStorage.removeItem(key), saveKey);
  await page.reload();
});

test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page)).toEqual([]);
});

test("clean static release loads relative assets and fits desktop and mobile screens", async ({ page }) => {
  await expect(page.locator("#scene")).toBeVisible();
  await expect(page.locator("#stage-label")).toHaveText("Level 1 · Intro");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 heat");
  await expect(page.locator("#door-value")).toHaveText("1 / 2 powered");
  const assets = await page.evaluate(() => ({
    stylesheet: [...document.styleSheets].some(sheet => sheet.href && sheet.href.endsWith("/style.css")),
    script: [...document.scripts].some(script => script.src && script.src.endsWith("/game.js"))
  }));
  expect(assets).toEqual({ stylesheet: true, script: true });

  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const dimensions = await page.evaluate(() => ({
      documentHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight
    }));
    expect(dimensions.documentHeight).toBeLessThanOrEqual(dimensions.viewportHeight);
  }
});

test("canvas pointer and keyboard play both stages through collision and timing boundaries", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));

  await clickNode(page, 1, 1);
  await clickCanvas(page, 8, 303);
  await expect(page.locator("#status")).toContainText("Cooling I selected");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 heat");
  await page.keyboard.press("r");
  await expect(page.locator("#status")).toContainText("Level 1 restarted");

  await page.locator("#scene").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 heat");

  await placeL1CoolingII(page);
  await expect(page.locator("#next-button")).toBeVisible();
  await page.locator("#next-button").click();
  await expect(page.locator("#stage-label")).toHaveText("Level 2 · Advanced");
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "warning");

  await clickCanvas(page, 815, 303);
  await clickCanvas(page, 171, 303);
  await expect(page.locator("#status")).toContainText("Dampener warning");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 heat");

  await page.clock.runFor(2200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "active");
  await clickCanvas(page, 171, 303);
  await expect(page.locator("#status")).toContainText("Dampener active");

  await page.clock.runFor(3000);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await clickCanvas(page, 596, 303);
  await expect(page.locator("#status")).toContainText("identically charged");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 heat");

  await clickCanvas(page, 171, 303);
  await expect(page.locator("#collector-value")).toHaveText("8 / 12 heat");
  await page.clock.runFor(5200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await clickCanvas(page, 815, 188);
  await clickCanvas(page, 627, 303);
  await expect(page.locator("#stage-label")).toHaveText("Level 2 · Advanced");
  await expect(page.locator("#result-button")).toHaveText("Play again");
  await expect(page.locator("#status")).toContainText("Both stages cleared");
  await expect(page.locator("#collector-value")).toHaveText("12 / 12 heat");
});

test("failure is explained and three restart paths restore the expected opening state", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));
  await placeL1CoolingI(page);
  await placeL1CoolingII(page);
  await page.locator("#next-button").click();

  await page.locator("#retry-button").click();
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 heat");
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "warning");
  await page.locator("#retry-button").click();
  await page.locator("#retry-button").click();
  await page.clock.runFor(2199);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "warning");
  await page.clock.runFor(1);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "active");

  await page.locator("#check-button").click();
  await expect(page.locator("#result-button")).toHaveText("Retry level");
  await expect(page.locator("#status")).toContainText("Ember III remains on Rail D");
  await page.locator("#result-button").click();
  await expect(page.locator("#status")).toContainText("Level 2 restarted");
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "warning");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 heat");

  await page.locator("#retry-button").click();
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "warning");
  await page.clock.runFor(2200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "active");
  await page.clock.runFor(3000);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await clickCanvas(page, 815, 303);
  await clickCanvas(page, 171, 303);
  await page.clock.runFor(5200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await clickCanvas(page, 815, 188);
  await clickCanvas(page, 627, 303);
  await expect(page.locator("#result-button")).toHaveText("Play again");

  await page.locator("#result-button").click();
  await expect(page.locator("#stage-label")).toHaveText("Level 1 · Intro");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 heat");
  await expect(page.locator("#next-button")).toBeHidden();
  await page.keyboard.press("r");
  await expect(page.locator("#stage-label")).toHaveText("Level 1 · Intro");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 heat");
  await expect(page.locator("#result-button")).toBeHidden();
});