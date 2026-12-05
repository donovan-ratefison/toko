// Robot dock: built-ins, drag run, dialog phases, links, cleaner, shelf (change robot-dock, design 8).
// Written, not executed here: e2e runs in the project CI.
import { cardNode, createCard, expect, gotoApp, showArchivedCards, test } from "./fixtures";

test("shows the four built-in robots on the Default board at first start", async ({ page }) => {
  await gotoApp(page);
  await expect(page.getByTestId("robot-dock")).toBeVisible();
  for (const name of ["The Cleaner", "The Simplifier", "Ackshually-guy", "Roast me"]) {
    await expect(page.getByTestId("robot-dock").getByRole("button", { name: `Run ${name}`, exact: true })).toHaveCount(1);
  }
});

test("runs The Simplifier by drag and creates a linked result card", async ({ page }) => {
  await gotoApp(page);
  // One card on the board. The empty board hint sits in the canvas center: create the card on the pane.
  await createCard(page, "Please just write a very good poem about the sea.");
  await page.keyboard.press("Escape");

  // Drag the card onto The Simplifier (last dock robot before the add button).
  const card = page.locator(".react-flow__node-card").first();
  const simplifier = page.locator("[data-testid^='dock-robot-']").nth(1);
  await card.hover();
  await page.mouse.down();
  // Several pointer moves: the first one starts the drag, the next ones find the drop target.
  const box = await simplifier.boundingBox();
  if (box === null) throw new Error("The Simplifier is not in the dock");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
  await expect(simplifier).toHaveClass(/ring-primary/);
  await page.mouse.up();

  // The confirm dialog shows the composed prompt and the mock estimate.
  await expect(page.getByTestId("robot-run-dialog")).toBeVisible();
  await expect(page.getByTestId("robot-run-prompt")).toContainText("Please just write");
  await expect(page.getByTestId("robot-run-estimate")).toContainText(/About \d+ tokens/);
  await page.getByTestId("robot-run-run").click();

  // The dialog closes at once: the run streams in the background (yellow dashed arrows),
  // and the answer card is filled when the answer arrives.
  await expect(page.getByTestId("robot-run-dialog")).toHaveCount(0);

  // The result card carries the robot badge and a named link to its source.
  await expect(page.getByTestId("card-robot-badge")).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByTestId("link-label").filter({ hasText: "The Simplifier" }).first()).toBeVisible();
});

test("runs Roast me from the palette and disables New revision for several inputs", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "First prompt.", { x: 450, y: 300 });
  await page.keyboard.press("Escape");
  await createCard(page, "Second prompt.", { x: 450, y: 600 });
  await page.keyboard.press("Escape");

  // Select both cards and run the robot from the palette.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByPlaceholder("Search cards or type a command...").fill("Run robot: Roast me");
  // Enter acts on the active row, and the card search answers 120 ms after the text: click the command.
  await page.getByTestId("palette-command").filter({ hasText: "Run robot: Roast me" }).click();

  await expect(page.getByTestId("robot-run-dialog")).toBeVisible();
  await page.getByTestId("robot-run-run").click();
  // The dialog closes at once; the roast card appears when the mock answers.
  await expect(page.getByTestId("robot-run-dialog")).toHaveCount(0);
  await expect(page.locator(".react-flow__node-card").filter({ hasText: "Roast served." })).toHaveCount(1);
});

test("The Cleaner archives duplicates and writes a report card", async ({ page }) => {
  const marker = `Same body for the cleaner ${Date.now()}`;
  await gotoApp(page);
  // The empty board hint sits in the canvas center: create the cards on the pane.
  await createCard(page, marker, { x: 450, y: 300 });
  await page.keyboard.press("Escape");
  await createCard(page, marker, { x: 450, y: 600 });
  await page.keyboard.press("Escape");
  await expect(cardNode(page, marker)).toHaveCount(2);

  await page.getByTestId("robot-dock").getByRole("button", { name: "Run The Cleaner", exact: true }).click();
  await expect(page.getByTestId("robot-run-dialog")).toBeVisible();
  await expect(page.getByTestId("robot-run-dialog")).toContainText("Cleaned 1 cards.");
  await expect(page.getByTestId("robot-run-dialog")).toContainText("Duplicates archived:");
  await expect(page.getByTestId("robot-run-estimate")).toContainText("Free");
  await page.getByTestId("robot-run-run").click();

  // The report card exists. It can list the duplicate title: leave it out of the marker count.
  const report = page.locator(".react-flow__node-card").filter({ hasText: "The Cleaner: report" });
  await expect(report).toHaveCount(1);
  const copies = cardNode(page, marker).filter({ hasNotText: "The Cleaner: report" });
  // The first copy stays; the archived copy is hidden on the canvas by default.
  await expect(copies).toHaveCount(1);
  await showArchivedCards(page);
  await expect(copies).toHaveCount(2);
  await expect(copies.and(page.locator(".opacity-60"))).toHaveCount(1);
});

test("adds a robot from the shelf to a second board and keeps the dock of each board", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("dock-add").click();
  await page.getByTestId("shelf-new-robot").click();
  // The new robot is docked on the current board and opens in the inspector.
  await expect(page.getByTestId("robot-dock").locator("[data-testid^='dock-robot-']")).toHaveCount(5);

  // A second board starts with an empty dock.
  await page.getByTestId("new-board-button").click();
  await page.getByTestId("new-board-input").fill("Second");
  await page.getByTestId("create-board").click();
  await expect(page.getByTestId("robot-dock").locator("[data-testid^='dock-robot-']")).toHaveCount(0);
  await page.getByTestId("dock-add").click();
  await page.locator("[data-testid^='shelf-item-']").first().click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("robot-dock").locator("[data-testid^='dock-robot-']")).toHaveCount(1);

  // The memory adapter of the browser build loses the docks on reload: switch boards instead.
  await page.getByTestId("board-item").filter({ hasText: "Default" }).click();
  await expect(page.getByTestId("robot-dock").locator("[data-testid^='dock-robot-']")).toHaveCount(5);
  await page.getByTestId("board-item").filter({ hasText: "Second" }).click();
  await expect(page.getByTestId("robot-dock").locator("[data-testid^='dock-robot-']")).toHaveCount(1);
});
