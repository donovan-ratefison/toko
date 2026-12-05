// "Remind me" in the card context menu (change card-reminder): preset, custom date, clear.
import type { Page } from "@playwright/test";
import { cardNode, createCard, expect, gotoApp, openCardMenu, test } from "./fixtures";

/** Picks the day before today in the reminder calendar: ArrowLeft moves one day, Enter picks it. */
async function pickYesterday(page: Page): Promise<void> {
  await page.getByTestId("reminder-date").click();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
}

test("the card menu sets a preset reminder, a custom reminder, then clears it", async ({ page }) => {
  const text = "Remind me from the menu";
  await gotoApp(page);
  await createCard(page, text);
  const card = page.getByTestId("card-node").filter({ hasText: text });

  await openCardMenu(page, text);
  await page.getByTestId("menu-remind").click();
  await page.getByTestId("menu-remind-preset").filter({ hasText: "In 5 minutes" }).click();
  await expect(card).toHaveAttribute("data-reminder", "scheduled");

  await openCardMenu(page, text);
  await page.getByTestId("menu-remind").click();
  await page.getByTestId("menu-remind-custom").click();
  await pickYesterday(page);
  await page.getByTestId("reminder-custom-set").click();
  await expect(page.getByTestId("notification-count")).toHaveText("1");
  await expect(card).toHaveAttribute("data-reminder", "due");

  await openCardMenu(page, text);
  await page.getByTestId("menu-remind").click();
  await page.getByTestId("menu-remind-clear").click();
  await expect(card).not.toHaveAttribute("data-reminder");
});

test("a right-click while the card menu closes opens the menu and picks no item", async ({ page }) => {
  const text = "Right-click again";
  await gotoApp(page);
  await createCard(page, text);
  for (let round = 0; round < 6; round += 1) {
    await openCardMenu(page, text);
    await page.getByTestId("menu-remind").click();
    await page.getByTestId("menu-remind-preset").filter({ hasText: "In 5 minutes" }).click();
    // No wait: the release of this right-click once picked Focus mode in the reopening menu.
    await cardNode(page, text).click({ button: "right" });
    await expect(page.getByTestId("card-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("card-menu")).toHaveCount(0);
  }
  await expect(page.getByRole("dialog", { name: "Focus mode" })).toHaveCount(0);
});
