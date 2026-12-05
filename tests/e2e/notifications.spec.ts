// Notifications of due reminders (change card-reminder): top bar bell, menu, page, card bell.
import type { Page } from "@playwright/test";
import { createCard, expect, gotoApp, test } from "./fixtures";

const SHOTS = "test-results/notifications";

/** Picks the day before today in the reminder calendar: ArrowLeft moves one day, Enter picks it. */
async function pickYesterday(page: Page): Promise<void> {
  await page.getByTestId("reminder-date").click();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
}

test("a due reminder shows in the bell, the page and on the card, and can be acknowledged", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "Review the pricing prompt");
  const inspector = page.getByTestId("inspector");
  await inspector.getByTestId("reminder-button").click();
  await page.getByTestId("reminder-custom").click();
  await pickYesterday(page);
  await page.getByTestId("reminder-custom-set").click();

  const bell = page.getByTestId("notification-bell");
  await expect(page.getByTestId("notification-count")).toHaveText("1");
  const cardNode = page.getByTestId("card-node");
  await expect(cardNode).toHaveAttribute("data-reminder", "due");
  await page.screenshot({ path: `${SHOTS}/1-board.png` });

  await bell.click();
  await expect(page.getByTestId("notification-row")).toHaveCount(1);
  await page.getByTestId("notification-row").hover();
  await page.screenshot({ path: `${SHOTS}/2-menu.png` });
  await page.getByTestId("notification-mark-read").click();
  await expect(page.getByTestId("notification-count")).toHaveCount(0);
  await expect(cardNode).toHaveAttribute("data-reminder", "done");

  await page.getByTestId("notification-row").hover();
  await page.getByTestId("notification-mark-unread").click();
  await expect(page.getByTestId("notification-count")).toHaveText("1");
  await expect(cardNode).toHaveAttribute("data-reminder", "due");
  await page.getByTestId("notification-row").hover();
  await page.getByTestId("notification-mark-read").click();
  await expect(page.getByTestId("notification-count")).toHaveCount(0);
  await expect(cardNode).toHaveAttribute("data-reminder", "done");

  await page.getByTestId("notification-view-all").click();
  await expect(page.getByTestId("notifications-view")).toBeVisible();
  await expect(page.getByTestId("notifications-filter-all")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("notification-row")).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/3-page-all.png` });
  await page.getByTestId("notifications-filter-unread").click();
  await expect(page.getByText("You are all caught up")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/4-page-empty.png` });
});

test("the page acknowledges a notification and opens its card", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "Follow up on the email draft");
  await page.getByTestId("inspector").getByTestId("reminder-button").click();
  await page.getByTestId("reminder-custom").click();
  await pickYesterday(page);
  await page.getByTestId("reminder-custom-set").click();
  await expect(page.getByTestId("notification-count")).toHaveText("1");

  await page.getByTestId("notification-bell").click();
  await page.getByTestId("notification-view-all").click();
  await expect(page.getByTestId("notifications-filter-unread")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${SHOTS}/5-page-unread.png` });
  await page.getByTestId("notification-row").getByRole("button").first().click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("notification-count")).toHaveCount(0);
});
