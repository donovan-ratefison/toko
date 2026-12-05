// Board background: Dots default, Blueprint and Notebook from the settings, kept after reload (design 5.6).
import { expect, gotoApp, test } from "./fixtures";

test("changes the board background from the settings and keeps it after a reload", async ({
  page,
}) => {
  await gotoApp(page);
  const wrapper = page.locator("[data-background]");
  await expect(wrapper).toHaveAttribute("data-background", "dots");

  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("settings-tab-appearance").click();
  await page.getByTestId("setting-canvas-background").click();
  await page.getByRole("option", { name: "Blueprint" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  // The canvas is not in the page while the settings page shows: go back before the check.
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  await expect(wrapper).toHaveAttribute("data-background", "blueprint");

  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("settings-tab-appearance").click();
  await page.getByTestId("setting-canvas-background").click();
  await page.getByRole("option", { name: "Notebook" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  await expect(wrapper).toHaveAttribute("data-background", "notebook");

  // The background is a setting: it survives a reload.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.locator("[data-background]")).toHaveAttribute("data-background", "notebook");
});
