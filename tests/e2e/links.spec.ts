// Links between two cards: drag from the card handle (a detective string by default), then style, label, color and delete.
import type { Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, selectCards, test, toastAction } from "./fixtures";

/** Clicks the middle of the link path: a detective string sags, so the center of its box is not on the string. */
async function clickLink(page: Page, button: "left" | "right"): Promise<void> {
  const middle = await page
    .getByTestId("link-edge")
    .locator("path.react-flow__edge-path")
    .evaluate((element) => {
      const path = element as SVGPathElement;
      const point = path.getPointAtLength(path.getTotalLength() / 2);
      const matrix = path.getScreenCTM();
      if (matrix === null) throw new Error("The link path is not drawn");
      return { x: point.x * matrix.a + point.y * matrix.c + matrix.e, y: point.x * matrix.b + point.y * matrix.d + matrix.f };
    });
  await page.mouse.click(middle.x, middle.y, { button });
}

async function rightClickLink(page: Page): Promise<void> {
  await clickLink(page, "right");
}

async function linkTwoCards(page: Page, first: string, second: string): Promise<void> {
  await createCard(page, first, { x: 450, y: 400 });
  await createCard(page, second, { x: 850, y: 400 });
  await closeFloatingEditor(page);
  await selectCards(page, [first, second]);
  await cardNode(page, second).click({ button: "right" });
  await page.getByTestId("menu-link").click();
  await expect(page.getByTestId("link-edge")).toHaveCount(1);
}

test("a drag from the card handle links two cards with a detective string; the menu changes the style and deletes", async ({ page }) => {
  const marker = Date.now();
  const [left, right] = [`Left link ${marker}`, `Right link ${marker}`];
  await gotoApp(page);
  await createCard(page, left, { x: 450, y: 400 });
  await createCard(page, right, { x: 850, y: 400 });
  await closeFloatingEditor(page);

  await cardNode(page, left).hover();
  const from = await cardNode(page, left).getByTestId("card-link-handle").boundingBox();
  const to = await cardNode(page, right).boundingBox();
  if (from === null || to === null) throw new Error("The handle or the target card is not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  const edge = page.getByTestId("link-edge");
  await expect(edge).toHaveCount(1);
  await expect(edge).toHaveAttribute("data-style", "detective");

  await rightClickLink(page);
  await page.getByTestId("link-delete").click();
  await expect(edge).toHaveCount(0);
  await toastAction(page, "Undo");
  await expect(edge).toHaveCount(1);

  await rightClickLink(page);
  await page.getByTestId("link-style-arrow").click();
  await expect(edge).toHaveAttribute("data-style", "arrow");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(edge).toHaveAttribute("data-style", "detective");
});

test("Link cards from the card menu links two selected cards once", async ({ page }) => {
  const marker = Date.now();
  await gotoApp(page);
  await linkTwoCards(page, `First link ${marker}`, `Second link ${marker}`);
});

test("the link menu sets a label in the middle of the string and a color", async ({ page }) => {
  const marker = Date.now();
  await gotoApp(page);
  await linkTwoCards(page, `Label first ${marker}`, `Label second ${marker}`);

  await rightClickLink(page);
  await page.getByTestId("link-edit-label").click();
  await page.getByTestId("link-label-input").fill("depends on");
  await page.getByTestId("link-label-save").click();
  // The dialog fades out: wait until it is gone before looking at what is on top.
  await expect(page.getByTestId("link-label-dialog")).toBeHidden();
  const label = page.getByTestId("link-label");
  await expect(label).toHaveText("depends on");
  // Nothing covers the label.
  const onTop = await label.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    if (top !== null && element.contains(top)) return "label";
    return top === null ? "nothing" : top.outerHTML.slice(0, 160);
  });
  expect(onTop).toBe("label");

  // A right-click on the label opens the link menu too.
  await label.click({ button: "right" });
  await page.getByTestId("link-color").click();
  await page.getByTestId("link-color-blue").click();
  const edge = page.getByTestId("link-edge");
  await expect(edge).toHaveAttribute("data-color", "blue");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(edge).toHaveAttribute("data-color", "default");

  // A double-click on the label edits it; an empty label removes it.
  await label.dblclick();
  await page.getByTestId("link-label-input").fill("");
  await page.getByTestId("link-label-save").click();
  await expect(label).toHaveCount(0);
});

test("a drag from the end dot of a selected link moves this end to another card; Ctrl+Z puts it back", async ({ page }) => {
  const marker = Date.now();
  const [first, second, third] = [`End A ${marker}`, `End B ${marker}`, `End C ${marker}`];
  await gotoApp(page);
  await linkTwoCards(page, first, second);
  await createCard(page, third, { x: 650, y: 650 });
  await closeFloatingEditor(page);
  const placementOf = (text: string) => cardNode(page, text).evaluate((element) => element.closest(".react-flow__node")?.getAttribute("data-id"));
  const [a, b, c] = [await placementOf(first), await placementOf(second), await placementOf(third)];
  // React Flow names the edge by its two nodes.
  const edge = page.locator(".react-flow__edge");
  await expect(edge).toHaveAttribute("aria-label", `Edge from ${a} to ${b}`);

  await clickLink(page, "left");
  const end = page.getByTestId("link-end-to");
  await expect(end).toBeVisible();
  await expect(page.getByTestId("link-end-from")).toBeVisible();
  const from = await end.boundingBox();
  const to = await cardNode(page, third).boundingBox();
  if (from === null || to === null) throw new Error("The end dot or the target card is not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await expect(page.getByTestId("link-end-drag")).toBeVisible();
  await page.mouse.up();
  await expect(edge).toHaveAttribute("aria-label", `Edge from ${a} to ${c}`);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(edge).toHaveAttribute("aria-label", `Edge from ${a} to ${b}`);
});
