// Herdr agent actions (change herdr-agent-actions, H49 to H52): Clear context first in the send dialog, the Agent
// group of the agent menus, the Switch model dialog, and the command field of the terminal preview. The fake Herdr
// world: see herdr-helpers.ts. The fake has no list of the commands it gets: the specs check the visible effect.
// /clear and /new empty the fake screen (the start screen has the line "$ cd <folder>"), `agent send-keys esc` makes
// a working agent idle, `pane run` writes "ran: <command>" on the screen. claude (w1:p3) works until a test sets it
// idle; its name is its folder, "prompt-forger".
import type { Locator, Page } from "@playwright/test";
import { cardNode, expect, test } from "./fixtures";
import {
  REPLY_TIMEOUT,
  addCard,
  confirmSend,
  gotoHerdr,
  openHerdrMode,
  openSendDialog,
  paneRow,
  pickAgent,
  sendByMenu,
  toast,
} from "./herdr-helpers";

/** The first line of the fake start screen. A clear removes it. */
const START_LINE = "$ cd ";

function strip(page: Page, text: string): Locator {
  return cardNode(page, text).getByTestId("card-send-strip");
}

/** Opens the terminal preview of the pane with Show output on its sidebar row (Output tab). */
async function openPreview(page: Page, paneId: string): Promise<Locator> {
  await openHerdrMode(page);
  const row = paneRow(page, paneId);
  await expect(row).toBeVisible({ timeout: 5000 });
  await row.hover();
  await row.getByTestId("herdr-show-output").click();
  const preview = page.locator(`[data-testid="terminal-preview"][data-pane-id="${paneId}"]`);
  await expect(preview).toBeVisible();
  return preview;
}

/** Opens the agent menu of the sidebar row with a right click. */
async function openRowMenu(page: Page, paneId: string): Promise<void> {
  const row = paneRow(page, paneId);
  await expect(row).toBeVisible({ timeout: 5000 });
  await row.click({ button: "right" });
  await expect(page.getByTestId("herdr-menu-show-output")).toBeVisible();
}

test.describe("Herdr agent actions", () => {
  test("Send to agent: Clear context first is checked for a new topic, shows /new and clears before the send", async ({ page }) => {
    const text = "Clear first marker A1";
    await gotoHerdr(page);
    await addCard(page, text);
    await openSendDialog(page, text);
    await pickAgent(page, "w1:p1");

    const clear = page.getByTestId("herdr-send-clear");
    const chip = page.getByTestId("herdr-send-clear-chip");
    await expect(clear).toBeChecked();
    await expect(chip).toHaveText("/new");
    await clear.setChecked(false);
    await expect(chip).toHaveCount(0);
    await clear.setChecked(true);
    await expect(chip).toHaveText("/new");

    // No reply card: it repeats the card text, and the card locator must stay unique.
    await confirmSend(page, { replyCard: false });
    // The clear comes first, then a pause of 1.5 s, then the prompt.
    await expect(toast(page, "Sent to impl-invoice.")).toBeVisible({ timeout: REPLY_TIMEOUT });
    await expect(strip(page, text)).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });

    // /new emptied the screen before the prompt: only the reply stays.
    const body = (await openPreview(page, "w1:p1")).getByTestId("terminal-preview-body");
    await expect(body).toContainText("Reply from impl-invoice", { timeout: 5000 });
    await expect(body).not.toContainText(START_LINE);
  });

  test("Clear context first to a working agent: When idle and Now both wait in the queue with a Clear badge", async ({ page }) => {
    const idle = "Clear idle marker B1";
    const now = "Clear now marker B2";
    await gotoHerdr(page);
    await addCard(page, idle, { x: 450, y: 250 });
    await addCard(page, now, { x: 450, y: 500 });

    await openSendDialog(page, idle);
    await pickAgent(page, "w1:p3");
    await expect(page.getByTestId("herdr-send-clear")).toBeChecked();
    await expect(page.getByTestId("herdr-send-clear-chip")).toHaveText("/clear");
    await confirmSend(page, { moment: "idle", replyCard: false });
    await expect(toast(page, "Queued for prompt-forger.")).toBeVisible();

    // Now with a clear: a clear can't go in the middle of a task, so the send waits in the queue (no send now).
    await sendByMenu(page, now, "w1:p3", { moment: "now", replyCard: false });
    await expect(strip(page, now)).toHaveAttribute("data-status", "scheduled");

    await openHerdrMode(page);
    await paneRow(page, "w1:p3").getByTestId("herdr-queue-badge").click();
    const preview = page.locator('[data-testid="terminal-preview"][data-pane-id="w1:p3"]');
    await expect(preview.getByTestId("terminal-preview-tab-queue")).toHaveAttribute("aria-selected", "true");
    const rows = preview.getByTestId("agent-queue-row");
    await expect(rows).toHaveCount(2);
    for (const title of [idle, now]) {
      const row = rows.filter({ hasText: title });
      await expect(row.getByTestId("agent-queue-moment")).toHaveText("When idle");
      await expect(row.getByTestId("agent-queue-clear")).toHaveText("Clear");
    }
  });

  test("the Agent group of the row menu: Clear context on an idle agent, Interrupt on a working agent", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrMode(page);

    await openRowMenu(page, "w1:p1");
    await expect(page.getByRole("menu").getByText("Agent", { exact: true })).toBeVisible();
    for (const id of ["clear", "compact", "model"]) {
      await expect(page.getByTestId(`herdr-menu-${id}`)).not.toHaveAttribute("aria-disabled", "true");
    }
    await expect(page.getByTestId("herdr-menu-interrupt")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("herdr-menu-agent-busy")).toHaveCount(0);
    await page.getByTestId("herdr-menu-clear").click();
    await expect(toast(page, "Context cleared · impl-invoice")).toBeVisible();

    // A working agent: only Interrupt is enabled.
    await openRowMenu(page, "w1:p3");
    await expect(page.getByTestId("herdr-menu-clear")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("herdr-menu-compact")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("herdr-menu-agent-busy")).toHaveText("The agent is working.");
    const interrupt = page.getByTestId("herdr-menu-interrupt");
    await expect(interrupt).not.toHaveAttribute("aria-disabled", "true");
    await interrupt.click();
    await expect(toast(page, "Interrupted · prompt-forger")).toBeVisible();
    // Esc stops the fake agent.
    await expect(paneRow(page, "w1:p3")).toHaveAttribute("data-status", "idle", { timeout: 5000 });
  });

  test("Model > Custom... switches the model, and the name goes first in the Recent list", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrMode(page);

    await openRowMenu(page, "w1:p1");
    await page.getByTestId("herdr-menu-model").click();
    await expect(page.getByTestId("herdr-menu-model-list")).toBeVisible();
    // pi has no default model names and no recent model yet.
    await expect(page.getByTestId("herdr-menu-model-option")).toHaveCount(0);
    await page.getByTestId("herdr-menu-model-custom").click();

    const dialog = page.getByTestId("herdr-model-dialog");
    await expect(dialog).toBeVisible();
    const confirm = page.getByTestId("herdr-model-confirm");
    await expect(confirm).toBeDisabled();
    const input = page.getByTestId("herdr-model-input");
    await input.fill("glm-5.3");
    await expect(confirm).toBeEnabled();
    await input.press("Enter");
    await expect(dialog).toBeHidden();
    // The toast comes after the pause of 1.5 s.
    await expect(toast(page, "Model switched to glm-5.3 · impl-invoice")).toBeVisible({ timeout: REPLY_TIMEOUT });

    await openRowMenu(page, "w1:p1");
    await page.getByTestId("herdr-menu-model").click();
    const option = page.getByTestId("herdr-menu-model-option");
    await expect(option).toHaveCount(1);
    await expect(option).toHaveText("glm-5.3");
    await expect(option).toHaveAttribute("aria-current", "true");
  });

  test("the command field of an agent preview sends the text, clears, recalls it with Arrow Up; the ... button has the Agent group", async ({ page }) => {
    await gotoHerdr(page);
    const preview = await openPreview(page, "w1:p1");
    const body = preview.getByTestId("terminal-preview-body");
    await expect(body).toContainText(START_LINE, { timeout: 5000 });

    const field = preview.getByTestId("terminal-preview-command");
    await expect(field).toHaveAttribute("placeholder", /^Message impl-invoice/);
    await field.fill("/clear");
    await field.press("Enter");
    await expect(field).toHaveValue("");
    // The fake agent takes /clear: the screen is empty.
    await expect(body).not.toContainText(START_LINE, { timeout: 5000 });
    await field.press("ArrowUp");
    await expect(field).toHaveValue("/clear");

    await preview.getByTestId("terminal-preview-actions").click();
    const menu = page.getByTestId("terminal-preview-actions-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId("herdr-menu-clear")).toBeVisible();
    await expect(menu.getByTestId("herdr-menu-interrupt")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });

  test("the command field of a plain terminal runs the command; the preview has no Agent actions", async ({ page }) => {
    await gotoHerdr(page);
    const preview = await openPreview(page, "w2:p2");
    const field = preview.getByTestId("terminal-preview-command");
    await expect(field).toHaveAttribute("placeholder", /^Run in /);
    await field.fill("git status");
    await field.press("Enter");
    await expect(field).toHaveValue("");
    await expect(preview.getByTestId("terminal-preview-body")).toContainText("ran: git status", { timeout: 5000 });
    await expect(preview.getByTestId("terminal-preview-actions")).toHaveCount(0);
  });

  test("Settings > General: Clear context for a new topic off leaves Clear context first unchecked", async ({ page }) => {
    const text = "Clear setting marker C1";
    await gotoHerdr(page);
    await page.getByTestId("settings-button").click();
    await page.getByTestId("settings-tab-general").click();
    const setting = page.getByTestId("herdr-clear-new-topics");
    await expect(setting).toBeChecked();
    await setting.click();
    await expect(setting).not.toBeChecked();
    await page.getByTestId("settings-back").click();
    await expect(page.getByTestId("canvas")).toBeVisible();

    await addCard(page, text);
    await openSendDialog(page, text);
    await pickAgent(page, "w1:p1");
    await expect(page.getByTestId("herdr-send-clear")).not.toBeChecked();
    await expect(page.getByTestId("herdr-send-clear-chip")).toHaveCount(0);
    await page.getByTestId("herdr-send-cancel").click();
    await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();
  });
});
