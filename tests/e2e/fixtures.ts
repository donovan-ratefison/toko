// Shared fixtures and helpers for the E2E specs (design 11).
import { test as base, expect, type Locator, type Page } from "@playwright/test";

export { expect };

// No custom fixture: test.extend keeps the built-in page fixture.
export const test = base.extend({});

/** Viewport position of the double-click that creates a card. */
export interface CanvasPosition {
  x: number;
  y: number;
}

/** Default point: center of the visible canvas (viewport 1440x900, sidebar open). */
const DEFAULT_POSITION: CanvasPosition = { x: 650, y: 400 };

/** Loads the app. The memory adapter is empty on every page load. */
export async function gotoApp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("canvas")).toBeVisible();
}

/**
 * Creates a card with a double-click on the pane, types the text in the
 * focused editor, then waits for the editor save debounce (400 ms) plus margin.
 */
export async function createCard(
  page: Page,
  text: string,
  position: CanvasPosition = DEFAULT_POSITION,
): Promise<void> {
  const pane = page.locator(".react-flow__pane");
  // boundingBox does not wait: wait for the pane first.
  await expect(pane).toBeVisible();
  const box = await pane.boundingBox();
  if (box === null) throw new Error("The canvas pane is not visible");
  await pane.dblclick({ position: { x: position.x - box.x, y: position.y - box.y } });
  // The new card opens in the inspector; floating editors may show other cards at the same time.
  const editor = page.getByTestId("inspector").getByTestId("card-editor");
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await page.keyboard.type(text);
  // Business wait: the editor debounce is 400 ms (design 9.1).
  await page.waitForTimeout(700);
}

/** The card node that shows this text. Use one unique marker per test. */
export function cardNode(page: Page, text: string): Locator {
  return page.getByTestId("card-node").filter({ hasText: text });
}

/** Right-clicks the card and waits for the card menu (feedback-1: the hover more button is gone). */
export async function openCardMenu(page: Page, text: string): Promise<void> {
  await cardNode(page, text).click({ button: "right" });
  await expect(page.getByTestId("card-menu")).toBeVisible();
}

/** Opens the card menu, then one of its submenus: Move or copy, Herdr or Robots. */
export async function openCardMenuGroup(page: Page, text: string, group: "menu-move" | "menu-herdr" | "menu-robots"): Promise<void> {
  await openCardMenu(page, text);
  await page.getByTestId(group).click();
}

/** Hovers a card so its hover buttons (color, copy) render, and returns the node. */
export async function hoverCard(page: Page, text: string): Promise<Locator> {
  const node = cardNode(page, text);
  await node.hover();
  return node;
}

/** Shows the archived cards on the canvas with the eye button of the canvas controls. */
export async function showArchivedCards(page: Page): Promise<void> {
  await page.getByTestId("canvas-archived-toggle").click();
  await expect(page.getByTestId("canvas-archived-toggle")).toHaveAttribute("aria-pressed", "true");
}

/** Creates the cards in one column (reading order equals creation order) and groups them with g. */
export async function groupCards(page: Page, texts: string[], origin: CanvasPosition): Promise<Locator> {
  for (const [index, text] of texts.entries()) {
    await createCard(page, text, { x: origin.x, y: origin.y + index * 180 });
  }
  await selectCards(page, texts);
  await page.keyboard.press("g");
  const frame = page.getByTestId("frame-node");
  await expect(frame).toBeVisible();
  return frame;
}

/** Drags a card with the mouse so its center ends at the target point (several steps). */
export async function dragCardTo(page: Page, text: string, target: CanvasPosition): Promise<void> {
  const box = await cardNode(page, text).boundingBox();
  if (box === null) throw new Error(`Card ${text} has no bounding box`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.mouse.up();
}

/** Clicks the first card, then Shift+clicks the next ones. Texts identify the cards. */
export async function selectCards(page: Page, texts: string[]): Promise<void> {
  const [first, ...rest] = texts;
  if (first === undefined) return;
  await cardNode(page, first).click();
  for (const text of rest) {
    await cardNode(page, text).click({ modifiers: ["Shift"] });
  }
}

/** Opens the command palette with Ctrl+K (design 5.6). */
export async function openPalette(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByTestId("command-palette")).toBeVisible();
}

/** Reads the clipboard through the browser API (permissions in playwright.config.ts). */
export async function readClipboard(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

/** Clicks an action button inside the toast (Undo, Show): the canvas has its own Undo button. */
export async function toastAction(page: Page, label: string): Promise<void> {
  await page.locator("[data-sonner-toast]").getByRole("button", { name: label }).click();
}

/**
 * The floating editor opens when the user leaves a page right after typing (owner decision: full window,
 * moved or closed by the user). Close it before clicking a button it may cover.
 */
export async function closeFloatingEditor(page: Page): Promise<void> {
  const close = page.getByTestId("floating-editor").getByTestId("floating-close");
  while ((await close.count()) > 0) await close.first().click();
}
