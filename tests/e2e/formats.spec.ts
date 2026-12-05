// Formats: library preview renders Markdown, Copy puts HTML and Markdown on the clipboard, sidebar counts (UI feedback 2).
import { cardNode, createCard, expect, gotoApp, test } from "./fixtures";

test("the library panel editor shows bold text and lists", async ({ page }) => {
  const marker = `Formats card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  // Markdown input rules: **word** becomes bold, "- " starts a list.
  await page.keyboard.press("Enter");
  await page.keyboard.type("Use **strong** words\n- first item\nsecond item");
  // Business wait: the editor debounce is 400 ms.
  await page.waitForTimeout(700);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+l");
  await page.getByTestId("library-row").filter({ hasText: marker }).click();
  const body = page.getByTestId("library-preview").getByTestId("card-editor");
  await expect(body.locator("strong")).toHaveText("strong");
  await expect(body.locator("ul li")).toHaveCount(2);
});

test("the copy button puts Markdown and HTML on the clipboard", async ({ page }) => {
  const marker = `Rich copy ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Keep **this** bold");
  await page.waitForTimeout(700);
  await cardNode(page, marker).hover();
  await cardNode(page, marker).getByTestId("card-copy").click();
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Copied as Markdown" });
  await expect(toast).toBeVisible();
  // The copy toast shows a small green check.
  await expect(toast.locator("svg.text-emerald-600")).toBeVisible();
  const clipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const text = await (await item.getType("text/plain")).text();
    const html = item.types.includes("text/html") ? await (await item.getType("text/html")).text() : "";
    return { text, html };
  });
  expect(clipboard.text).toContain("**this**");
  expect(clipboard.html).toContain("<strong>this</strong>");
});

test("a sidebar count hides while its actions button shows", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, `Count card ${Date.now()}`);
  // The sidebar row, not the board switcher of the top bar.
  const row = page.getByTestId("board-item").first();
  const count = row.locator("span").filter({ hasText: /^\d+$/ });
  await expect(count).toBeVisible();
  await row.hover();
  await expect(page.getByTestId("board-actions").first()).toBeVisible();
  await expect(count).toBeHidden();
});

test("choosing a color keeps the selection and the inspector like the copy button", async ({ page }) => {
  const marker = Date.now();
  const colored = `Colored card ${marker}`;
  const selected = `Selected card ${marker}`;
  await gotoApp(page);
  await createCard(page, colored, { x: 420, y: 320 });
  await createCard(page, selected, { x: 780, y: 320 });
  const title = page.getByLabel("Card title");
  await expect(title).toHaveValue(selected);
  await cardNode(page, colored).hover();
  await cardNode(page, colored).getByTestId("card-color").click();
  await page.getByTestId("color-picker").getByTestId("color-option-orange").click();
  await expect(page.getByTestId("color-picker")).toBeHidden();
  await expect(cardNode(page, colored).locator(":scope > div:not(.react-flow__handle)")).toHaveClass(/surface-orange/);
  // The colored card is not selected and the inspector still shows the other card.
  await expect(page.locator(".react-flow__node.selected").filter({ has: cardNode(page, colored) })).toHaveCount(0);
  await expect(title).toHaveValue(selected);
});
