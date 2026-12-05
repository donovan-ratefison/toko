// Archived cards: hidden by default, eye toggle shows them, choice kept after reload (design 6.8).
import { cardNode, createCard, expect, gotoApp, test } from "./fixtures";

test("archives a card, shows it with the eye toggle and keeps the choice after reload", async ({
  page,
}) => {
  const marker = `Veil card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await cardNode(page, marker).click();
  await page.keyboard.press("Delete");
  await expect(page.getByText("Card archived")).toBeVisible();
  // Archived cards are hidden on the canvas by default (feedback-1 design 6.8).
  await expect(cardNode(page, marker)).toHaveCount(0);

  // The eye button shows them again, faded.
  const toggle = page.getByTestId("canvas-archived-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(cardNode(page, marker)).toBeVisible();
  await expect(cardNode(page, marker)).toHaveClass(/opacity-60/);

  // The setting lives in localStorage, by board id. The memory adapter loses the boards on reload
  // and the new Default board gets a new id: check the saved choice, not the toggle of the new board.
  const savedChoices = (): Promise<unknown[]> =>
    page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("toko-settings") ?? "{}").showArchivedByBoard ?? {}));
  await expect.poll(savedChoices).toEqual([true]);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect.poll(savedChoices).toEqual([true]);
});
