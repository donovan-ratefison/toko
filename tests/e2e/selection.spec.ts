// Multi-selection toolbar and Arrange action (spec mvp "Multi-selection and frames", C12, C7).
import { cardNode, createCard, expect, gotoApp, selectCards, test } from "./fixtures";

test("selects two cards, arranges them by title and undoes", async ({ page }) => {
  const marker = Date.now();
  const lower = `Beta pick ${marker}`;
  const first = `Alpha pick ${marker}`;
  await gotoApp(page);
  // "Beta pick" is created above, "Alpha pick" below: the title order differs.
  await createCard(page, lower, { x: 600, y: 320 });
  await createCard(page, first, { x: 600, y: 540 });

  await selectCards(page, [lower, first]);
  const toolbar = page.getByTestId("selection-toolbar");
  await expect(toolbar).toBeVisible();
  await expect(toolbar).toContainText("2 selected");

  const rowOf = async (text: string): Promise<number> => {
    const box = await cardNode(page, text).boundingBox();
    if (box === null) throw new Error(`Card ${text} has no bounding box`);
    return Math.round(box.y);
  };
  expect(await rowOf(lower)).toBeLessThan(await rowOf(first));

  await page.getByTestId("toolbar-arrange").click();
  await page.getByTestId("toolbar-arrange-title").click();
  // "Alpha pick" sorts first: both cards share one row, Alpha on the left.
  await expect
    .poll(async () => {
      const boxA = await cardNode(page, first).boundingBox();
      const boxB = await cardNode(page, lower).boundingBox();
      if (boxA === null || boxB === null) return "missing";
      if (Math.round(boxA.y) !== Math.round(boxB.y)) return "different-rows";
      return boxA.x < boxB.x ? "sorted" : "wrong-order";
    })
    .toBe("sorted");

  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(async () => ((await rowOf(lower)) < (await rowOf(first)) ? "restored" : "changed"))
    .toBe("restored");
  await expect(toolbar).toBeVisible();
});
