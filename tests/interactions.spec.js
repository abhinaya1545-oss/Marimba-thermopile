const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const gameUrl = pathToFileURL(path.resolve(__dirname, "..", "index.html")).href;
const openingLayout = [
  ["cooling-a", "B:1"],
  ["cooling-b", "C:0"],
  ["ember-a", "A:0"],
  ["ember-b", "B:0"]
];

async function spriteBounds(locator) {
  const bounds = await locator.boundingBox();
  expect(bounds, "interactive sprite should have visible bounds").not.toBeNull();
  return bounds;
}

async function clickAtSpriteCenter(page, locator) {
  const bounds = await spriteBounds(locator);
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

async function readLayout(page) {
  return page.locator(".node").evaluateAll(nodes =>
    nodes.map(node => [node.dataset.nodeId, node.dataset.position]).sort()
  );
}

async function railsHaveNoLikeCharges(page) {
  return page.locator(".rail").evaluateAll(rails =>
    rails.every(rail => {
      const charges = [...rail.querySelectorAll(".node")].map(node => node.dataset.charge);
      return new Set(charges).size === charges.length;
    })
  );
}

async function routeCoolingNode(page, nodeId, slotPosition) {
  await clickAtSpriteCenter(page, page.locator(`[data-node-id="${nodeId}"]`));
  await clickAtSpriteCenter(page, page.locator(`.slot[data-position="${slotPosition}"]`));
}

async function routeNodeWithKeyboard(page, nodeId, slotPosition) {
  await page.locator(`[data-node-id="${nodeId}"]`).focus();
  await page.keyboard.press("Enter");
  await page.locator(`.slot[data-position="${slotPosition}"]`).focus();
  await page.keyboard.press("Enter");
}

test.beforeEach(async ({ page }) => {
  await page.goto(gameUrl);
  await page.evaluate(() => localStorage.removeItem("marimba-thermopile.level1.v1"));
  await page.reload();
  await page.locator("#reset-button").click();
});

test("Level 1 HUD and board fit on one desktop and mobile screen", async ({ page }) => {
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "1");
  await expect(page.locator("#level-name")).toHaveText("Level 1 · Intro");
  expect(await readLayout(page)).toEqual(openingLayout);
  const checkpoint = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("marimba-thermopile.level1.v1"))
  );
  expect(checkpoint.constraints).toEqual({ moveOnlyDuringRecovery: false, movesPerRecovery: 1 });
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(scrollHeight).toBeLessThanOrEqual(viewport.height);
  }
});

test("valid contacts charge both rails and complete the doors", async ({ page }) => {
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "inactive");
  await expect(page.locator("#global-score")).toHaveText("+4");
  await expect(page.locator("#collector")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-charges-spent", "1");

  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator("#global-score")).toHaveText("+8");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-charges-spent", "2");
  await expect(page.locator("#door-value")).toHaveText("2 / 2 door charges spent");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");
  await expect(page.locator('.rail[data-position="A"]')).toHaveAttribute("data-feedback", "success");
  await expect(page.locator("#collector")).toHaveAttribute("data-feedback", "success");
  await expect(page.locator("#energy-effects .energy-trail")).toHaveCount(3);

  await routeCoolingNode(page, "cooling-b", "C:1");
  await expect(page.locator('[data-node-id="cooling-b"]')).toHaveAttribute("data-position", "C:1");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await routeCoolingNode(page, "cooling-b", "C:0");
  await expect(page.locator('[data-node-id="cooling-b"]')).toHaveAttribute("data-position", "C:0");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");

  await routeCoolingNode(page, "cooling-a", "B:1");
  await expect(page.locator("#door")).toHaveAttribute("data-charges-spent", "2");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator("#door")).toHaveAttribute("data-charges-spent", "2");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");

  await routeCoolingNode(page, "cooling-b", "B:1");
  await expect(page.locator('[data-node-id="cooling-b"]')).toHaveAttribute("data-position", "B:1");
  await expect(page.locator("#global-score")).toHaveText("+8");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#collector")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "completed");
  await expect(page.locator(".node[data-state='completed']")).toHaveCount(4);
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-a"]'));
  await expect(page.locator("#global-score")).toHaveText("+8");

  await clickAtSpriteCenter(page, page.locator("#reset-button"));
  await expect(page.locator("#status")).toContainText("no failure state");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#global-score")).toHaveText("+4");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  expect(await readLayout(page)).toEqual(openingLayout);
  await expect(page.locator(".node[data-state='idle']")).toHaveCount(4);

  await page.reload();

  await expect(page.locator("#save-status")).toHaveText("Resumed saved game");
  await expect(page.locator("#global-score")).toHaveText("+4");
  expect(await readLayout(page)).toEqual(openingLayout);
});

test("a near miss outside the target bounds does not move or credit a node", async ({ page }) => {
  const node = page.locator('[data-node-id="cooling-a"]');
  await clickAtSpriteCenter(page, node);

  const target = await spriteBounds(page.locator('.slot[data-position="A:1"]'));
  await page.mouse.click(target.x + target.width + 2, target.y + target.height / 2);

  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "B:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-state", "selected");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "inactive");
});

test("reduced motion keeps power feedback static and shows invalid actions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await routeCoolingNode(page, "ember-b", "A:1");
  await expect(page.locator('.slot[data-position="A:1"]')).toHaveAttribute("data-action", "invalid");
  await expect(page.locator('[data-node-id="ember-b"]')).toHaveAttribute("data-position", "B:0");
  await expect(page.locator("#energy-effects")).toBeEmpty();

  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator('.rail[data-position="A"]')).toHaveAttribute("data-feedback", "success");
  await expect(page.locator("#collector")).toHaveAttribute("data-feedback", "success");
  await expect(page.locator("#energy-effects")).toBeEmpty();
  await expect(page.locator("#door")).toHaveAttribute("data-charges-spent", "2");
});

test("Web Audio cues unlock after input and distinguish action, warning, and completion", async ({ page }) => {
  await page.addInitScript(() => {
    window.__audioFrequencies = [];
    if (!window.AudioContext) return;
    const createOscillator = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function (...args) {
      const oscillator = createOscillator.apply(this, args);
      const frequency = oscillator.frequency;
      const setValueAtTime = frequency.setValueAtTime.bind(frequency);
      frequency.setValueAtTime = (value, time) => {
        window.__audioFrequencies.push(value);
        return setValueAtTime(value, time);
      };
      return oscillator;
    };
  });
  await page.reload();
  expect(await page.evaluate(() => window.__audioFrequencies)).toEqual([]);

  await routeCoolingNode(page, "cooling-a", "A:1");
  expect(await page.evaluate(() => window.__audioFrequencies)).toEqual([660, 880]);
  await routeCoolingNode(page, "cooling-b", "B:1");
  expect(await page.evaluate(() => window.__audioFrequencies)).toEqual([660, 880, 523, 659, 784]);
  await clickAtSpriteCenter(page, page.locator("#next-button"));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__audioFrequencies)).toEqual([660, 880, 523, 659, 784, 220, 185]);
});

test("muted playthrough keeps valid, warning, and completion cues visible", async ({ page }) => {
  await page.addInitScript(() => {
    window.__startedAudioOscillators = 0;
    if (!window.AudioContext) return;
    const createOscillator = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function (...args) {
      const oscillator = createOscillator.apply(this, args);
      const start = oscillator.start.bind(oscillator);
      oscillator.start = (...startArgs) => {
        window.__startedAudioOscillators += 1;
        return start(...startArgs);
      };
      return oscillator;
    };
  });
  await page.reload();
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));
  await clickAtSpriteCenter(page, page.locator("#audio-toggle"));
  await expect(page.locator("#audio-toggle")).toHaveAttribute("data-muted", "true");

  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator("#status")).toHaveAttribute("data-cue", "valid");
  await routeCoolingNode(page, "cooling-b", "B:1");
  await expect(page.locator("#door")).toHaveAttribute("data-cue", "complete");
  await clickAtSpriteCenter(page, page.locator("#next-button"));
  await expect(page.locator("#rhythm")).toHaveAttribute("data-cue", "warning");

  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await routeCoolingNode(page, "cooling-c", "A:1");
  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await routeCoolingNode(page, "ember-c", "C:1");
  await expect(page.locator("#game-result")).toHaveAttribute("data-result", "victory");
  await expect(page.locator("#door")).toHaveAttribute("data-cue", "complete");
  await expect(page.locator("#audio-toggle")).toHaveAttribute("data-muted", "true");
  expect(await page.evaluate(() => window.__startedAudioOscillators)).toBe(0);
});

test("holding Enter cannot select or credit the same move twice", async ({ page }) => {
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-a"]'));
  await page.locator('.slot[data-position="A:1"]').focus();

  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");

  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");
});

test("R retries a changed layout and clears selection and progress", async ({ page }) => {
  await routeCoolingNode(page, "cooling-a", "A:1");
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-b"]'));

  await page.keyboard.press("r");

  await expect(page.locator("#status")).toContainText("no failure state");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#global-score")).toHaveText("+4");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator(".node[data-state='selected']")).toHaveCount(0);
  await expect(page.locator(".node[aria-pressed='true']")).toHaveCount(0);
  expect(await readLayout(page)).toEqual(openingLayout);
});

test("node positions, heat, and completed doors resume from the local checkpoint", async ({ page }) => {
  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator("#save-status")).toHaveText("Saved on this device");

  await page.reload();

  await expect(page.locator("#save-status")).toHaveText("Resumed saved game");
  await expect(page.locator("#status")).toContainText("node positions and heat progress are restored");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator(".node[aria-pressed='true']")).toHaveCount(0);
  await expect(page.locator("#global-score")).toHaveText("+8");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");

  await routeCoolingNode(page, "cooling-b", "B:1");
  await page.reload();

  await expect(page.locator("#save-status")).toHaveText("Resumed saved game");
  await expect(page.locator("#status")).toContainText("all 2 auxiliary doors remain powered");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#global-score")).toHaveText("+8");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "completed");
  await expect(page.locator(".node[data-state='completed']")).toHaveCount(4);
});

test("Level 2 warns, blocks during the dampener, and permits one recovery move", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));
  await expect(page.locator("#next-button")).toBeHidden();
  await routeCoolingNode(page, "cooling-a", "A:1");
  await routeCoolingNode(page, "cooling-b", "B:1");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#next-button")).toBeVisible();
  await page.locator("#next-button").focus();
  await page.keyboard.press("Enter");

  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await page.locator("#next-button").evaluate(button => button.click());
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await page.keyboard.press("r");
  await page.keyboard.press("r");
  await page.locator("#reset-button").click();
  await expect(page.locator("#level-name")).toHaveText("Level 2 · Advanced");
  await expect(page.locator("#pulse-button")).toHaveCount(0);
  await expect(page.locator("#next-button")).toBeHidden();
  await expect(page.locator(".node")).toHaveCount(6);
  await expect(page.locator(".rail")).toHaveCount(4);
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");
  await expect(page.locator("#phase-label")).toContainText("Warning");
  const levelTwoCheckpoint = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("marimba-thermopile.level1.v1"))
  );
  expect(levelTwoCheckpoint.constraints).toEqual({
    moveOnlyDuringRecovery: true,
    movesPerRecovery: 1,
    warningDurationMs: 2200,
    activeDurationMs: 3000,
    recoveryDurationMs: 1800
  });
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(scrollHeight).toBeLessThanOrEqual(viewport.height);
  }
  expect(await readLayout(page)).toEqual([
    ["cooling-a", "B:1"],
    ["cooling-b", "C:0"],
    ["cooling-c", "D:1"],
    ["ember-a", "A:0"],
    ["ember-b", "B:0"],
    ["ember-c", "D:0"]
  ]);
  expect(await railsHaveNoLikeCharges(page)).toBe(true);

  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-c"]'));
  await page.clock.runFor(2150);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");
  await expect(page.locator("#phase-label")).toContainText("Warning");
  expect(Number(await page.locator("#rhythm").getAttribute("data-remaining-ms"))).toBeLessThanOrEqual(100);
  expect(Number(await page.locator("#rhythm").getAttribute("data-remaining-ms"))).toBeGreaterThan(0);
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#status")).toContainText("Dampener warning");
  await expect(page.locator('.slot[data-position="A:1"]')).toHaveAttribute("data-action", "invalid");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "D:1");

  await page.clock.runFor(100);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "active");
  await expect(page.locator("#phase-label")).toContainText("Dampener active");
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#status")).toContainText("Hold position");
  await expect(page.locator('.slot[data-position="A:1"]')).toHaveAttribute("data-action", "invalid");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "D:1");

  await page.clock.runFor(2950);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await expect(page.locator("#phase-label")).toContainText("Recovery");

  await clickAtSpriteCenter(page, page.locator('[data-node-id="ember-c"]'));
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#status")).toContainText("already carries an identically charged node");
  await expect(page.locator('.slot[data-position="A:1"]')).toHaveAttribute("data-action", "invalid");
  await expect(page.locator('[data-node-id="ember-c"]')).toHaveAttribute("data-position", "D:0");

  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-c"]'));
  await page.clock.runFor(1600);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  expect(Number(await page.locator("#rhythm").getAttribute("data-remaining-ms"))).toBeLessThanOrEqual(200);
  expect(Number(await page.locator("#rhythm").getAttribute("data-remaining-ms"))).toBeGreaterThan(0);
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");
  await expect(page.locator("#collector-value")).toHaveText("8 / 12 reserve");
  expect(await railsHaveNoLikeCharges(page)).toBe(true);

  await page.reload();
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "A:1");

  await expect(page.locator("#collector-value")).toHaveText("8 / 12 reserve");
  await clickAtSpriteCenter(page, page.locator("#victory-check"));
  await expect(page.locator("#game-result")).toBeVisible();
  await expect(page.locator("#game-result")).toHaveAttribute("data-result", "loss");
  await expect(page.locator("#result-title")).toHaveText("Final clearance denied");
  await expect(page.locator("#result-reason")).toHaveText(
    "Ember III remains on Rail D; route every node onto a powered door rail."
  );
  await expect(page.locator("#game-result")).toHaveCount(1);
  await expect(page.locator("#result-retry")).toHaveText("Retry level");

  await page.keyboard.press("r");
  await expect(page.locator("#game-result")).toBeHidden();
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");
  await clickAtSpriteCenter(page, page.locator("#victory-check"));
  await expect(page.locator("#game-result")).toHaveAttribute("data-result", "loss");

  await clickAtSpriteCenter(page, page.locator("#result-retry"));
  await expect(page.locator("#game-result")).toBeHidden();
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");
  expect(await readLayout(page)).toEqual([
    ["cooling-a", "B:1"],
    ["cooling-b", "C:0"],
    ["cooling-c", "D:1"],
    ["ember-a", "A:0"],
    ["ember-b", "B:0"],
    ["ember-c", "D:0"]
  ]);
  const stagesAfterRetry = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("marimba-thermopile.level1.v1")).completedStages
  );
  expect(stagesAfterRetry).toEqual({ 1: true, 2: false });

  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-c"]'));
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");

  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await clickAtSpriteCenter(page, page.locator('[data-node-id="ember-c"]'));
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="C:1"]'));
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#collector-value")).toHaveText("12 / 12 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "completed");
  await expect(page.locator(".node[data-state='completed']")).toHaveCount(6);
  expect(await railsHaveNoLikeCharges(page)).toBe(true);
  await expect(page.locator("#game-result")).toBeVisible();
  await expect(page.locator("#game-result")).toHaveAttribute("data-result", "victory");
  await expect(page.locator("#result-title")).toHaveText("Final victory");
  await expect(page.locator("#result-reason")).toHaveText(
    "Both amphitheater stages are cleared and all five auxiliary doors are powered."
  );
  await expect(page.locator("#game-result")).toHaveCount(1);
  await expect(page.locator("#result-retry")).toHaveText("Play again");

  await page.reload();
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#game-result")).toBeVisible();
  await expect(page.locator("#game-result")).toHaveAttribute("data-result", "victory");
  await expect(page.locator("#game-result")).toHaveCount(1);

  await page.locator("#result-retry").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#game-result")).toBeHidden();
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "1");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#next-button")).toBeHidden();
  expect(await readLayout(page)).toEqual(openingLayout);
  const stagesAfterPlayAgain = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("marimba-thermopile.level1.v1")).completedStages
  );
  expect(stagesAfterPlayAgain).toEqual({ 1: false, 2: false });
});

test("both stages run in sequence with pointer and keyboard boundaries and three restarts", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T12:00:00") });
  await page.clock.pauseAt(new Date("2026-12-31T12:00:00"));

  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "inactive");
  await routeNodeWithKeyboard(page, "cooling-a", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");

  await routeCoolingNode(page, "cooling-b", "C:1");
  const cSlot = await spriteBounds(page.locator('.slot[data-position="C:1"]'));
  await page.mouse.click(cSlot.x + cSlot.width + 3, cSlot.y + cSlot.height / 2);
  await expect(page.locator('[data-node-id="cooling-b"]')).toHaveAttribute("data-position", "C:1");
  await page.keyboard.press("r");
  expect(await readLayout(page)).toEqual(openingLayout);
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "1");

  await routeCoolingNode(page, "cooling-a", "A:1");
  await routeCoolingNode(page, "cooling-b", "B:1");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#next-button")).toBeVisible();
  await page.locator("#next-button").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "warning");

  await routeNodeWithKeyboard(page, "cooling-c", "A:1");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "D:1");
  await expect(page.locator('.slot[data-position="A:1"]')).toHaveAttribute("data-action", "invalid");

  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await page.locator('.slot[data-position="A:1"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "A:1");

  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await routeNodeWithKeyboard(page, "ember-c", "C:1");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#collector-value")).toHaveText("12 / 12 reserve");

  await page.locator("#reset-button").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");

  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await routeNodeWithKeyboard(page, "cooling-c", "A:1");
  await page.clock.runFor(5200);
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "recovery");
  await routeNodeWithKeyboard(page, "ember-c", "C:1");
  await expect(page.locator("#game-result")).toHaveAttribute("data-result", "victory");

  await page.locator("#result-retry").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "1");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "idle");
  expect(await readLayout(page)).toEqual(openingLayout);

  await page.keyboard.press("r");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "1");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator(".node[aria-pressed='true']")).toHaveCount(0);
  await expect(page.locator("#game-result")).toBeHidden();
  expect(await railsHaveNoLikeCharges(page)).toBe(true);
});
