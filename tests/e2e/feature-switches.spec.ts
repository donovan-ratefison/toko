// Settings > Features (change feature-switches): a new install starts with all features off, and a switch turns one
// on. playwright.config.ts turns all features on for the other specs; this spec empties the storage.
import { expect, gotoApp, test } from "./fixtures";

// No toko-settings item: a new install.
test.use({ storageState: { cookies: [], origins: [] } });

test("a new install has all features off: no entry point, all switches off", async ({ page }) => {
  await gotoApp(page);
  // A new install opens the start guide (change start-guide).
  await page.getByTestId("start-guide-skip-guide").click();
  // The main path stays: Threads, Library, Settings.
  await expect(page.getByTestId("threads-button")).toBeVisible();
  await expect(page.getByTestId("day-button")).toHaveCount(0);
  await expect(page.getByTestId("nav-shift")).toHaveCount(0);
  await expect(page.getByTestId("stats-button")).toHaveCount(0);
  await expect(page.getByTestId("robot-dock")).toHaveCount(0);
  await expect(page.getByTestId("widget-enter")).toHaveCount(0);
  // Ctrl+J and Ctrl+Shift+S open nothing.
  await page.keyboard.press("ControlOrMeta+j");
  await page.keyboard.press("ControlOrMeta+Shift+s");
  await expect(page.getByTestId("day-view")).toHaveCount(0);
  await expect(page.getByTestId("canvas")).toBeVisible();

  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-tab-mods")).toHaveCount(0);
  // AI integration serves only the robots: off too.
  await expect(page.getByTestId("settings-tab-ai")).toHaveCount(0);
  await page.getByTestId("settings-tab-features").click();
  for (const feature of ["robots", "planner", "mods", "widget", "day", "stats"]) {
    await expect(page.getByTestId(`setting-feature-${feature}`)).toHaveAttribute("aria-checked", "false");
  }
});

test("a switch turns the Planner on, and the choice survives a reload", async ({ page }) => {
  await gotoApp(page);
  // A new install opens the start guide (change start-guide).
  await page.getByTestId("start-guide-skip-guide").click();
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-features").click();
  await page.getByLabel("Planner").click();
  await expect(page.getByTestId("setting-feature-planner")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("nav-shift")).toBeVisible();
  // The other features stay off.
  await expect(page.getByTestId("day-button")).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("nav-shift")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+s");
  await expect(page.getByTestId("shift-palette-panel")).toBeVisible();

  // Off again: Back skips the Planner page and shows the board.
  await page.keyboard.press("ControlOrMeta+Comma");
  await page.getByTestId("settings-tab-features").click();
  await page.getByTestId("setting-feature-planner").click();
  await expect(page.getByTestId("setting-feature-planner")).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("shift-palette-panel")).toHaveCount(0);
  await expect(page.getByTestId("nav-shift")).toHaveCount(0);
});
