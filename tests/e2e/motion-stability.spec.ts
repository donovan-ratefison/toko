// Nothing jumps back: card and frame drops, frame resize, color picker, top bar (UI feedback 2).
import type { Page } from "@playwright/test";
import { cardNode, createCard, expect, gotoApp, groupCards, test } from "./fixtures";

/** Samples a value on every animation frame for a duration, in the page. */
async function sampleFrames(page: Page, selector: string, read: "transform" | "rect", ms: number): Promise<string[]> {
  return page.evaluate(
    ({ selector, read, ms }) =>
      new Promise<string[]>((resolve) => {
        const samples: string[] = [];
        const end = performance.now() + ms;
        const step = (): void => {
          const element = document.querySelector<HTMLElement>(selector);
          if (element !== null) {
            const rect = element.getBoundingClientRect();
            samples.push(read === "transform" ? element.style.transform : `${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.width)},${Math.round(rect.height)}`);
          }
          if (performance.now() < end) requestAnimationFrame(step);
          else resolve(samples);
        };
        step();
      }),
    { selector, read, ms },
  );
}

test("a dropped card never shows its old position again", async ({ page }) => {
  const marker = `Steady card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker, { x: 500, y: 300 });
  const node = page.locator(".react-flow__node").filter({ has: cardNode(page, marker) });
  const id = await node.getAttribute("data-id");
  const before = await node.evaluate((element) => (element as HTMLElement).style.transform);
  const box = await cardNode(page, marker).boundingBox();
  if (box === null || id === null) throw new Error("no card");
  await page.mouse.move(box.x + 40, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 240, box.y + 210, { steps: 10 });
  const sampling = sampleFrames(page, `.react-flow__node[data-id="${id}"]`, "transform", 800);
  await page.mouse.up();
  const samples = await sampling;
  const after = samples[samples.length - 1];
  expect(after).not.toBe(before);
  // Samples taken after the release: the old transform must never come back.
  expect(samples.slice(1)).not.toContain(before);
});

test("a dropped frame never shows its old position again", async ({ page }) => {
  const marker = Date.now();
  await gotoApp(page);
  const frame = await groupCards(page, [`Frame one ${marker}`, `Frame two ${marker}`], { x: 520, y: 260 });
  await page.getByTestId("frame-title-input").press("Enter");
  const handle = frame.getByTestId("frame-title");
  const flowNode = page.locator(".react-flow__node-frame");
  const before = await flowNode.evaluate((element) => (element as HTMLElement).style.transform);
  const box = await handle.boundingBox();
  if (box === null) throw new Error("no frame title");
  await page.mouse.move(box.x + box.width + 40, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 140, box.y + 120, { steps: 10 });
  const sampling = sampleFrames(page, ".react-flow__node-frame", "transform", 800);
  await page.mouse.up();
  const samples = await sampling;
  expect(samples[samples.length - 1]).not.toBe(before);
  expect(samples.slice(1)).not.toContain(before);
});

test("a frame resize never jumps back to its old size", async ({ page }) => {
  const marker = Date.now();
  await gotoApp(page);
  const frame = await groupCards(page, [`Wide one ${marker}`, `Wide two ${marker}`, `Wide three ${marker}`], { x: 520, y: 260 });
  await page.getByTestId("frame-title-input").press("Enter");
  await page.getByTestId("frame-title").click();
  const handle = frame.locator(".react-flow__resize-control.line.right");
  const start = await frame.boundingBox();
  const handleBox = await handle.boundingBox();
  if (start === null || handleBox === null) throw new Error("no frame");
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  const sampling = sampleFrames(page, '[data-testid="frame-node"]', "rect", 1500);
  await page.mouse.move(handleBox.x - 300, handleBox.y + handleBox.height / 2, { steps: 20 });
  await page.mouse.up();
  const widths = (await sampling).map((sample) => Number(sample.split(",")[2]));
  const final = widths[widths.length - 1];
  expect(final).toBeLessThan(Math.round(start.width) - 100);
  // The width only goes down while the handle moves left: no flash of the old width after it started to shrink.
  const firstSmaller = widths.findIndex((width) => width < Math.round(start.width) - 2);
  expect(firstSmaller).toBeGreaterThanOrEqual(0);
  expect(widths.slice(firstSmaller).some((width) => width >= Math.round(start.width) - 2)).toBe(false);
});

test("the color picker stays in place while the mouse moves inside it", async ({ page }) => {
  const marker = `Picker card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker, { x: 500, y: 320 });
  await cardNode(page, marker).hover();
  await cardNode(page, marker).getByTestId("card-color").click();
  const picker = page.getByTestId("color-picker");
  await expect(picker).toBeVisible();
  // The popover content zooms in when it opens: measure its popper wrapper, which only moves with its anchor.
  const wrapper = page.locator("[data-radix-popper-content-wrapper]").filter({ has: picker });
  const first = await wrapper.boundingBox();
  if (first === null) throw new Error("no picker");
  // Leave the card and move across the picker: the card hover buttons are no longer hovered.
  for (const [dx, dy] of [[5, 5], [first.width - 5, 5], [first.width / 2, first.height - 5], [5, first.height - 5]]) {
    await page.mouse.move(first.x + dx, first.y + dy, { steps: 4 });
    const box = await wrapper.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.abs((box?.x ?? 0) - first.x)).toBeLessThanOrEqual(1);
    expect(Math.abs((box?.y ?? 0) - first.y)).toBeLessThanOrEqual(1);
  }
  await picker.getByTestId("color-option-teal").click();
  await expect(picker).toBeHidden();
  await expect(cardNode(page, marker).locator(":scope > div:not(.react-flow__handle)")).toHaveClass(/surface-teal/);
});

test("the search field does not move when the save state changes", async ({ page }) => {
  await gotoApp(page);
  const search = page.getByTestId("search-trigger");
  const saved = await search.boundingBox();
  await createCard(page, "Status probe");
  await page.keyboard.type(" more text");
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "pending");
  const pending = await search.boundingBox();
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved");
  const after = await search.boundingBox();
  expect(pending?.x).toBe(saved?.x);
  expect(after?.x).toBe(saved?.x);
});

test("the color picker closes on a click on the board or another card, and does not jump when a color is chosen", async ({ page }) => {
  const marker = Date.now();
  const first = `Close A ${marker}`;
  const second = `Close B ${marker}`;
  await gotoApp(page);
  await createCard(page, first, { x: 420, y: 320 });
  await createCard(page, second, { x: 780, y: 320 });
  const picker = page.getByTestId("color-picker");
  const openPicker = async (): Promise<void> => {
    await cardNode(page, first).hover();
    await cardNode(page, first).getByTestId("card-color").click();
    await expect(picker).toBeVisible();
  };
  await openPicker();
  await page.mouse.click(600, 700);
  await expect(picker).toBeHidden();

  await openPicker();
  const box = await cardNode(page, second).boundingBox();
  if (box === null) throw new Error("no card");
  await page.mouse.click(box.x + 20, box.y + box.height - 6);
  await expect(picker).toBeHidden();

  // Choosing a color: while the picker closes, it never moves (no slide to the top left corner).
  await openPicker();
  const start = await page.locator("[data-radix-popper-content-wrapper]").filter({ has: picker }).boundingBox();
  const sampling = sampleFrames(page, "[data-radix-popper-content-wrapper]", "rect", 500);
  await picker.getByTestId("color-option-blue").click();
  const xs = (await sampling).map((sample) => Number(sample.split(",")[0]));
  expect(xs.every((x) => Math.abs(x - (start?.x ?? 0)) <= 1)).toBe(true);
  await expect(picker).toBeHidden();
});

test("no drop marker outside a frame whose row is full", async ({ page }) => {
  const marker = Date.now();
  const members = [`Full one ${marker}`, `Full two ${marker}`, `Full three ${marker}`];
  const extra = `Extra card ${marker}`;
  await gotoApp(page);
  const frame = await groupCards(page, members, { x: 520, y: 240 });
  await page.getByTestId("frame-title-input").press("Enter");
  await createCard(page, extra, { x: 420, y: 760 });
  // The third column sits under the inspector: fit the view, off-screen nodes are not rendered.
  await page.getByRole("button", { name: "Fit view" }).click();
  const last = await cardNode(page, members[2]).boundingBox();
  const source = await cardNode(page, extra).boundingBox();
  if (last === null || source === null) throw new Error("no card");
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  // Past the right half of the last card: the insertion slot is a new row, below the frame as drawn.
  await page.mouse.move(last.x + last.width - 10, last.y + last.height / 2, { steps: 12 });
  await expect(frame).toHaveClass(/ring-2/);
  await expect(page.getByTestId("frame-drop-marker")).toHaveCount(0);
  await page.mouse.up();
});
