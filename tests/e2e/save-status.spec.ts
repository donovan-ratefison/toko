// Save status: pending or saving right after the keystroke, Saved in green (feedback-1 design 5.2).
import { createCard, expect, gotoApp, test } from "./fixtures";

test("shows the save state while typing and Saved within two seconds", async ({ page }) => {
  const marker = `Save state ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  const status = page.getByTestId("save-state");
  await expect(status).toHaveAttribute("data-state", "saved");

  const editor = page.getByTestId("card-editor");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" more");
  // Just after the keystroke the write is not done yet: the debounce is 400 ms (design 9.1).
  await expect(status).toHaveAttribute("data-state", /^(pending|saving)$/);
  // The write itself follows the debounce and must finish in less than 2 s.
  await expect(status).toHaveAttribute("data-state", "saved", { timeout: 2000 });
  await expect(status).toContainText("Saved");
});
