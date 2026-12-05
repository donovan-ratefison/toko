// Card menu, Move or copy: a board opens the Move or copy? dialog. Move sends the card, Copy leaves the card here and puts
// a copy on the other board.
import type { Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, openCardMenuGroup, selectCards, test, toastAction } from "./fixtures";

async function createBoard(page: Page, name: string): Promise<void> {
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill(name);
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("new-board-input")).toBeHidden();
}

/** Picks the board in Move or copy, then Move or Copy in the Move or copy? dialog. */
async function pickBoard(page: Page, text: string, action: "move" | "copy", board: string): Promise<void> {
  await openCardMenuGroup(page, text, "menu-move");
  await page.getByTestId("menu-move-board-item").filter({ hasText: board }).click();
  const dialog = page.getByTestId("move-copy-dialog");
  await expect(dialog).toContainText(`${text} to ${board}.`);
  await page.getByTestId(`move-copy-${action}`).click();
  await expect(dialog).toBeHidden();
}

test("Send to board moves the card and Copy to board copies it to the other board", async ({ page }) => {
  const marker = Date.now();
  const target = `Target ${marker}`;
  const [sent, copied] = [`Sent card ${marker}`, `Copied card ${marker}`];
  await gotoApp(page);
  await createBoard(page, target);
  // A new board opens at once: go back to Default for the cards.
  await page.getByTestId("board-item").filter({ hasText: "Default" }).click();
  await createCard(page, sent, { x: 450, y: 300 });
  await createCard(page, copied, { x: 450, y: 600 });
  await closeFloatingEditor(page);

  await pickBoard(page, sent, "move", target);
  await expect(cardNode(page, sent)).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(cardNode(page, sent)).toHaveCount(1);
  await pickBoard(page, sent, "move", target);
  await expect(cardNode(page, sent)).toHaveCount(0);

  await pickBoard(page, copied, "copy", target);
  await expect(page.getByText(`Card copied to ${target}`)).toBeVisible();
  await expect(cardNode(page, copied)).toHaveCount(1);

  await page.getByTestId("board-item").filter({ hasText: target }).click();
  await expect(cardNode(page, sent)).toHaveCount(1);
  await expect(cardNode(page, copied)).toHaveCount(1);
});

test("Send to board of a linked card asks to remove the links first", async ({ page }) => {
  const marker = Date.now();
  const target = `Linked target ${marker}`;
  const [first, second] = [`Linked first ${marker}`, `Linked second ${marker}`];
  await gotoApp(page);
  await createBoard(page, target);
  await page.getByTestId("board-item").filter({ hasText: "Default" }).click();
  await createCard(page, first, { x: 450, y: 300 });
  await createCard(page, second, { x: 450, y: 600 });
  await closeFloatingEditor(page);
  await selectCards(page, [first, second]);
  await cardNode(page, second).click({ button: "right" });
  await page.getByTestId("menu-link").click();
  await expect(page.getByTestId("link-edge")).toHaveCount(1);

  // Only the first card goes: select it alone (a click on a card of the selection keeps the selection).
  await page.keyboard.press("Escape");
  await cardNode(page, first).click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await pickBoard(page, first, "move", target);
  await expect(page.getByTestId("send-dialog")).toBeVisible();
  await page.getByTestId("send-cancel").click();
  await expect(page.getByTestId("send-dialog")).toBeHidden();
  await expect(cardNode(page, first)).toHaveCount(1);

  await pickBoard(page, first, "move", target);
  await page.getByTestId("send-remove-links").click();
  await expect(cardNode(page, first)).toHaveCount(0);
  await expect(page.getByTestId("link-edge")).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(cardNode(page, first)).toHaveCount(1);
  await expect(page.getByTestId("link-edge")).toHaveCount(1);
});
