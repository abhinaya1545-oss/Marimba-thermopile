const { defineConfig } = require("@playwright/test");
const os = require("node:os");
const path = require("node:path");

module.exports = defineConfig({
  testDir: "./tests",
  outputDir: path.join(os.tmpdir(), "marimba-thermopile-playwright-results"),
  reporter: "list",
  use: {
    browserName: "chromium",
    headless: true
  }
});
