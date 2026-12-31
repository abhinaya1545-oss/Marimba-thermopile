const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const gameUrl = pathToFileURL(path.resolve(__dirname, "..", "index.html")).href;

async function spriteBounds(locator) {
  const bounds = await locator.boundingBox();
  expect(bounds, "interactive sprite should have visible bounds").not.toBeNull();
  return bounds;
}

async function clickAtSpriteCenter(page, locator) {
  const bounds = await spriteBounds(locator);
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

async function advanceToOffBeat(page) {
  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
  await clickAtSpriteCenter(page, page.locator("#pulse-button"));
}

async function routeCoolingNode(page, nodeId, slotPosition) {
  await clickAtSpriteCenter(page, page.locator(`[data-node-id="${nodeId}"]`));
  await advanceToOffBeat(page);
  await clickAtSpriteCenter(page, page.locator(`.slot[data-position="${slotPosition}"]`));
}

test.beforeEach(async ({ page }) => {
  await page.goto(gameUrl);
  await page.locator("#reset-button").click();
});

test("valid contacts charge both rails and complete the doors", async ({ page }) => {
  await expect(page.locator("#collector")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");

  await routeCoolingNode(page, "cooling-a", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");

  await routeCoolingNode(page, "cooling-b", "B:1");
  await expect(page.locator('[data-node-id="cooling-b"]')).toHaveAttribute("data-position", "B:1");
  await expect(page.locator("#collector")).toHaveAttribute("data-state", "completed");
  await expect(page.locator("#collector-value")).toHaveText("8 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "completed");
  await expect(page.locator(".node[data-state='completed']")).toHaveCount(4);
});

test("a near miss outside the target bounds does not move or credit a node", async ({ page }) => {
  const node = page.locator('[data-node-id="cooling-a"]');
  await clickAtSpriteCenter(page, node);
  await advanceToOffBeat(page);

  const target = await spriteBounds(page.locator('.slot[data-position="A:1"]'));
  await page.mouse.click(target.x + target.width + 2, target.y + target.height / 2);

  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "B:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-state", "selected");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#rhythm")).toHaveAttribute("data-state", "off-beat");
});

test("holding Enter cannot select or credit the same move twice", async ({ page }) => {
  await clickAtSpriteCenter(page, page.locator('[data-node-id="cooling-a"]'));
  await advanceToOffBeat(page);
  await page.locator('.slot[data-position="A:1"]').focus();

  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");

  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-position", "A:1");
  await expect(page.locator('[data-node-id="cooling-a"]')).toHaveAttribute("data-state", "idle");
  await expect(page.locator("#collector-value")).toHaveText("4 / 8 reserve");
  await expect(page.locator("#door")).toHaveAttribute("data-state", "idle");
});
