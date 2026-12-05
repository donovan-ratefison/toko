// Images: a paste in the editor lists the image under the tags; a paste on the canvas creates an image card.
import type { Locator, Page } from "@playwright/test";
import { createCard, expect, gotoApp, test, toastAction } from "./fixtures";

// A 1 by 1 PNG.
const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAMAASsJTYQAAAAASUVORK5CYII=";

/** Dispatches a paste of one PNG file and no text, as a screenshot tool puts it on the clipboard. */
async function pasteImage(target: Locator): Promise<void> {
  await target.evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "shot.png", { type: "image/png" }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, PNG_BASE64);
}

test("an image pasted in the editor is listed under the tags, its own button copies it, removing it can be undone", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, `Image card ${Date.now()}`);
  const inspector = page.getByTestId("inspector");
  await pasteImage(inspector.getByTestId("card-editor"));
  await expect(inspector.getByTestId("card-image")).toHaveCount(1);
  await expect(page.getByTestId("card-image-thumb")).toHaveCount(1);

  await inspector.getByTestId("card-image").hover();
  await inspector.getByTestId("card-image-copy").click();
  await expect(page.getByText("Image copied")).toBeVisible();

  await inspector.getByTestId("card-image").hover();
  await inspector.getByTestId("card-image-remove").click();
  await expect(inspector.getByTestId("card-image")).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(inspector.getByTestId("card-image")).toHaveCount(1);
});

test("an image pasted on the canvas creates a card with the image and no text", async ({ page }) => {
  await gotoApp(page);
  await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
  await pasteImage(page.locator("body"));
  const card = page.getByTestId("card-node").filter({ has: page.getByTestId("card-image-thumb") });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Untitled");
  // The new empty card opens with the cursor in the editor: leave it so Ctrl+Z undoes the app action.
  await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card).toHaveCount(0);
});

test("Add image picks image files and lists them under the tags", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, `File image card ${Date.now()}`);
  const inspector = page.getByTestId("inspector");
  const file = { mimeType: "image/png", buffer: Buffer.from(PNG_BASE64, "base64") };
  await inspector.getByTestId("add-image-input").setInputFiles([
    { name: "one.png", ...file },
    { name: "two.png", ...file },
  ]);
  await expect(inspector.getByTestId("card-image")).toHaveCount(2);
  await expect(inspector.getByTestId("card-image-copy")).toHaveCount(2);
});

test("a click on an image opens the viewer: the wheel zooms, arrows go to the next image, Escape closes", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, `Viewer card ${Date.now()}`);
  const inspector = page.getByTestId("inspector");
  const file = { mimeType: "image/png", buffer: Buffer.from(PNG_BASE64, "base64") };
  await inspector.getByTestId("add-image-input").setInputFiles([
    { name: "one.png", ...file },
    { name: "two.png", ...file },
  ]);
  await expect(inspector.getByTestId("card-image")).toHaveCount(2);
  await inspector.getByTestId("card-image-open").first().click();

  const viewer = page.getByTestId("image-viewer");
  await expect(viewer).toBeVisible();
  await expect(viewer.getByTestId("image-viewer-counter")).toHaveText("1 / 2");
  await expect(viewer.getByTestId("image-viewer-prev")).toBeDisabled();
  await expect(viewer.getByTestId("image-viewer-zoom")).toHaveText("100%");
  const box = await viewer.getByTestId("image-viewer-image").boundingBox();
  if (box === null) throw new Error("The viewer image is not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect(viewer.getByTestId("image-viewer-zoom")).not.toHaveText("100%");

  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByTestId("image-viewer-counter")).toHaveText("2 / 2");
  await expect(viewer.getByTestId("image-viewer-zoom")).toHaveText("100%");
  await viewer.getByTestId("image-viewer-prev").click();
  await expect(viewer.getByTestId("image-viewer-counter")).toHaveText("1 / 2");

  // Escape closes the viewer only: the inspector stays open.
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(inspector).toBeVisible();
});

/** Types of the first clipboard item, after the clipboard was emptied with a text. */
async function clipboardTypes(page: Page): Promise<string[]> {
  return page.evaluate(async () => (await navigator.clipboard.read())[0]?.types.slice() ?? []);
}

async function clearClipboard(page: Page): Promise<void> {
  await page.evaluate(() => navigator.clipboard.writeText("cleared"));
}

test("the image of a card on the canvas has Copy and Preview buttons; the viewer copies the image shown", async ({ page }) => {
  await gotoApp(page);
  await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
  await pasteImage(page.locator("body"));
  const thumb = page.getByTestId("card-image-thumb");
  await expect(thumb).toHaveCount(1);

  await clearClipboard(page);
  // The button layer covers the image: the click moves the pointer over it and shows the buttons.
  await page.getByTestId("card-thumb-copy").click();
  await expect.poll(() => clipboardTypes(page)).toContain("image/png");

  // The button layer covers the image: the click moves the pointer over it and shows the buttons.
  await page.getByTestId("card-thumb-preview").click();
  const viewer = page.getByTestId("image-viewer");
  await expect(viewer).toBeVisible();
  await clearClipboard(page);
  await viewer.getByTestId("image-viewer-copy").click();
  await expect.poll(() => clipboardTypes(page)).toContain("image/png");
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
});
