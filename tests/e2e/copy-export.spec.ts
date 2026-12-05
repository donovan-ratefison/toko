// Copy, export and import: clipboard formats, mark as sent, JSON round trip (T1, D2, spec mvp "Copy, export and import").
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cardNode, closeFloatingEditor, createCard, expect, gotoApp, readClipboard, test } from "./fixtures";

test("copies the card body and follows the copy settings", async ({ page }) => {
  const marker = `Copy target ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);
  await cardNode(page, marker).click();

  // Default format: Markdown.
  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(page.getByText("Copied as Markdown")).toBeVisible();
  expect(await readClipboard(page)).toBe(marker);

  // Switch the copy format to plain text in the settings (General tab).
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("settings-tab-general").click();
  await page.getByTestId("setting-copy-format").click();
  await page.getByRole("option", { name: "Plain text" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  // The settings page replaces the app sidebar: its own back button closes it.
  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  // Leaving the board after typing opened the card in the floating editor: it may cover the card.
  await closeFloatingEditor(page);
  await cardNode(page, marker).click();
  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(page.getByText("Copied as plain text")).toBeVisible();

  // Mark card as sent after copy (General tab).
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("settings-tab-general").click();
  const markSent = page.getByTestId("setting-mark-sent");
  await markSent.click();
  await expect(markSent).toBeChecked();
  // The settings page replaces the app sidebar: its own back button closes it.
  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  // Leaving the board after typing opened the card in the floating editor: it may cover the card.
  await closeFloatingEditor(page);
  await cardNode(page, marker).click();
  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(page.getByTestId("status-select")).toContainText("Sent");
});

test("exports all data, imports it in a fresh page, rejects an invalid file", async ({ page }) => {
  const marker = `Export target ${Date.now()}`;
  await gotoApp(page);
  await createCard(page, marker);

  const dir = await mkdtemp(join(tmpdir(), "toko-e2e-"));
  const exportPath = join(dir, "export.json");
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-page")).toBeVisible();
  await page.getByTestId("settings-tab-data").click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("export-all").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^toko-export-\d{4}-\d{2}-\d{2}\.json$/);
  await download.saveAs(exportPath);
  const exported = JSON.parse(await readFile(exportPath, "utf8")) as {
    app: string;
    cards: { bodyMd: string }[];
    boards: unknown[];
  };
  expect(exported.app).toBe("toko");
  // The seeded robot recipe cards are in the export too: count only the card of this test.
  expect(exported.cards.filter((card) => card.bodyMd === marker)).toHaveLength(1);

  // Import into a new page: a fresh, empty memory adapter.
  const page2 = await page.context().newPage();
  await gotoApp(page2);
  await page2.getByTestId("settings-button").click();
  await expect(page2.getByTestId("settings-page")).toBeVisible();
  await page2.getByTestId("settings-tab-data").click();
  const chooserPromise = page2.waitForEvent("filechooser");
  await page2.getByTestId("import-data").click();
  const chooser = await chooserPromise;
  await chooser.setFiles(exportPath);
  // The fresh page has its own seeded cards and ids: every exported card and board is new.
  await expect(page2.getByText(`Imported ${exported.cards.length} cards and ${exported.boards.length} boards`)).toBeVisible();
  await page2.getByTestId("settings-back").click();
  await expect(page2.getByTestId("settings-page")).toHaveCount(0);
  await page2.getByTestId("library-button").click();
  await expect(page2.getByTestId("library-row").filter({ hasText: marker })).toBeVisible();

  // A JSON file without the Toko format shows the error toast.
  const badPath = join(dir, "bad.json");
  await writeFile(badPath, JSON.stringify({ nope: true }), "utf8");
  // The library shows its own sidebar: the shortcut opens the settings.
  await page2.keyboard.press("ControlOrMeta+,");
  await expect(page2.getByTestId("settings-page")).toBeVisible();
  await page2.getByTestId("settings-tab-data").click();
  const badChooserPromise = page2.waitForEvent("filechooser");
  await page2.getByTestId("import-data").click();
  const badChooser = await badChooserPromise;
  await badChooser.setFiles(badPath);
  await expect(page2.getByText("The file is not a Toko export")).toBeVisible();
  await page2.close();
});
