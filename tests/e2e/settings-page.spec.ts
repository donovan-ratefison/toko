// Settings page: sidebar entry, tabs, Ctrl+, Back and Forward, color themes (design 3, 6).
import { expect, gotoApp, test } from "./fixtures";

test("opens the settings page from the sidebar with three tabs", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  // The canvas is not in the page while the settings page shows.
  await expect(page.getByTestId("canvas")).toHaveCount(0);
  await expect(page.getByTestId("settings-tab-general")).toContainText("General");
  await expect(page.getByTestId("settings-tab-appearance")).toContainText("Appearance");
  await expect(page.getByTestId("settings-tab-data")).toContainText("Data");
  await expect(page.getByTestId("settings-tab-general")).toHaveAttribute("data-state", "active");

  await page.getByTestId("settings-tab-data").click();
  await expect(page.getByTestId("export-all")).toBeVisible();

  // The settings sidebar replaces the app sidebar: its Go back button goes back to the board.
  await expect(page.getByTestId("settings-button")).toHaveCount(0);
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  await expect(page.getByTestId("canvas")).toBeVisible();
});

test("Ctrl+comma opens and closes the settings page", async ({ page }) => {
  await gotoApp(page);
  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
});

test("Back and Forward go through the settings page", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("nav-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.getByTestId("nav-forward").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
});

test("a color theme applies at once and survives a reload", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("settings-tab-appearance").click();
  await page.getByTestId("setting-color-theme-gruvbox").click();
  await expect(page.getByTestId("setting-color-theme-gruvbox")).toHaveAttribute("aria-pressed", "true");
  const colorTheme = (): Promise<string | null> =>
    page.evaluate(() => document.documentElement.getAttribute("data-color-theme"));
  const background = (): Promise<string> =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--background").trim());
  // The test browser states no color scheme preference, so the mode starts light.
  await expect.poll(colorTheme).toBe("gruvbox");
  await expect.poll(background).toBe("#fbf1c7");

  // The Dark mode selects the dark variant of the theme.
  await page.getByTestId("setting-theme").click();
  await page.getByRole("option", { name: "Dark" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  const darkClass = (): Promise<boolean> =>
    page.evaluate(() => document.documentElement.classList.contains("dark"));
  await expect.poll(darkClass).toBe(true);
  await expect.poll(background).toBe("#282828");

  // Both choices live in the saved settings.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  await expect.poll(colorTheme).toBe("gruvbox");
  await expect.poll(darkClass).toBe(true);
});

test("keyboard only: choose a theme with Tab and Enter", async ({ page }) => {
  await gotoApp(page);
  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(page.getByTestId("settings-page")).toBeVisible();
  const appearanceTab = page.getByTestId("settings-tab-appearance");
  await appearanceTab.focus();
  await page.keyboard.press("Enter");
  await expect(appearanceTab).toHaveAttribute("data-state", "active");

  // Tab moves out of the tabs list into the tab panel, down to the theme tiles.
  for (let count = 0; count < 20; count += 1) {
    const testid = await page.evaluate(() => {
      const active = document.activeElement;
      return active instanceof HTMLElement ? (active.dataset.testid ?? null) : null;
    });
    if (testid === "setting-color-theme-ayu") break;
    await page.keyboard.press("Tab");
  }
  const ayu = page.getByTestId("setting-color-theme-ayu");
  await expect(ayu).toBeFocused();
  await page.keyboard.press("Enter");
  const colorTheme = (): Promise<string | null> =>
    page.evaluate(() => document.documentElement.getAttribute("data-color-theme"));
  await expect.poll(colorTheme).toBe("ayu");
});
