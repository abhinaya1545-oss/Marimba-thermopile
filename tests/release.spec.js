const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const releaseUrl = pathToFileURL(path.resolve(__dirname, "..", "release", "index.html")).href;
const saveKey = "marimba-thermopile.static-release.v1";

async function snapshot(page) {
  return page.evaluate(() => window.MarimbaThermopile.getSnapshot());
}

async function clickSceneObject(page, objectId) {
  const game = await snapshot(page);
  const target = game.objects.find(object => object.id === objectId);
  expect(target, `scene object ${objectId} should exist`).toBeTruthy();
  const canvas = await page.locator("#scene").boundingBox();
  expect(canvas).not.toBeNull();
  await page.mouse.click(
    canvas.x + (target.x + target.width / 2) * canvas.width / 960,
    canvas.y + (target.y + target.height / 2) * canvas.height / 500
  );
}

async function moveWithPointer(page, nodeId, targetRail, targetSlot) {
  await clickSceneObject(page, nodeId);
  await clickSceneObject(page, `${targetRail}:${targetSlot}`);
}

async function moveWithKeyboard(page, nodeId, targetRail, targetSlot) {
  const initial = await snapshot(page);
  const sourceIndex = initial.objects.findIndex(object => object.id === nodeId);
  expect(sourceIndex).toBeGreaterThanOrEqual(0);
  await page.locator("#scene").focus();
  const current = await snapshot(page);
  const sourceSteps = (sourceIndex - current.cursorIndex + current.objects.length) % current.objects.length;
  for (let step = 0; step < sourceSteps; step += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");

  const selected = await snapshot(page);
  const targetIndex = selected.objects.findIndex(object => object.kind === "slot"
    && object.rail === targetRail && object.slot === targetSlot);
  expect(targetIndex).toBeGreaterThanOrEqual(0);
  const targetSteps = (targetIndex - selected.cursorIndex + selected.objects.length) % selected.objects.length;
  for (let step = 0; step < targetSteps; step += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
}

test.beforeEach(async ({ page }) => {
  await page.goto(releaseUrl);
  await page.evaluate(key => localStorage.removeItem(key), saveKey);
  await page.reload();
});

test("static release loads only relative assets and starts Level 1 clean", async ({ page }) => {
  await expect(page).toHaveTitle("Marimba Thermopile — Static Release");
  await expect(page.locator("#scene")).toBeVisible();
  await expect(page.locator("#stage-name")).toHaveText("Level 1 · Intro");
  await expect(page.locator("#next-button")).toBeHidden();
  const assets = await page.locator("link[rel=stylesheet], script[src]").evaluateAll(elements =>
    elements.map(element => element.getAttribute("href") || element.getAttribute("src"))
  );
  expect(assets).toEqual(["./style.css", "./game.js"]);
  const game = await snapshot(page);
  expect(game.stage).toBe(1);
  expect(game.collected).toBe(4);
  expect(game.nodes).toHaveLength(4);
  expect(game.nodes.find(node => node.id === "ember-a")).toMatchObject({ rail: "A", slot: 0 });
  expect(game.nodes.find(node => node.id === "cooling-a")).toMatchObject({ rail: "B", slot: 1 });
});

test("Level 1 advances into a winnable Level 2 using mouse and keyboard", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));

  await moveWithPointer(page, "cooling-a", "A", 1);
  await expect(page.locator("#heat-value")).toHaveText("8 / 8");
  await moveWithKeyboard(page, "cooling-b", "B", 1);
  let game = await snapshot(page);
  expect(game.stageWon).toBe(true);
  expect(game.completedStages).toEqual({ 1: true, 2: false });
  await expect(page.locator("#next-button")).toBeVisible();

  await page.locator("#next-button").click();
  game = await snapshot(page);
  expect(game.stage).toBe(2);
  expect(game.phase).toBe("warning");
  expect(game.timerActive).toBe(true);
  expect(game.timerStarts).toBe(1);
  await page.locator("#next-button").evaluate(button => button.click());
  expect((await snapshot(page)).timerStarts).toBe(1);
  await expect(page.locator("#retry-button")).toBeVisible();

  await moveWithPointer(page, "ember-c", "A", 1);
  game = await snapshot(page);
  expect(game.nodes.find(node => node.id === "ember-c")).toMatchObject({ rail: "D", slot: 0 });
  await expect(page.locator("#status")).toContainText("Dampener warning");

  await page.clock.runFor(5200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await clickSceneObject(page, "A:1");
  game = await snapshot(page);
  expect(game.nodes.find(node => node.id === "ember-c")).toMatchObject({ rail: "D", slot: 0 });
  await expect(page.locator("#status")).toContainText("identically charged");
  await expect(page.locator("#scene")).toHaveAttribute("data-phase", "recovery");

  await moveWithPointer(page, "cooling-c", "A", 1);
  game = await snapshot(page);
  expect(game.nodes.find(node => node.id === "cooling-c")).toMatchObject({ rail: "A", slot: 1 });
  expect(game.timerStarts).toBe(1);

  await page.clock.runFor(5200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await moveWithKeyboard(page, "ember-c", "C", 1);
  game = await snapshot(page);
  expect(game.stageWon).toBe(true);
  expect(game.result).toBe("victory");
  expect(game.collected).toBe(12);
  expect(game.timerActive).toBe(false);
  await expect(page.locator("#result")).toHaveAttribute("data-result", "victory");
  await expect(page.locator("#play-again-button")).toBeVisible();
});

test("same-charge and pointer-boundary attempts fail without moving or scoring", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));
  await moveWithPointer(page, "cooling-a", "A", 1);
  await moveWithPointer(page, "cooling-b", "B", 1);
  await page.locator("#next-button").click();

  await page.clock.runFor(5200);
  await moveWithPointer(page, "ember-c", "A", 1);
  let game = await snapshot(page);
  expect(game.nodes.find(node => node.id === "ember-c").rail).toBe("D");
  expect(game.collected).toBe(4);

  const cooling = game.objects.find(object => object.id === "cooling-c");
  const bounds = await page.locator("#scene").boundingBox();
  await page.mouse.click(
    bounds.x + (cooling.x + cooling.width + 16) * bounds.width / 960,
    bounds.y + (cooling.y + cooling.height / 2) * bounds.height / 500
  );
  game = await snapshot(page);
  expect(game.selectedId).toBe("ember-c");
  expect(game.collected).toBe(4);

  await moveWithPointer(page, "cooling-c", "A", 1);
  await page.locator("#check-button").click();
  await expect(page.locator("#result")).toHaveAttribute("data-result", "loss");
  await expect(page.locator("#result-message")).toContainText("Ember III remains on staging Rail D");
  expect((await snapshot(page)).collected).toBe(8);
});

test("three restart paths reset state without duplicating the dampener loop", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));
  await moveWithPointer(page, "cooling-a", "A", 1);
  await moveWithPointer(page, "cooling-b", "B", 1);
  await page.locator("#next-button").click();
  expect((await snapshot(page)).timerStarts).toBe(1);

  await page.locator("#retry-button").click();
  let game = await snapshot(page);
  expect(game.stage).toBe(2);
  expect(game.timerActive).toBe(true);
  expect(game.timerStarts).toBe(2);
  expect(game.collected).toBe(4);

  await page.keyboard.press("r");
  game = await snapshot(page);
  expect(game.timerActive).toBe(true);
  expect(game.timerStarts).toBe(3);
  expect(game.phase).toBe("warning");

  await page.clock.runFor(5200);
  await moveWithPointer(page, "cooling-c", "A", 1);
  await page.clock.runFor(2200);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "active");
  await moveWithPointer(page, "ember-c", "C", 1);
  await expect(page.locator("#status")).toContainText("Acoustic dampener active");
  await page.clock.runFor(3000);
  await expect(page.locator("#phase-value")).toHaveAttribute("data-phase", "recovery");
  await clickSceneObject(page, "C:1");
  expect((await snapshot(page)).result).toBe("victory");

  await page.locator("#play-again-button").click();
  game = await snapshot(page);
  expect(game.stage).toBe(1);
  expect(game.stageWon).toBe(false);
  expect(game.result).toBe("none");
  expect(game.timerActive).toBe(false);
  expect(game.collected).toBe(4);
  expect(game.completedStages).toEqual({ 1: false, 2: false });
  expect(game.nodes.find(node => node.id === "cooling-a")).toMatchObject({ rail: "B", slot: 1 });
  await expect(page.locator("#scene")).toHaveAttribute("data-timer-starts", "3");
});
