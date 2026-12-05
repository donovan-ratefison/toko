// Sidebar and inspector: drag resize, keyboard resize, clamps, widths kept after reload (design 5.3).
import { createCard, expect, gotoApp, test } from "./fixtures";

test("resizes the inspector by dragging its edge and keeps the width after a reload", async ({
  page,
}) => {
  const marker = `Wide card ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  const handle = page.getByTestId("inspector-resize");
  const before = Number(await handle.getAttribute("aria-valuenow"));
  const box = await handle.boundingBox();
  if (box === null) throw new Error("The inspector resize handle is not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Drag left: the inspector grows.
  await page.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  const after = Number(await handle.getAttribute("aria-valuenow"));
  expect(Math.abs(after - before - 100)).toBeLessThanOrEqual(4);

  // The width is a setting: it comes back when the inspector reopens after a reload.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await createCard(page, `Reopen ${marker}`);
  await expect(page.getByTestId("inspector-resize")).toHaveAttribute("aria-valuenow", String(after));
});

test("resizes the sidebar with the keyboard and clamps to the min and max", async ({ page }) => {
  await gotoApp(page);
  const handle = page.getByTestId("sidebar-resize");
  await handle.focus();
  const before = Number(await handle.getAttribute("aria-valuenow"));

  // One arrow step is 16 px.
  await page.keyboard.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", String(before + 16));
  await page.keyboard.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", String(before));

  await page.keyboard.press("End");
  const max = Number(await handle.getAttribute("aria-valuemax"));
  await expect(handle).toHaveAttribute("aria-valuenow", String(max));
  await page.keyboard.press("Home");
  const min = Number(await handle.getAttribute("aria-valuemin"));
  await expect(handle).toHaveAttribute("aria-valuenow", String(min));
});

test("keeps the sidebar width after a reload", async ({ page }) => {
  await gotoApp(page);
  const handle = page.getByTestId("sidebar-resize");
  await handle.focus();
  await page.keyboard.press("End");
  const max = Number(await handle.getAttribute("aria-valuemax"));
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.getByTestId("sidebar-resize")).toHaveAttribute("aria-valuenow", String(max));
});
