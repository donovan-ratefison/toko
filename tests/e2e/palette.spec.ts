// Command palette: search, highlight, preview, open, filter chip, bring, commands (S1, S2).
import { cardNode, createCard, expect, gotoApp, openPalette, test } from "./fixtures";

test("palette: search, preview, open, filter chip, bring here, bring a copy, commands", async ({
  page,
}) => {
  const marker = Date.now();
  const word = `walrus${marker}`;
  const cardText = `Palette card ${word}`;
  await gotoApp(page);
  await createCard(page, cardText);

  // The result shows a mark on the match and the preview column shows the card.
  await openPalette(page);
  await page.getByTestId("palette-input").fill(word);
  const result = page.getByTestId("palette-result").filter({ hasText: cardText });
  await expect(result).toBeVisible();
  await expect(result.locator("mark").first()).toHaveText(word);
  await expect(page.getByTestId("palette-preview")).toContainText(cardText);

  // Enter opens the card on its board.
  await expect(page.getByTestId("palette-result").first()).toContainText(word);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("command-palette")).toHaveCount(0);
  await expect(cardNode(page, cardText)).toBeVisible();
  await expect(page.getByTestId("inspector")).toBeVisible();

  // A valid filter token becomes a removable chip.
  await openPalette(page);
  await page.getByTestId("palette-input").fill("status:ready ");
  await expect(page.getByTestId("palette-chip")).toHaveText(/status:ready/);
  await page.getByLabel("Remove status filter").click();
  await expect(page.getByTestId("palette-chip")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A second board exists as bring target; the card lives on the Inbox.
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(`Faraway ${marker}`);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toHaveCount(0);
  await expect(page.getByTestId("board-switcher")).toContainText(`Faraway ${marker}`);

  // Ctrl+Enter brings the card to the current board.
  await openPalette(page);
  await page.getByTestId("palette-input").fill(word);
  await expect(page.getByTestId("palette-result").first()).toContainText(word);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(cardNode(page, cardText)).toHaveCount(1);

  // Alt+Enter brings a copy: two cards carry the text.
  await openPalette(page);
  await page.getByTestId("palette-input").fill(word);
  await expect(page.getByTestId("palette-result").first()).toContainText(word);
  await page.keyboard.press("Alt+Enter");
  await expect(cardNode(page, cardText)).toHaveCount(2);
  await page.keyboard.press("Escape");

  // The command group runs "Open library".
  await openPalette(page);
  await page.getByTestId("palette-input").fill("Open lib");
  await page.getByTestId("palette-command").filter({ hasText: "Open library" }).click();
  await expect(page.getByTestId("library-view")).toBeVisible();
});
