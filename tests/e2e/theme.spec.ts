// Theme toggle and empty board state (design 7.2 and 8.10).
import { expect, gotoApp, test } from "./fixtures";

test("theme toggle adds the dark class and persists after reload", async ({ page }) => {
  await gotoApp(page);
  const isDark = (): Promise<boolean> =>
    page.evaluate(() => document.documentElement.classList.contains("dark"));
  await page.getByTestId("theme-toggle").click();
  await expect.poll(isDark).toBe(true);
  // The setting lives in localStorage: it survives a reload.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect.poll(isDark).toBe(true);
});

test("empty board shows the empty state and the bring button opens the palette", async ({
  page,
}) => {
  await gotoApp(page);
  const empty = page.getByTestId("empty-board");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("This board is empty");
  await page.getByTestId("empty-bring").click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
});
