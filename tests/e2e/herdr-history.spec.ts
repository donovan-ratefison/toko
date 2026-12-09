// Herdr round 5 (change herdr-round-5, design 4): finish notification (H37), History tab (H38), Herdr sends in the
// running tasks indicator (H39). The fake Herdr world: see herdr-helpers.ts. Reply in a file is on (the default, H42):
// the replies are the text of reply.md. The reply card title is the first line of reply.md (H46): "Reply from <agent>
// in a file.".
// The fake agent replies 300 ms after the prompt (gotoHerdr), also when it is working: a send stays waiting only that
// long. The indicator test pauses the page clock (page.clock) to keep a send waiting. The finish toast and the bell
// line of a replied send: herdr.spec.ts.
import type { Locator, Page } from "@playwright/test";
import { cardNode, expect, test } from "./fixtures";
import {
  REPLY_TIMEOUT,
  addCard,
  clearSelection,
  gotoHerdr,
  herdrFake,
  notificationRow,
  openHerdrMode,
  openSendDialog,
  paneRow,
  pickAgent,
  selectedCard,
  sendByMenu,
  toast,
} from "./herdr-helpers";

function strip(page: Page, text: string): Locator {
  return cardNode(page, text).getByTestId("card-send-strip");
}

/** Sends the card to impl-invoice (w1:p1), and the agent becomes blocked while the dialog is open: Herdr refuses
 * the prompt, the send fails with "The agent is blocked.". No reply card. No Clear context first: the clear goes
 * before the send is stored, so its failure leaves no strip, and a busy agent queues the send (H49). The send waits
 * until the dialog shows the agent blocked: the finish toast reads the live pane (H56), so its action is always
 * Send when idle. */
async function sendToBlockedAgent(page: Page, text: string): Promise<void> {
  await openSendDialog(page, text);
  await pickAgent(page, "w1:p1");
  await page.getByTestId("herdr-send-reply-card").setChecked(false);
  await page.getByTestId("herdr-send-clear").setChecked(false);
  await herdrFake(page, "setStatus", null, "w1:p1", "blocked");
  // The local refresh runs every second.
  await expect(page.getByTestId("herdr-send-target").getByTestId("herdr-status-chip")).toHaveText("blocked", { timeout: 5000 });
  await page.getByTestId("herdr-send-confirm").click();
  await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();
  await expect(strip(page, text)).toHaveAttribute("data-status", "failed", { timeout: REPLY_TIMEOUT });
}

/** Opens the terminal preview of the agent with Show output on its sidebar row, then the History tab. */
async function openHistory(page: Page, paneId: string): Promise<Locator> {
  await openHerdrMode(page);
  const row = paneRow(page, paneId);
  await row.hover();
  await row.getByTestId("herdr-show-output").click();
  const preview = page
    .locator(`[data-testid="terminal-preview"][data-pane-id="${paneId}"]`)
    .filter({ has: page.getByTestId("terminal-preview-tab-history") });
  await expect(preview).toBeVisible();
  const tab = preview.getByTestId("terminal-preview-tab-history");
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(preview.getByTestId("agent-history")).toBeVisible();
  return preview;
}

test.describe("Herdr history and finish notification", () => {
  test("a failed send: a toast with the error and Send when idle, a red line in the bell that opens the card", async ({ page }) => {
    const text = "Failure marker H37";
    await gotoHerdr(page);
    await addCard(page, text, { x: 450, y: 250 });
    await sendToBlockedAgent(page, text);

    // One toast for the failure: the finish toast replaces "The send to ... failed".
    const failed = toast(page, `pi · impl-invoice failed: ${text}`);
    await expect(failed).toBeVisible();
    await expect(failed).toContainText("The agent is blocked.");
    await expect(toast(page, "The send to impl-invoice failed")).toHaveCount(0);
    await expect(page.getByTestId("notification-count")).toHaveText("1");

    // H56: the agent did not get the text and is blocked, so the toast offers Send when idle.
    await expect(failed.getByRole("button", { name: "Send when idle" })).toBeVisible();

    // The red line of the bell opens the sent card and marks the line read.
    await clearSelection(page);
    await page.getByTestId("notification-bell").click();
    const row = notificationRow(page, text);
    await expect(row).toHaveAttribute("data-kind", "agent");
    await expect(row).toHaveAttribute("data-unread", "true");
    await expect(row).toContainText("Failed · The agent is blocked.");
    await row.getByRole("button", { name: new RegExp(text) }).click();
    await expect(selectedCard(page)).toHaveCount(1);
    await expect(selectedCard(page)).toContainText(text);
    await expect(page.getByTestId("notification-count")).toHaveCount(0);
  });

  test("the History tab: rows with status and reply card, filter Failed, Show reply, Send again, empty state", async ({ page }) => {
    test.setTimeout(60_000);
    const replied = "History replied marker";
    const failedText = "History failed marker";
    await gotoHerdr(page);
    await addCard(page, replied, { x: 450, y: 200 });
    await addCard(page, failedText, { x: 450, y: 450 });
    await sendByMenu(page, replied, "w1:p1", { replyCard: true });
    await expect(cardNode(page, "Reply from impl-invoice")).toBeVisible({ timeout: REPLY_TIMEOUT });
    await sendToBlockedAgent(page, failedText);

    // impl-invoice is idle again: Send again opens the dialog (a blocked agent refuses it).
    await herdrFake(page, "setStatus", null, "w1:p1", "idle");
    const preview = await openHistory(page, "w1:p1");
    await expect(paneRow(page, "w1:p1")).toHaveAttribute("data-status", "idle", { timeout: 5000 });

    // Newest first, one day.
    const rows = preview.getByTestId("agent-history-row");
    await expect(rows).toHaveText([new RegExp(failedText), new RegExp(replied)]);
    await expect(preview.getByTestId("agent-history-day")).toHaveText(["Today"]);
    await expect(preview.getByTestId("agent-history-summary")).toHaveText("2 sends · 1 replied · 1 failed");
    const repliedRow = rows.filter({ hasText: replied });
    const failedRow = rows.filter({ hasText: failedText });
    await expect(repliedRow).toHaveAttribute("data-status", "replied");
    await expect(repliedRow).toContainText("Replied");
    await expect(repliedRow.getByTestId("agent-history-reply-link")).toHaveText("Reply from impl-invoice in a file.");
    await expect(failedRow).toHaveAttribute("data-status", "failed");
    await expect(failedRow).toContainText("Failed");
    await expect(failedRow).toContainText("The agent is blocked.");

    // Filter Failed, then All.
    await preview.getByTestId("agent-history-filter-failed").click();
    await expect(preview.getByTestId("agent-history-filter-failed")).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveAttribute("data-status", "failed");
    await preview.getByTestId("agent-history-filter-all").click();
    await expect(rows).toHaveCount(2);

    // The reply card link opens the reply card. Escape only: a click on the board would close the preview.
    await page.keyboard.press("Escape");
    await repliedRow.getByTestId("agent-history-reply-link").click();
    await expect(selectedCard(page)).toContainText("Reply from impl-invoice");

    // Show reply opens the saved reply in a second window (no Live mark, no tabs).
    await repliedRow.hover();
    await repliedRow.getByTestId("agent-history-show-reply").click();
    const reply = page.getByTestId("terminal-preview").filter({ hasNot: page.getByTestId("terminal-preview-live") });
    await expect(reply).toHaveCount(1);
    // Reply in a file is on by default (H42): the saved reply is the text of reply.md.
    await expect(reply.getByTestId("terminal-preview-body")).toContainText("Reply from impl-invoice in a file.");
    await reply.getByTestId("terminal-preview-close").click();
    await expect(reply).toHaveCount(0);

    // Send again opens the send dialog on this card and this agent.
    await failedRow.hover();
    await failedRow.getByTestId("agent-history-send-again").click();
    const dialog = page.getByTestId("herdr-send-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("herdr-send-title")).toHaveText(failedText);
    await expect(page.getByTestId("herdr-send-target")).toContainText("impl-invoice");
    await page.getByTestId("herdr-send-cancel").click();
    await expect(dialog).toBeHidden();
    await preview.getByTestId("terminal-preview-close").click();
    await expect(preview).toBeHidden();

    // An agent without a send: the empty state.
    const empty = await openHistory(page, "w2:p1");
    await expect(empty.getByTestId("agent-history-empty")).toHaveText("No sends to this agent yet.");
    await expect(empty.getByTestId("agent-history-row")).toHaveCount(0);
  });

  test("the running tasks indicator: a waiting send counts, Stop waiting asks first, an ended send opens its reply card", async ({ page }) => {
    test.setTimeout(60_000);
    const running = "Indicator running marker";
    const done = "Indicator done marker";
    // The fake clock runs at the real speed until pauseAt.
    await page.clock.install();
    await gotoHerdr(page);
    await addCard(page, running, { x: 450, y: 200 });
    await addCard(page, done, { x: 450, y: 450 });
    const indicator = page.getByTestId("robot-runs-indicator");
    await expect(indicator).toHaveCount(0);

    // Paused clock: the reply of the fake agent (a 300 ms timer) does not come, the send stays waiting.
    await openSendDialog(page, running);
    await pickAgent(page, "w1:p3");
    await page.getByTestId("herdr-send-reply-card").setChecked(false);
    // Clear context first would queue the Now send to the working claude (H49): the send must start and wait.
    await page.getByTestId("herdr-send-clear").setChecked(false);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.getByTestId("herdr-send-confirm").click();
    await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();
    await expect(strip(page, running)).toHaveAttribute("data-status", "waiting");

    await expect(indicator.getByRole("button", { name: "1 task running" })).toHaveText("1");
    await indicator.hover();
    const runningRow = page.locator('[data-testid="herdr-runs-row"][data-status="waiting"]');
    await expect(runningRow).toBeVisible();
    await expect(runningRow).toContainText(`claude · prompt-forger · ${running}`);
    await expect(runningRow).toContainText("running");

    // Stop waiting: Cancel keeps the wait, Stop waiting ends it.
    const stop = page.getByTestId("herdr-run-stop");
    const dialog = page.getByTestId("herdr-stop-waiting-dialog");
    await stop.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Stop waiting for this reply?");
    await expect(dialog).toContainText("Toko stops waiting. The agent keeps working in Herdr.");
    await page.getByTestId("herdr-stop-waiting-cancel").click();
    await expect(dialog).toBeHidden();
    await expect(strip(page, running)).toHaveAttribute("data-status", "waiting");
    await indicator.hover();
    await stop.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Stop waiting", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(strip(page, running)).toHaveAttribute("data-status", "stopped");
    // A stopped send is not a finished send: no row stays.
    await expect(indicator).toHaveCount(0);
    await page.clock.resume();

    // An ended send stays as done until it is opened; a click opens its reply card.
    await sendByMenu(page, done, "w1:p3", { replyCard: true, replyInFile: false, clearFirst: false });
    const doneRow = page.locator('[data-testid="herdr-runs-row"][data-status="replied"]');
    await expect(doneRow).toHaveCount(1, { timeout: REPLY_TIMEOUT });
    // H46: a screen reply takes its title from the first line of the reply.
    await expect(cardNode(page, `Reply from claude: ${done}`)).toBeVisible();
    await expect(indicator.getByRole("button", { name: "1 task done" })).toHaveText("1");
    await clearSelection(page);
    await indicator.hover();
    await expect(doneRow).toContainText(`claude · prompt-forger · ${done}`);
    await expect(doneRow).toContainText("done");
    await doneRow.click();
    await expect(selectedCard(page)).toContainText(`Reply from claude: ${done}`);
    await expect(doneRow).toHaveCount(0);
    await expect(indicator).toHaveCount(0);
  });
});
