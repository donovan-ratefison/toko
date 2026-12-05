// Library robots and robot faces (change library-robots, design 9).
import type { Page } from "@playwright/test";
import { createCard, expect, gotoApp, test } from "./fixtures";

const LIBRARY_TITLES = ["Weekly review", "Pattern scan", "Organization review", "Ask the library"];

function dockButton(page: Page, title: string) {
  // Library robots add ", library robot" to the name.
  return page.getByTestId("robot-dock").getByRole("button", { name: new RegExp(`^Run ${title}(, library robot)?$`) });
}

/** Opens the shelf and docks the robot with this title on the current board. */
async function dockFromShelf(page: Page, title: string): Promise<void> {
  await page.getByTestId("dock-add").click();
  await page.locator("[data-testid^='shelf-item-']").filter({ hasText: title }).click();
  await page.keyboard.press("Escape");
  await expect(dockButton(page, title)).toBeVisible();
}

/** Opens the Bot tab of a docked robot with Edit recipe in its dock menu. */
async function openBotTab(page: Page, title: string): Promise<void> {
  await dockButton(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Edit recipe" }).click();
  // The closing menu gives the focus back to the dock button: a popover opened before that closes again.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.getByTestId("tab-bot").click();
  await expect(page.getByTestId("bot-tab")).toBeVisible();
}

test("the shelf lists the four library robots in their own section", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("dock-add").click();
  await expect(page.getByText("Library robots", { exact: true })).toBeVisible();
  for (const title of LIBRARY_TITLES) {
    await expect(page.locator("[data-testid^='shelf-item-']").filter({ hasText: title })).toHaveCount(1);
  }
  // Seeded to the shelf only: the dock keeps the four first-start robots.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("robot-dock").locator("[data-testid^='dock-robot-']")).toHaveCount(4);
});

test("a docked library robot sits after the divider with its badge", async ({ page }) => {
  await gotoApp(page);
  await dockFromShelf(page, "Weekly review");

  const button = dockButton(page, "Weekly review");
  const testId = await button.getAttribute("data-testid");
  const cardId = (testId ?? "").replace("dock-robot-", "");
  await expect(page.getByTestId(`dock-library-badge-${cardId}`)).toBeVisible();

  const divider = await page.getByTestId("dock-library-divider").boundingBox();
  const face = await button.boundingBox();
  const simplifier = await dockButton(page, "The Simplifier").boundingBox();
  if (divider === null || face === null || simplifier === null) throw new Error("The dock is not visible");
  expect(face.x).toBeGreaterThan(divider.x);
  expect(simplifier.x).toBeLessThan(divider.x);
});

test("a library robot runs without a selection and writes a dated answer card", async ({ page }) => {
  await gotoApp(page);
  // The only card of the library: the mock answer cites it as its first card.
  const target = "Citation target card";
  await createCard(page, target);
  // The new card stays selected: a click on the empty pane clears the selection, so the run has no input.
  await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
  await dockFromShelf(page, "Weekly review");

  await dockButton(page, "Weekly review").click();
  await expect(page.getByTestId("robot-run-dialog")).toBeVisible();
  await expect(page.getByTestId("run-library-summary")).toContainText("Whole library");
  await page.getByTestId("robot-run-run").click();

  await expect(page.getByTestId("robot-run-dialog")).toHaveCount(0);
  const answer = page.locator(".react-flow__node-card").filter({ hasText: /Weekly review: \d{4}-\d{2}-\d{2}/ });
  await expect(answer).toHaveCount(1, { timeout: 10_000 });
  // The answer card carries the tag bot-answer (out of the next library exports) and opens expanded.
  await expect(answer.getByTestId("tag-chip")).toContainText("bot-answer");
  await expect(answer.getByTestId("card-expanded-body")).toBeVisible();

  // The citation is a link named with the mock label (the card title): a click opens that card in a floating editor.
  // A click at the top left corner selects the card: the expanded body below holds the same link.
  await answer.getByTestId("card-node").click({ position: { x: 8, y: 8 } });
  const link = page.getByTestId("inspector").getByTestId("card-editor").getByRole("link", { name: target });
  await expect(link).toBeVisible();
  // A hover shows a preview of the card; it hides when the pointer leaves.
  const preview = page.getByTestId("card-link-preview");
  await link.hover();
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(target);
  await page.mouse.move(5, 5);
  await expect(preview).toBeHidden();
  // The preview is interactive: the pointer crosses the gap, the preview stays, Open opens the card.
  await link.hover();
  await expect(preview).toBeVisible();
  const box = await preview.boundingBox();
  if (box === null) throw new Error("The preview is not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await page.waitForTimeout(500);
  await expect(preview).toBeVisible();
  await preview.getByTestId("card-link-preview-open").click();
  await expect(preview).toBeHidden();
  await expect(page.getByTestId("floating-editor").filter({ hasText: target })).toBeVisible();
  // The link itself still opens the card on click.
  await link.hover();
  await link.click();
  await expect(page.getByTestId("floating-editor").filter({ hasText: target })).toBeVisible();
  // The answer card stays open in the inspector.
  await expect(link).toBeVisible();
});

test("an icon face picked in the Bot tab shows on the dock", async ({ page }) => {
  await gotoApp(page);
  const button = dockButton(page, "The Simplifier");
  await expect(button.locator("svg")).toHaveCount(0);

  await openBotTab(page, "The Simplifier");
  await page.getByTestId("bot-face-trigger").click();
  await page.getByRole("tab", { name: "Icons" }).click();
  await page.getByTestId("bot-face-icon-query").fill("calendar");
  await page.getByTestId("bot-face-icon-calendar-check").click();

  await expect(button.locator("svg")).toHaveCount(1);
});

test("switching a selection robot to Whole library shows the scope", async ({ page }) => {
  await gotoApp(page);
  await openBotTab(page, "The Simplifier");
  await expect(page.getByTestId("bot-library-since")).toHaveCount(0);

  await page.getByTestId("bot-policy").click();
  await page.getByRole("option", { name: "Whole library" }).click();
  await expect(page.getByTestId("bot-library-since")).toBeVisible();
});
