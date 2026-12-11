"use strict";

const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./qa-deliverables/04-ui-e2e/tests",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  reporter: "list",
  use: {
    headless: false,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
