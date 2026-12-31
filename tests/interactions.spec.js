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
  expect(checkpoint.constraints).toEqual({ moveOnlyOnOffBeat: false, movesPerOffBeat: 1 });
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

  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator("#global-score")).toHaveText("+4");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");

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

test("holding Enter cannot select or credit the same move twice", async ({ page }) => {
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-a"]'));
  await page.locator('.slot[data-position="A:1"]').focus();

  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");

  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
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
  await expect(page.locator("#global-score")).toHaveText("+4");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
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

test("Level 2 unlocks after the unchanged Level 1 win and routes on safe pulse windows", async ({ page }) => {
  await expect(page.locator("#next-button")).toBeHidden();
  await routeCoolingNode(page, "cooling-a", "A:1");
  await routeCoolingNode(page, "cooling-b", "B:1");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#next-button")).toBeVisible();
  await clickAtSpriteCenter(page, page.locator("#next-button"));

  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#level-name")).toHaveText("Level 2 · Advanced");
  await expect(page.locator("#pulse-button")).toBeVisible();
  await expect(page.locator("#next-button")).toBeHidden();
  await expect(page.locator(".node")).toHaveCount(6);
  await expect(page.locator(".rail")).toHaveCount(4);
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");
  const levelTwoCheckpoint = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("marimba-thermopile.level1.v1"))
  );
  expect(levelTwoCheckpoint.constraints).toEqual({ moveOnlyOnOffBeat: true, movesPerOffBeat: 1 });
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

  await clickAtSpriteCenter(page, page.locator('[data-node-id="ember-c"]'));
  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#status")).toContainText("already carries an identically charged node");
  await expect(page.locator('[data-node-id="ember-c"]')).toHaveAttribute("data-position", "D:0");

  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-c"]'));
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#status")).toContainText("Wait for the off-beat");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "D:1");

  await page.locator("#pulse-button").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "dampener");
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator("#status")).toContainText("Acoustic dampener active");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "D:1");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");

  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "off-beat");
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="A:1"]'));
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "on-beat");
  await expect(page.locator("#collector-value")).toHaveText("8 / 12 reserve");
  expect(await railsHaveNoLikeCharges(page)).toBe(true);

  await page.reload();
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "on-beat");
  await expect(page.locator('[data-node-id="cooling-c"]')).toHaveAttribute("data-position", "A:1");

  await clickAtSpriteCenter(page, page.locator('[data-node-id="ember-c"]'));
  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "off-beat");
  await clickAtSpriteCenter(page, page.locator('.slot[data-position="C:1"]'));

  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#collector-value")).toHaveText("12 / 12 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "completed");
  await expect(page.locator(".node[data-state='completed']")).toHaveCount(6);
  expect(await railsHaveNoLikeCharges(page)).toBe(true);

  await page.keyboard.press("r");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-level", "2");
  await expect(page.locator("#level-hud")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "on-beat");
  await expect(page.locator("#collector-value")).toHaveText("4 / 12 reserve");
  expect(await readLayout(page)).toEqual([
    ["cooling-a", "B:1"],
    ["cooling-b", "C:0"],
    ["cooling-c", "D:1"],
    ["ember-a", "A:0"],
    ["ember-b", "B:0"],
    ["ember-c", "D:0"]
  ]);
});
