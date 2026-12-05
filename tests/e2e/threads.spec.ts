// Threads view: the agent conversations of the last 14 days as a chat (threadSummaries and threadOf of
// src/herdr/mobile-thread.ts). The fake Herdr world and the shared helpers: see herdr-helpers.ts. A thread is a card
// sent to impl-invoice (w1:p1, idle) and its reply card ("Reply from impl-invoice in a file.", the reply.md of the fake).
// The reply box text is a draft card, saved 600 ms after the last key. Enter and Send send at once with the defaults
// of the send dialog; Send with options opens the send dialog of the board. A reply card or a follow-up folds the
// chain of the thread into a collapsed stack on the board (show last): the board hides the older cards.
import { readFile } from "node:fs/promises";
import type { Download, Locator, Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, expect, gotoApp, openPalette, readClipboard, selectCards, test } from "./fixtures";
import { REPLY_TIMEOUT, addCard, clearSelection, confirmSend, gotoHerdr, notificationRow, selectedCard, sendByMenu, stackNode } from "./herdr-helpers";

const SENT = "Threads sent marker T1";
const SECOND = "Threads second marker T2";
const REPLY = "Reply from impl-invoice in a file.";
/** A 1x1 PNG for the image tests. */
const PNG = { name: "dot.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") };

/** Sends SENT to impl-invoice and waits for its reply card. */
async function startThread(page: Page): Promise<void> {
  await gotoHerdr(page);
  await addCard(page, SENT);
  await sendByMenu(page, SENT, "w1:p1");
  await expect(cardNode(page, REPLY)).toBeVisible({ timeout: REPLY_TIMEOUT });
}

/** Opens the Threads view once while it has no thread (the read reference date), goes back, then sends SENT and
 * SECOND to impl-invoice and waits for the two reply cards. No page load in between: the read state stays. */
async function startTwoThreads(page: Page): Promise<void> {
  await gotoHerdr(page);
  await openThreads(page);
  await page.getByTestId("nav-back").click();
  await addCard(page, SENT, { x: 450, y: 250 });
  await addCard(page, SECOND, { x: 450, y: 600 });
  await sendByMenu(page, SENT, "w1:p1");
  await expect(cardNode(page, REPLY)).toHaveCount(1, { timeout: REPLY_TIMEOUT });
  await sendByMenu(page, SECOND, "w1:p1");
  await expect(cardNode(page, REPLY)).toHaveCount(2, { timeout: REPLY_TIMEOUT });
}

/** Opens the Threads view with the sidebar button. */
async function openThreads(page: Page): Promise<Locator> {
  await page.getByTestId("threads-button").click();
  const view = page.getByTestId("threads-view");
  await expect(view).toBeVisible();
  // A card typed just before can open in a floating editor: it can cover the view.
  await closeFloatingEditor(page);
  return view;
}

function messages(page: Page): Locator {
  return page.getByTestId("thread-conversation").getByTestId("thread-message");
}

/** The send dialog of the board (HerdrSendDialogs.tsx, request kind "confirm"). */
function sendDialog(page: Page): Locator {
  return page.getByTestId("herdr-send-dialog");
}

/** Show on board for a card that the stack of the thread hides: the board opens, the stack of SENT rings, and the
 * card opens in a floating editor (mockup S8). */
async function expectShownInStack(page: Page, text: string): Promise<void> {
  await expect(page.getByTestId("threads-view")).toBeHidden();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(stackNode(page, SENT).getByTestId("stack-pulse")).toBeVisible();
  await expect(page.getByTestId("floating-editor").filter({ hasText: text })).toHaveCount(1);
}

/** Clicks the item and returns the text of the file that the browser build downloads. */
async function downloadOf(page: Page, item: Locator): Promise<{ name: string; text: string }> {
  const downloaded: Promise<Download> = page.waitForEvent("download");
  await item.click();
  const download = await downloaded;
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
}

/** Right-clicks the thread row and clicks the item of its menu. */
async function rowMenu(page: Page, row: Locator, item: string): Promise<void> {
  await row.click({ button: "right" });
  await page.getByTestId(item).click();
  await expect(page.getByTestId(item)).toBeHidden();
}

test.describe("Threads", () => {
  test("the button, Ctrl+T and the palette open the view; Go back and Ctrl+T go back to the board", async ({ page }) => {
    await gotoApp(page);
    await openThreads(page);
    await expect(page.getByTestId("canvas")).toBeHidden();
    await expect(page.getByTestId("sidebar")).toBeHidden();
    // A new page load has no sends.
    await expect(page.getByTestId("threads-empty")).toHaveText("No threads in the last 14 days.");
    await page.getByTestId("nav-back").click();
    await expect(page.getByTestId("threads-view")).toBeHidden();
    await expect(page.getByTestId("canvas")).toBeVisible();

    await page.keyboard.press("ControlOrMeta+t");
    await expect(page.getByTestId("threads-view")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+t");
    await expect(page.getByTestId("threads-view")).toBeHidden();
    await expect(page.getByTestId("canvas")).toBeVisible();

    await openPalette(page);
    await page.getByTestId("palette-input").fill("Open threads");
    await page.getByTestId("palette-command").filter({ hasText: "Open threads" }).click();
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
    await expect(page.getByTestId("threads-view")).toBeVisible();
  });

  test("a sent card shows as a chosen thread with the you bubble then the agent bubble; the filter hides it", async ({ page }) => {
    await startThread(page);
    await openThreads(page);

    const row = page.getByTestId("thread-row");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(SENT);
    await expect(row).toHaveAttribute("aria-current", "true");
    const rootId = await row.getAttribute("data-thread-id");

    await expect(messages(page)).toHaveCount(2);
    const [you, agent] = [messages(page).nth(0), messages(page).nth(1)];
    await expect(you).toHaveAttribute("data-side", "you");
    await expect(you).toHaveAttribute("data-card-id", rootId ?? "");
    await expect(you).toContainText(SENT);
    await expect(agent).toHaveAttribute("data-side", "agent");
    await expect(agent).toContainText(REPLY);
    await expect(page.getByTestId("thread-reply-input")).toHaveAttribute("placeholder", /^Reply to .*impl-invoice/);

    await page.getByTestId("threads-filter").fill("no-such-thread-zz");
    await expect(row).toHaveCount(0);
    await page.getByTestId("threads-filter").fill("");
    await expect(row).toHaveCount(1);
  });

  test("Show on board on a bubble opens the board with the card selected, or with its stack ringed when the stack hides it", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    // The reply card is the shown card of the stack: Show on board selects it.
    const agent = messages(page).nth(1);
    await expect(agent).toContainText(REPLY);
    await agent.hover();
    await agent.getByTestId("thread-message-show").click();
    await expect(page.getByTestId("threads-view")).toBeHidden();
    await expect(page.getByTestId("canvas")).toBeVisible();
    await expect(selectedCard(page)).toHaveCount(1);
    await expect(selectedCard(page)).toContainText(REPLY);

    // The stack hides the sent card: Show on board rings the stack and opens the card in a floating editor.
    await openThreads(page);
    const you = messages(page).nth(0);
    await expect(you).toContainText(SENT);
    await you.hover();
    await you.getByTestId("thread-message-show").click();
    await expectShownInStack(page, SENT);
  });

  test("Enter sends at once to the agent: a you bubble, an empty field, the agent reply and a follow-up card on the board", async ({ page }) => {
    const text = "Threads reply marker T1";
    await startThread(page);
    await openThreads(page);
    await expect(messages(page)).toHaveCount(2);

    const input = page.getByTestId("thread-reply-input");
    await input.click();
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("");
    const reply = messages(page).nth(2);
    await expect(reply).toHaveAttribute("data-side", "you");
    await expect(reply).toContainText(text);
    await expect(messages(page).filter({ hasText: text })).toHaveCount(1);
    // No dialog: the send goes to impl-invoice, and its reply is the fourth bubble.
    await expect(messages(page)).toHaveCount(4, { timeout: REPLY_TIMEOUT });
    await expect(messages(page).nth(3)).toHaveAttribute("data-side", "agent");
    await expect(sendDialog(page)).toHaveCount(0);

    // The follow-up card and its reply joined the stack: Show on board rings it and opens the card.
    await reply.hover();
    await reply.getByTestId("thread-message-show").click();
    await expectShownInStack(page, text);
    // Expanded, the stack shows the follow-up arrow.
    await closeFloatingEditor(page);
    await stackNode(page, SENT).click({ button: "right" });
    await page.getByTestId("stack-menu-expand").click();
    await expect(stackNode(page, SENT)).toHaveCount(0);
    await expect(page.getByTestId("link-label").filter({ hasText: "follow-up" })).toHaveCount(1);
  });

  test("a reply with an image: add, remove, add again, send, then a click on the image in the you bubble opens the image viewer", async ({ page }) => {
    const text = "Threads image marker T3";
    await startThread(page);
    await openThreads(page);
    await expect(messages(page)).toHaveCount(2);

    const input = page.getByTestId("thread-image-input");
    const draft = page.getByTestId("thread-draft-image");
    await input.setInputFiles(PNG);
    await expect(draft).toHaveCount(1);
    await draft.getByTestId("thread-draft-image-remove").click();
    await expect(draft).toHaveCount(0);
    await input.setInputFiles(PNG);
    await expect(draft).toHaveCount(1);

    await page.getByTestId("thread-reply-input").click();
    await page.keyboard.type(text);
    // Enter sends at once, with the image.
    await page.keyboard.press("Enter");
    await expect(draft).toHaveCount(0);
    const reply = messages(page).nth(2);
    await expect(reply).toHaveAttribute("data-side", "you");
    await expect(reply).toContainText(text);
    const image = reply.getByTestId("thread-message-image");
    await expect(image).toHaveCount(1);

    await image.click();
    const viewer = page.getByTestId("image-viewer");
    await expect(viewer).toBeVisible();
    await expect(viewer.getByTestId("image-viewer-image")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
  });

  test("the agent controls: Show output, Queue, Show in Herdr and the more menu with Clear context", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    const preview = page.locator('[data-testid="terminal-preview"][data-pane-id="w1:p1"]');

    await page.getByTestId("thread-agent-output").click();
    await expect(preview).toBeVisible();
    await preview.getByTestId("terminal-preview-close").click();
    await expect(preview).toHaveCount(0);

    await page.getByTestId("thread-agent-queue").click();
    await expect(preview.getByTestId("terminal-preview-tab-queue")).toHaveAttribute("aria-selected", "true");
    await preview.getByTestId("terminal-preview-close").click();

    // impl-invoice is a Herdr 1 agent: Show in Herdr shows.
    await expect(page.getByTestId("thread-agent-herdr")).toBeVisible();
    await page.getByTestId("thread-agent-more").click();
    await expect(page.getByRole("menu")).toContainText("Clear context");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("a section header folds and unfolds its rows; Collapse all and Expand all; a filter unfolds", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    const row = page.getByTestId("thread-row");
    const toggle = page.getByTestId("thread-section-toggle");
    const foldAll = page.getByTestId("threads-fold-all");
    await expect(row).toHaveCount(1);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(row).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(row).toHaveCount(1);

    await expect(foldAll).toHaveAttribute("aria-label", "Collapse all");
    await foldAll.click();
    await expect(row).toHaveCount(0);
    await expect(foldAll).toHaveAttribute("aria-label", "Expand all");

    // A filter that is not empty shows all the sections open.
    await page.getByTestId("threads-filter").fill("marker T1");
    await expect(row).toHaveCount(1);
    await page.getByTestId("threads-filter").fill("");
    await expect(row).toHaveCount(0);

    await foldAll.click();
    await expect(row).toHaveCount(1);
    await expect(foldAll).toHaveAttribute("aria-label", "Collapse all");
  });

  test("Archive thread hides the row; Show archived shows it marked; Restore thread puts it back", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    const row = page.getByTestId("thread-row").filter({ hasText: SENT });
    const showArchived = page.getByTestId("threads-show-archived");
    await expect(showArchived).toHaveAttribute("aria-pressed", "false");
    await expect(row).toHaveCount(1);

    await rowMenu(page, row, "thread-menu-archive");
    await expect(row).toHaveCount(0);

    await showArchived.click();
    await expect(showArchived).toHaveAttribute("aria-pressed", "true");
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute("data-archived", "true");

    await rowMenu(page, row, "thread-menu-restore");
    await expect(row).not.toHaveAttribute("data-archived", "true");
    await showArchived.click();
    await expect(showArchived).toHaveAttribute("aria-pressed", "false");
    await expect(row).toHaveCount(1);
  });

  test("unread threads: a new agent reply is unread until the thread opens; Mark as unread, Mark as read, Mark all as read", async ({ page }) => {
    await startTwoThreads(page);
    await openThreads(page);
    const rows = page.getByTestId("thread-row");
    await expect(rows).toHaveCount(2);
    // The open thread is read at each load: the test reads the other row only.
    const open = page.locator('[data-testid="thread-row"][aria-current="true"]');
    const other = page.locator('[data-testid="thread-row"]:not([aria-current="true"])');
    await expect(open).toHaveCount(1);
    await expect(open).not.toHaveAttribute("data-unread", "true");
    // The replies came after the first open of the view: the other thread is unread.
    await expect(other).toHaveAttribute("data-unread", "true");

    // Fixed ids: aria-current moves with the clicks.
    const rowById = async (item: Locator) => page.locator(`[data-testid="thread-row"][data-thread-id="${(await item.getAttribute("data-thread-id")) ?? ""}"]`);
    const first = await rowById(open);
    const row = await rowById(other);
    await row.click();
    await expect(row).toHaveAttribute("aria-current", "true");
    await expect(row).not.toHaveAttribute("data-unread", "true");

    // Open the first thread again: the menus act on the row that is not open.
    await first.click();
    await expect(first).toHaveAttribute("aria-current", "true");
    await rowMenu(page, row, "thread-menu-unread");
    await expect(row).toHaveAttribute("data-unread", "true");
    await rowMenu(page, row, "thread-menu-read");
    await expect(row).not.toHaveAttribute("data-unread", "true");

    await rowMenu(page, row, "thread-menu-unread");
    await expect(row).toHaveAttribute("data-unread", "true");
    await page.getByTestId("threads-mark-all-read").click();
    await expect(page.locator('[data-testid="thread-row"][data-unread="true"]')).toHaveCount(0);
  });

  test("Side by side: the pane opens beside the conversation with the shared draft; Send with options and the send dialog close it and add the you bubble", async ({ page }) => {
    const draft = "Threads side draft T4";
    const more = "Threads side more T5";
    await startThread(page);
    await openThreads(page);
    await expect(messages(page)).toHaveCount(2);

    const input = page.getByTestId("thread-reply-input");
    await input.click();
    await page.keyboard.type(draft);
    await page.getByTestId("thread-side-by-side").click();
    const pane = page.getByTestId("thread-side-pane");
    const conversation = page.getByTestId("thread-conversation");
    await expect(pane).toBeVisible();
    await expect(conversation).toBeVisible();
    // The pane is at the right of the conversation.
    const [left, right] = [await conversation.boundingBox(), await pane.boundingBox()];
    expect(left !== null && right !== null && right.x >= left.x + left.width / 2).toBe(true);

    const editor = pane.getByTestId("thread-side-editor");
    await expect(editor).toContainText(draft);
    await editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    // Enter makes a new line in the side editor: it does not send.
    await page.keyboard.press("Enter");
    await page.keyboard.type(more);
    await expect(pane).toBeVisible();
    // Send with options opens the send dialog of the board on the agent of the thread.
    await pane.getByTestId("thread-send-options").click();
    await expect(sendDialog(page)).toBeVisible();
    await expect(page.getByTestId("herdr-send-target")).toContainText("impl-invoice");
    await confirmSend(page);

    await expect(pane).toBeHidden();
    await expect(input).toHaveValue("");
    const reply = messages(page).nth(2);
    await expect(reply).toHaveAttribute("data-side", "you");
    await expect(reply).toContainText(draft);
    await expect(reply).toContainText(more);
  });

  test("Copy under a bubble shows on hover and copies the Markdown text of the message", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    const agent = messages(page).nth(1);
    await expect(agent).toContainText(REPLY);
    const copy = agent.getByTestId("thread-message-copy");
    // Playwright sees an element with opacity 0 as visible: read the opacity.
    await expect(copy).toHaveCSS("opacity", "0");
    await agent.hover();
    await expect(copy).toHaveCSS("opacity", "1");
    await copy.click();
    await expect.poll(() => readClipboard(page)).toContain(REPLY);
  });

  test("the reply text is a draft card: the row shows Draft, no bubble, and the text comes back after an other thread", async ({ page }) => {
    const text = "Threads draft marker T6";
    await startTwoThreads(page);
    await openThreads(page);
    await expect(page.getByTestId("thread-row")).toHaveCount(2);
    const openId = (await page.locator('[data-testid="thread-row"][aria-current="true"]').getAttribute("data-thread-id")) ?? "";
    const otherId = (await page.locator('[data-testid="thread-row"]:not([aria-current="true"])').getAttribute("data-thread-id")) ?? "";
    const first = page.locator(`[data-testid="thread-row"][data-thread-id="${openId}"]`);
    const other = page.locator(`[data-testid="thread-row"][data-thread-id="${otherId}"]`);
    await expect(messages(page)).toHaveCount(2);

    const input = page.getByTestId("thread-reply-input");
    await input.click();
    await page.keyboard.type(text);
    // The draft card saves 600 ms after the last key; the list reloads and shows it.
    await expect(first).toContainText(`Draft: ${text}`);
    await expect(other).not.toContainText("Draft:");
    // The draft stays in the reply box, not in a bubble.
    await expect(messages(page)).toHaveCount(2);
    await expect(messages(page).filter({ hasText: text })).toHaveCount(0);

    await other.click();
    await expect(other).toHaveAttribute("aria-current", "true");
    await expect(input).toHaveValue("");
    await first.click();
    await expect(first).toHaveAttribute("aria-current", "true");
    await expect(input).toHaveValue(text);
    await expect(messages(page)).toHaveCount(2);
  });

  test("Fork on a message opens a new thread with the quote; Send with options and the send dialog start it as its own thread", async ({ page }) => {
    const text = "Threads fork marker T7";
    await startThread(page);
    await openThreads(page);
    const you = messages(page).nth(0);
    await expect(you).toContainText(SENT);
    const rootId = (await page.getByTestId("thread-row").getAttribute("data-thread-id")) ?? "";

    await you.hover();
    await you.getByTestId("thread-message-fork").click();
    const form = page.getByTestId("thread-new");
    await expect(form).toBeVisible();
    await expect(page.getByTestId("thread-conversation")).toHaveCount(0);
    await expect(form.getByRole("heading", { name: `Fork of ${SENT}` })).toBeVisible();
    await expect(form.getByTestId("thread-new-agent")).toContainText("impl-invoice");
    const input = form.getByTestId("thread-reply-input");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(`> ${SENT}\n\n`);

    // The cursor is at the end, after the quote.
    await page.keyboard.type(text);
    await expect(input).toHaveValue(`> ${SENT}\n\n${text}`);
    await form.getByTestId("thread-send-options").click();
    await expect(sendDialog(page)).toBeVisible();
    await confirmSend(page);

    // After the send, the list has the fork thread and the view opens it.
    await expect(form).toBeHidden();
    await expect(page.getByTestId("thread-row")).toHaveCount(2);
    const open = page.locator('[data-testid="thread-row"][aria-current="true"]');
    await expect(open).toHaveCount(1);
    await expect(open).not.toHaveAttribute("data-thread-id", rootId);
    const root = messages(page).nth(0);
    await expect(root).toHaveAttribute("data-side", "you");
    await expect(root).toContainText(SENT);
    await expect(root).toContainText(text);
  });

  test("the + of a board group opens a new thread form on the agent of the group; Cancel closes it", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    await expect(page.getByTestId("thread-conversation")).toBeVisible();

    await page.getByTestId("thread-section-new").click();
    const form = page.getByTestId("thread-new");
    await expect(form).toBeVisible();
    await expect(form.getByRole("heading", { name: "New thread" })).toBeVisible();
    await expect(form.getByTestId("thread-new-agent")).toContainText("impl-invoice");
    await expect(form.getByTestId("thread-reply-input")).toHaveValue("");
    await expect(page.getByTestId("thread-conversation")).toHaveCount(0);
    // No row shows as open while the form shows.
    await expect(page.locator('[data-testid="thread-row"][aria-current="true"]')).toHaveCount(0);

    await form.getByTestId("thread-new-cancel").click();
    await expect(form).toHaveCount(0);
    await expect(page.getByTestId("thread-conversation")).toBeVisible();
    await expect(page.getByTestId("thread-row")).toHaveAttribute("aria-current", "true");
  });

  test("Start conversation on a card: a card without a thread opens the new thread form with its text; once sent, it opens its thread", async ({ page }) => {
    const text = "Threads start marker T9";
    await gotoHerdr(page);
    await addCard(page, text);
    await cardNode(page, text).click({ button: "right" });
    await page.getByTestId("menu-start-conversation").click();
    await expect(page.getByTestId("threads-view")).toBeVisible();
    // The card typed just before floats over the view.
    await closeFloatingEditor(page);
    const form = page.getByTestId("thread-new");
    await expect(form).toBeVisible();
    await expect(form.getByRole("heading", { name: "New thread" })).toBeVisible();
    const input = form.getByTestId("thread-reply-input");
    await expect(input).toHaveValue(text);
    await input.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" now");
    // Enter sends at once to the agent of the form.
    await page.keyboard.press("Enter");

    // The card is the root of the new thread: the form closes and the thread opens.
    await expect(form).toBeHidden();
    await expect(messages(page).nth(0)).toContainText(`${text} now`);
    await expect(page.getByTestId("thread-row")).toHaveCount(1);

    // The reply card folds the card into a stack: Start conversation on the reply card, a card of the thread too.
    await page.getByTestId("nav-back").click();
    await expect(page.getByTestId("canvas")).toBeVisible();
    // The card typed at the start floats over the board.
    await closeFloatingEditor(page);
    await expect(stackNode(page, text)).toBeVisible({ timeout: REPLY_TIMEOUT });
    await cardNode(page, REPLY).click({ button: "right" });
    await page.getByTestId("menu-start-conversation").click();
    await expect(page.getByTestId("threads-view")).toBeVisible();
    await expect(page.getByTestId("thread-new")).toHaveCount(0);
    await expect(page.locator('[data-testid="thread-row"][aria-current="true"]')).toHaveCount(1);
    await expect(messages(page).nth(0)).toContainText(`${text} now`);
  });

  test("in the view, a finished send of the running tasks list and an agent notification of the bell open their thread there", async ({ page }) => {
    await startTwoThreads(page);
    await openThreads(page);
    const rows = page.getByTestId("thread-row");
    await expect(rows).toHaveCount(2);
    // The newest thread is open first.
    await expect(rows.filter({ hasText: SECOND })).toHaveAttribute("aria-current", "true");

    await page.getByTestId("robot-runs-indicator").hover();
    await page.locator('[data-testid="herdr-runs-row"][data-status="replied"]').filter({ hasText: SENT }).click();
    await expect(rows.filter({ hasText: SENT })).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("threads-view")).toBeVisible();
    await expect(page.getByTestId("canvas")).toBeHidden();

    await page.getByTestId("notification-bell").click();
    await notificationRow(page, SECOND).locator("button").first().click();
    await expect(rows.filter({ hasText: SECOND })).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("threads-view")).toBeVisible();
    await expect(page.getByTestId("canvas")).toBeHidden();
  });

  test("Export as Markdown from the thread header and Export as Org from the row menu download the thread", async ({ page }) => {
    await startThread(page);
    await openThreads(page);
    await expect(messages(page)).toHaveCount(2);

    await page.getByTestId("thread-more").click();
    await expect(page.getByTestId("thread-export-org")).toBeVisible();
    const markdown = await downloadOf(page, page.getByTestId("thread-export-md"));
    expect(markdown.name).toMatch(/\.md$/);
    expect(markdown.text).toContain(`# ${SENT}`);
    expect(markdown.text).toContain(REPLY);

    const row = page.getByTestId("thread-row");
    await row.click({ button: "right" });
    await expect(page.getByTestId("thread-menu-export-md")).toBeVisible();
    const org = await downloadOf(page, page.getByTestId("thread-menu-export-org"));
    expect(org.name).toMatch(/\.org$/);
    expect(org.text).toContain(`#+TITLE: ${SENT}`);
    expect(org.text).toContain(REPLY);
  });

  test("a card linked to a message by a detective string shows as a chip under the bubble; a click shows it on the board", async ({ page }) => {
    const note = "Threads linked note T8";
    await gotoHerdr(page);
    await addCard(page, SENT, { x: 450, y: 250 });
    await addCard(page, note, { x: 450, y: 600 });
    await closeFloatingEditor(page);
    // A new link from the card menu is a detective string.
    await selectCards(page, [SENT, note]);
    await cardNode(page, note).click({ button: "right" });
    await page.getByTestId("menu-link").click();
    await expect(page.getByTestId("link-edge")).toHaveCount(1);
    await expect(page.getByTestId("link-edge")).toHaveAttribute("data-style", "detective");
    await clearSelection(page);
    await sendByMenu(page, SENT, "w1:p1");
    await expect(cardNode(page, REPLY)).toBeVisible({ timeout: REPLY_TIMEOUT });

    await openThreads(page);
    // The linked card is not in the conversation: two bubbles, one chip under the you bubble.
    await expect(messages(page)).toHaveCount(2);
    const you = messages(page).nth(0);
    const chip = you.getByTestId("thread-message-link");
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText(note);
    await expect(messages(page).nth(1).getByTestId("thread-message-link")).toHaveCount(0);

    await chip.click();
    await expect(page.getByTestId("threads-view")).toBeHidden();
    await expect(page.getByTestId("canvas")).toBeVisible();
    await expect(selectedCard(page)).toHaveCount(1);
    await expect(selectedCard(page)).toContainText(note);
  });
});
