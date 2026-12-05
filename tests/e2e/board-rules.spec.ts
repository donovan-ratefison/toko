// Board rules (change board-rules): the Cleanup tab edits the rules of the board,
// the Tidy up dialog applies them, and the daily pass runs at the first start of the day.
import { createCard, expect, gotoApp, test, toastAction } from "./fixtures";

test("edits the rules of the board in the Cleanup tab and applies them from Tidy up", async ({ page }) => {
  await gotoApp(page);

  // A card with the status Sent sits on the board.
  await createCard(page, "Sent prompt rules");
  await page.getByTestId("status-select").click();
  await page.getByTestId("status-option-sent").click();
  await expect(page.getByTestId("status-select")).toContainText("Sent");

  // The Cleanup tab holds the rule lists.
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByTestId("menu-board-settings").click();
  await expect(page.getByTestId("board-settings-dialog")).toBeVisible();
  await page.getByTestId("board-settings-tab-cleanup").click();
  await page.getByTestId("add-cleanup-rule").click();
  await page.getByLabel("Rule name").fill("Sent leaves");
  await page.getByLabel("Trigger").click();
  await page.getByRole("option", { name: "By date" }).click();
  await page.getByLabel("Action", { exact: true }).click();
  await page.getByRole("option", { name: "Detach from board" }).click();
  await page.getByLabel("Days untouched").fill("0");
  await page.getByTestId("board-settings-dialog").getByLabel("Sent", { exact: true }).click();
  await expect(page.getByTestId("rule-match-count")).toContainText("1 card matches now");
  await page.getByTestId("board-settings-save").click();
  await expect(page.getByTestId("board-settings-dialog")).toHaveCount(0);

  // Apply now from the Tidy up dialog: the sent card leaves the board, one undo brings it back.
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByTestId("menu-tidy-up").click();
  await expect(page.getByTestId("tidy-apply-board-rules")).toBeVisible();
  await page.getByTestId("tidy-apply-board-rules").click();
  await expect(page.getByTestId("card-node")).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(page.getByTestId("card-node").filter({ hasText: "Sent prompt rules" })).toHaveCount(1);
});

test("a change-rule moves the tagged card at once and offers to center it", async ({ page }) => {
  await gotoApp(page);

  // Card A gets the tag first, so the rule can reference it.
  await createCard(page, "Tag source card");
  await page.getByTestId("add-tag-button").click();
  await page.getByTestId("tag-picker").getByPlaceholder("Search or create tag...").fill("done");
  await page.getByRole("option", { name: 'Create tag "done"' }).click();

  // Not on card A: a double-click on a card opens it instead of creating a new card.
  await createCard(page, "Live park card", { x: 450, y: 600 });

  // A move rule on change: cards tagged done go under the label "To send".
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByTestId("menu-board-settings").click();
  await page.getByTestId("board-settings-tab-cleanup").click();
  await page.getByTestId("add-move-rule").click();
  await page.getByLabel("Move trigger").click();
  await page.getByRole("option", { name: "On change" }).click();
  await page.getByLabel("Target label").click();
  await page.getByRole("option", { name: "Custom label..." }).click();
  await page.getByLabel("Custom label text").fill("To send");
  await page.getByTestId("board-settings-dialog").getByLabel("Add tag").click();
  await page.getByTestId("tag-picker").getByPlaceholder("Search tag...").fill("done");
  await page.getByRole("option", { name: "done", exact: true }).click();
  await page.getByTestId("board-settings-save").click();
  await expect(page.getByTestId("board-settings-dialog")).toHaveCount(0);

  // Tagging card B moves it at once; the notice offers to center the view.
  await page.getByTestId("card-node").filter({ hasText: "Live park card" }).click();
  await page.getByTestId("add-tag-button").click();
  await page.getByTestId("tag-picker").getByPlaceholder("Search or create tag...").fill("done");
  await page.getByRole("option", { name: "done", exact: true }).click();
  await expect(page.getByTestId("moved-card-jump")).toBeVisible();
  await page.getByTestId("moved-card-jump").click();
  await expect(page.getByTestId("moved-card-jump")).toHaveCount(0);
});
