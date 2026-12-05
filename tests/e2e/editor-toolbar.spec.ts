// Editor toolbar: bold, heading 2, bullet list, focus stays in the editor (feedback-1 design 5.4).
import { createCard, expect, gotoApp, test } from "./fixtures";

test("formats the selected word from the toolbar without losing the focus", async ({ page }) => {
  const marker = `Toolbar word ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  const editor = page.getByTestId("card-editor");
  await editor.click();

  // Select the whole body (one paragraph), then apply the formats.
  await page.keyboard.press("ControlOrMeta+a");

  await page.getByTestId("format-bold").click();
  await expect(editor.locator("strong")).toHaveText(marker);
  await expect(page.getByTestId("format-bold")).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toBeFocused();

  await page.getByTestId("format-h2").click();
  await expect(editor.locator("h2")).toHaveText(marker);
  await expect(editor.locator("h2 strong")).toHaveText(marker);
  // Ctrl+A selects the whole document: put the cursor inside the heading first.
  await editor.locator("h2").click();
  await expect(page.getByTestId("format-h2")).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toBeFocused();

  await page.getByTestId("format-bullet-list").click();
  await expect(editor.locator("ul li")).toHaveText(marker);
  await expect(page.getByTestId("format-bullet-list")).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toBeFocused();
});

test("task list: the toolbar button adds a checkbox, a click checks it", async ({ page }) => {
  const marker = `Task item ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  const editor = page.getByTestId("card-editor");
  await editor.click();

  await page.getByTestId("format-task-list").click();
  await expect(page.getByTestId("format-task-list")).toHaveAttribute("aria-pressed", "true");
  const item = editor.locator('ul[data-type="taskList"] li');
  // The li also holds the visually hidden label of the checkbox ("Task item checkbox for ..."): read the paragraph.
  await expect(item.locator("p")).toHaveText(marker);
  await expect(item).toHaveAttribute("data-checked", "false");

  await item.locator('input[type="checkbox"]').click();
  await expect(item).toHaveAttribute("data-checked", "true");
});

test("a typed file path stays text, Link and Remove link from the toolbar", async ({ page }) => {
  const marker = `Path ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  const editor = page.getByTestId("card-editor");
  await editor.click();

  // Before: "notes.md" became a link to http://notes.md.
  await page.keyboard.press("End");
  await page.keyboard.type(" docs/notes.md ");
  await expect(editor.locator("a")).toHaveCount(0);

  // No selection: no text to link.
  await expect(page.getByTestId("format-link")).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByTestId("format-link").click();
  await page.getByLabel("Paste a link").fill("https://example.com");
  await page.keyboard.press("Enter");
  await expect(editor.locator("a")).toHaveAttribute("href", "https://example.com");

  // On the link, the button removes it.
  await editor.locator("a").click();
  await expect(page.getByTestId("format-link")).toHaveAttribute("aria-label", "Remove link");
  await page.getByTestId("format-link").click();
  await expect(editor.locator("a")).toHaveCount(0);
});
