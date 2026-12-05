import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://localhost:1430";
// The specs run with all features on (change feature-switches). An empty localStorage is a new install, with all
// features off. tests/e2e/feature-switches.spec.ts empties the storage to check that case.
const ALL_FEATURES_ON = { robots: true, planner: true, mods: true, widget: true, day: true, stats: true };

// E2E on the browser build (memory adapter). Port 1430 keeps port 1420 free for `make app`.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // Two spec files at a time; the tests of one file stay in order. Each test has a new page: no state is shared.
  workers: 2,
  retries: 0,
  timeout: 30_000,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    storageState: {
      cookies: [],
      origins: [{ origin: BASE_URL, localStorage: [{ name: "toko-settings", value: JSON.stringify({ features: ALL_FEATURES_ON }) }] }],
    },
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    permissions: ["clipboard-read", "clipboard-write"],
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "node_modules/.bin/vite --port 1430 --strictPort",
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
