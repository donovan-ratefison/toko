import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Showcase videos of the README (make showcase): the specs of tests/showcase record one video each, with mock data.
// scripts/showcase.sh cuts and converts them into docs/showcase.
export default defineConfig({
  ...base,
  testDir: "tests/showcase",
  testIgnore: "daily/**",
  outputDir: "test-results/showcase",
  workers: 1,
  timeout: 120_000,
  use: { ...base.use, video: { mode: "on", size: { width: 1440, height: 900 } }, trace: "off" },
  projects: [{ name: "chromium", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } }],
});
