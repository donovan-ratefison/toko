// Tag styles: presets from Settings > Tags, the order rule, Reset style, favorites, board legend (change tag-styles).
import type { Locator, Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, test } from "./fixtures";

/** The card body: the tag style classes are on the first child of the card node. */
function cardBody(page: Page, text: string): Locator {
  return cardNode(page, text).locator(":scope > div:not(.react-flow__handle)");
}

/** The row of a tag in Settings > Tags. */
function tagRow(page: Page, name: string): Locator {
  return page.getByTestId("tags-row").filter({ hasText: name });
}

/** Creates new tags on the card of the inspector with the tag picker, then closes the picker. */
async function addNewTags(page: Page, names: string[]): Promise<void> {
  await page.getByTestId("add-tag-button").click();
  const picker = page.getByTestId("tag-picker");
  for (const name of names) {
    await picker.getByPlaceholder("Search or create tag...").fill(name);
    await page.getByRole("option", { name: `Create tag "${name}"` }).click();
  }
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
}

/** Opens Settings > Tags. Leaving the board after typing opens the floating editor: close it. */
async function openTagsSettings(page: Page): Promise<void> {
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-tags").click();
  await expect(page.getByTestId("settings-tags")).toBeVisible();
  await closeFloatingEditor(page);
}

/** Goes back from the settings page to the board and closes the floating editor. */
async function backToBoard(page: Page): Promise<void> {
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await closeFloatingEditor(page);
}

/** Selects the tag in Settings > Tags and applies a preset from the preset select. */
async function applyPreset(page: Page, name: string, preset: string): Promise<void> {
  await tagRow(page, name).getByTestId("tags-row-select").click();
  await expect(page.getByTestId("tag-name-input")).toHaveValue(name);
  await page.getByTestId("tag-style-preset").click();
  await page.getByRole("option", { name: new RegExp(`^${preset}`) }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(tagRow(page, name)).not.toContainText("No style");
}

/** A card with one new tag that has the preset style. Ends on the board. */
async function createStyledCard(page: Page, text: string, tagName: string, preset: string): Promise<void> {
  await createCard(page, text);
  await addNewTags(page, [tagName]);
  await openTagsSettings(page);
  await applyPreset(page, tagName, preset);
  await backToBoard(page);
}

test("the urgent preset from Settings > Tags gives the card the rail, the halo and the sticker", async ({ page }) => {
  const marker = Date.now();
  const text = `Urgent card ${marker}`;
  await gotoApp(page);
  await createStyledCard(page, text, `urgent${marker}`, "urgent");
  const body = cardBody(page, text);
  await expect(body).toHaveClass(/\bctr-rail\b/);
  await expect(body).toHaveClass(/\bctr-halo\b/);
  await expect(body).toHaveClass(/\bmark-sticker\b/);
});

test("the higher tag wins the silhouette, a reorder changes it, Ctrl+Z puts it back", async ({ page }) => {
  const marker = Date.now();
  const text = `Order card ${marker}`;
  const note = `note${marker}`;
  const reply = `reply${marker}`;
  await gotoApp(page);
  await createCard(page, text);
  // A new tag goes to the end of the list: note is above reply.
  await addNewTags(page, [note, reply]);
  await openTagsSettings(page);
  await applyPreset(page, note, "note");
  await applyPreset(page, reply, "reply");
  await backToBoard(page);
  const body = cardBody(page, text);
  await expect(body).toHaveClass(/\bsil-note\b/);
  await expect(body).not.toHaveClass(/\bsil-bubble-left\b/);

  // Alt+Up moves reply above note.
  await openTagsSettings(page);
  const replySelect = tagRow(page, reply).getByTestId("tags-row-select");
  await replySelect.focus();
  await page.keyboard.press("Alt+ArrowUp");
  const replyFirst = async (): Promise<boolean> => {
    const rows = await page.getByTestId("tags-row").allTextContents();
    return rows.findIndex((row) => row.includes(reply)) < rows.findIndex((row) => row.includes(note));
  };
  await expect.poll(replyFirst).toBe(true);
  await expect(replySelect).toBeFocused();
  await backToBoard(page);
  await expect(body).toHaveClass(/\bsil-bubble-left\b/);
  await expect(body).not.toHaveClass(/\bsil-note\b/);

  // Undo outside a text field: the card node has the focus, not the editor.
  await cardNode(page, text).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(body).toHaveClass(/\bsil-note\b/);
  await expect(body).not.toHaveClass(/\bsil-bubble-left\b/);
});

test("Reset style puts the card back to the look without a style", async ({ page }) => {
  const marker = Date.now();
  const text = `Reset card ${marker}`;
  const tagName = `reset${marker}`;
  await gotoApp(page);
  await createStyledCard(page, text, tagName, "urgent");
  const body = cardBody(page, text);
  await expect(body).toHaveClass(/\bfxc\b/);

  await openTagsSettings(page);
  await tagRow(page, tagName).getByTestId("tags-row-select").click();
  const reset = page.getByTestId("tag-style-reset");
  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(tagRow(page, tagName)).toContainText("No style");
  await backToBoard(page);
  await expect(body).not.toHaveClass(/\bfxc\b/);
  await expect(body).not.toHaveClass(/\bctr-rail\b/);
  await expect(body).not.toHaveClass(/\bmark-sticker\b/);
});

test("the star in the tag picker makes a favorite without a pick, the picker shows it first", async ({ page }) => {
  const text = `Favorite card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, text);
  // The browser version creates prompt-footer and prompt-header: name order puts prompt-header second.
  await page.getByTestId("add-tag-button").click();
  const picker = page.getByTestId("tag-picker");
  await expect(picker.getByTestId("tag-option").first()).toContainText("prompt-footer");
  await expect(picker.getByText("Favorites", { exact: true })).toHaveCount(0);
  const option = picker.getByTestId("tag-option").filter({ hasText: "prompt-header" });
  await option.hover();
  const star = option.getByTestId("tag-favorite-toggle");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  // The star click did not add the tag to the card.
  await expect(cardNode(page, text).getByTestId("tag-chip")).toHaveCount(0);

  await page.getByTestId("add-tag-button").click();
  await expect(picker.getByTestId("tag-option").first()).toContainText("prompt-header");
  const favorites = picker.getByRole("group", { name: "Favorites" }).getByTestId("tag-option");
  await expect(favorites).toHaveCount(1);
  await expect(favorites).toContainText("prompt-header");
  await expect(picker.getByRole("group", { name: "All tags" }).getByTestId("tag-option").first()).toContainText(
    "prompt-footer",
  );
});

test("the board legend highlights the cards of a tag on hover and keeps its collapsed state", async ({ page }) => {
  const marker = Date.now();
  const styled = `Legend card ${marker}`;
  const plain = `Plain card ${marker}`;
  const tagName = `legend${marker}`;
  await gotoApp(page);
  // No styled tag on the board: no legend.
  await expect(page.getByTestId("board-legend")).toHaveCount(0);
  await createStyledCard(page, styled, tagName, "mail");
  await createCard(page, plain, { x: 650, y: 650 });

  const legend = page.getByTestId("board-legend");
  await expect(legend).toBeVisible();
  const row = legend.getByTestId("board-legend-row");
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAccessibleName(`${tagName}: 1 card`);

  // Hover on the row: the cards of the tag stand out, the other cards dim.
  await row.hover();
  await expect(cardNode(page, styled)).toHaveAttribute("data-highlight", "match");
  await expect(cardNode(page, plain)).toHaveAttribute("data-highlight", "dim");
  await expect(cardNode(page, plain)).toHaveCSS("opacity", "0.2");
  // The pointer leaves the row: the cards show as before.
  const toggle = legend.getByTestId("board-legend-toggle");
  await toggle.hover();
  await expect(cardNode(page, styled)).not.toHaveAttribute("data-highlight");
  await expect(cardNode(page, plain)).not.toHaveAttribute("data-highlight");

  // Collapse, reload: the legend of a new styled board stays collapsed.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await createStyledCard(page, `${styled} again`, `${tagName}b`, "mail");
  await expect(legend).toBeVisible();
  await expect(legend.getByTestId("board-legend-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(row).toHaveCount(0);
});
