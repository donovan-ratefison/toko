// Herdr integration (change herdr-integration, design 6; change herdr-round-4, H33 one send dialog).
// The fake Herdr world and the shared helpers: see herdr-helpers.ts. Reply in a file (H42) is checked at each open of
// the send dialog: most replies here are the reply.md of the fake agent ("Reply from <agent> in a file."). A test that
// checks the exact preview or the written files unchecks it first (replyFromScreen). herdr-robots.spec.ts tests Reply
// in a file. The queue, Send later and When idle: herdr-queue.spec.ts.
import type { Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, createCard, expect, openCardMenu, openCardMenuGroup, test } from "./fixtures";
import {
  LOCAL,
  REPLY_TIMEOUT,
  addCard,
  agentItem,
  clearSelection,
  dragRowOver,
  gotoHerdr,
  herdrFake,
  hostGroup,
  notificationRow,
  openHerdrMode,
  openSendDialog,
  paneRow,
  pickAgent,
  replyFromScreen,
  runByMenu,
  selectedCard,
  sendByMenu,
  toast,
  waitForReply,
} from "./herdr-helpers";

async function openHerdrSettings(page: Page): Promise<void> {
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-herdr").click();
  await expect(page.getByTestId("settings-herdr")).toBeVisible();
}

async function backToBoard(page: Page): Promise<void> {
  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  // A card typed just before the settings can open in a floating editor: it can cover the cards.
  await closeFloatingEditor(page);
}

/** Adds an SSH host in the Herdr settings and returns its host id. */
async function addHost(page: Page, name: string, target: string): Promise<string> {
  await page.getByTestId("herdr-add-host").click();
  const dialog = page.getByTestId("herdr-host-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("herdr-host-program")).toHaveValue("herdr");
  await page.getByTestId("herdr-host-name").fill(name);
  await page.getByTestId("herdr-host-target").fill(target);
  await page.getByTestId("herdr-host-save").click();
  await expect(dialog).toBeHidden();
  const row = page.getByTestId("herdr-host-row").filter({ hasText: name });
  await expect(row).toBeVisible();
  const id = await row.getAttribute("data-host-id");
  if (id === null) throw new Error(`The host row ${name} has no host id`);
  return id;
}

test.describe("Herdr", () => {
  test("the Herdr mode lists the hosts and the agents", async ({ page }) => {
    await gotoHerdr(page);
    await expect(page.getByTestId("sidebar-mode-boards")).toHaveAttribute("aria-pressed", "true");
    const sidebar = await openHerdrMode(page);
    await expect(page.getByTestId("sidebar-mode-agents")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("sidebar-new")).toBeHidden();

    // The Agents tab also lists the hosts of Herdr 2: the counts look at this computer of Herdr only.
    const local = hostGroup(page, LOCAL);
    // Herdr has one host here: the section band is its header, with the name in the title only.
    await expect(local.getByTestId(`herdr-host-toggle-${LOCAL}`)).toHaveAttribute("title", "This computer");
    await expect(local).toContainText("Live", { timeout: 5000 });
    await expect(local.getByTestId("herdr-pane-row")).toHaveCount(5);
    await expect(paneRow(page, "w1:p1")).toHaveAttribute("data-status", "idle");
    await expect(paneRow(page, "w1:p2")).toHaveAttribute("data-status", "blocked");
    await expect(paneRow(page, "w1:p3")).toHaveAttribute("data-status", "working");
    await expect(paneRow(page, "w2:p1")).toHaveAttribute("data-status", "done");
    await expect(paneRow(page, "w2:p2")).toHaveAttribute("data-status", "terminal");
    await expect(paneRow(page, "w1:p1")).toContainText("impl-invoice");
    await expect(paneRow(page, "w1:p1")).toContainText("~/dev/prompt-forger");
    // Tree: workspaces, then tabs. A workspace with one tab has no tab level.
    const toko = sidebar.locator('[data-testid="herdr-workspace"][data-workspace-id="w1"]');
    await expect(toko).toContainText("toko");
    await expect(sidebar.locator('[data-testid="herdr-workspace"][data-workspace-id="w2"]')).toContainText("home");
    await expect(local.getByTestId("herdr-tab")).toHaveText(["agents", "main"]);
    // A folded workspace hides its rows and shows a summary of the states that need attention.
    await toko.click();
    await expect(toko).toHaveAttribute("aria-expanded", "false");
    await expect(paneRow(page, "w1:p1")).toBeHidden();
    await expect(toko.locator('[data-testid="herdr-summary-chip"][data-state="blocked"]')).toContainText("1 blocked");
    await expect(toko.locator('[data-testid="herdr-summary-chip"][data-state="working"]')).toContainText("1 working");
    await toko.click();
    await expect(paneRow(page, "w1:p1")).toBeVisible();
    // The Agents scope hides the plain terminals.
    await page.getByTestId("herdr-scope-agents").click();
    await expect(local.getByTestId("herdr-pane-row")).toHaveCount(4);
    await page.getByTestId("herdr-scope-all").click();
    // A blocked row always shows its buttons.
    await expect(paneRow(page, "w1:p2").getByTestId("herdr-show-output")).toBeVisible();
    await expect(sidebar.getByText("Drag an agent onto a card to send it.")).toBeVisible();

    // The filter matches the name, the kind, the place and the folder.
    await page.getByTestId("herdr-filter").fill("docs");
    await expect(local.getByTestId("herdr-pane-row")).toHaveCount(1);
    await expect(paneRow(page, "w2:p1")).toBeVisible();
    await page.getByTestId("herdr-filter").fill("claude");
    await expect(local.getByTestId("herdr-pane-row")).toHaveCount(1);
    await expect(paneRow(page, "w1:p3")).toBeVisible();
    await page.getByTestId("herdr-filter").fill("no-such-agent");
    await expect(local.getByText("No match.")).toBeVisible();
    await page.getByTestId("herdr-filter").fill("");
    await expect(local.getByTestId("herdr-pane-row")).toHaveCount(5);

    // Show in Herdr focuses the pane in Herdr.
    await paneRow(page, "w1:p2").getByTestId("herdr-show-in-herdr").click();
    await expect.poll(() => herdrFake(page, "focusedPane", null)).toBe("w1:p2");
    // A plain terminal too: Toko focuses its tab and pane, not an agent.
    await paneRow(page, "w2:p2").getByTestId("herdr-show-in-herdr").click();
    await expect.poll(() => herdrFake(page, "focusedPane", null)).toBe("w2:p2");
    await expect(toast(page, "not found")).toHaveCount(0);

    // A folded tab shows its summary chips.
    await page.locator('[data-testid="herdr-tab"][data-tab-id="w1:t1"]').click();
    await expect(paneRow(page, "w1:p2")).toBeHidden();
    await expect(sidebar.getByTestId("herdr-summary-chip").filter({ hasText: "1 blocked" })).toBeVisible();
    await page.locator('[data-testid="herdr-tab"][data-tab-id="w1:t1"]').click();

    await page.getByTestId("sidebar-mode-boards").click();
    await expect(page.getByTestId("herdr-sidebar")).toBeHidden();
    await expect(page.getByTestId("sidebar-new")).toBeVisible();
  });

  test("Ctrl+Shift+H toggles the Herdr mode, also from the settings", async ({ page }) => {
    await gotoHerdr(page);
    await page.keyboard.press("ControlOrMeta+Shift+h");
    await expect(page.getByTestId("herdr-sidebar")).toBeVisible();
    await expect(page.getByTestId("sidebar-mode-agents")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("ControlOrMeta+Shift+h");
    await expect(page.getByTestId("herdr-sidebar")).toBeHidden();
    await expect(page.getByTestId("sidebar-mode-boards")).toHaveAttribute("aria-pressed", "true");

    // From the settings, the shortcut goes back to the board and shows the Herdr mode.
    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("settings-page")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Shift+h");
    await expect(page.getByTestId("settings-page")).toBeHidden();
    await expect(page.getByTestId("herdr-sidebar")).toBeVisible();
  });

  test("the card menu sends a card to an idle agent: the strip waits, then a finish toast, the reply card with a link, and a bell line that opens it", async ({ page }) => {
    const text = "Herdr send marker A";
    await gotoHerdr(page);
    // The default 1200 ms: the waiting strip stays long enough to check it.
    await herdrFake(page, "setReplyDelay", 1200);
    await addCard(page, text);
    await sendByMenu(page, text, "w1:p1");

    const strip = page.getByTestId("card-send-strip");
    await expect(strip).toHaveAttribute("data-status", "waiting");
    await expect(strip).toContainText("Waiting for");
    await expect(strip).toContainText("impl-invoice");
    await expect(toast(page, "Sent to impl-invoice.")).toBeVisible();

    // The card and its reply fold into a stack: expand it to see the strip again.
    await waitForReply(page, text, { expand: true });
    await expect(page.getByTestId("card-send-open-reply-card")).toBeVisible();
    await expect(cardNode(page, "Reply from impl-invoice")).toBeVisible();
    await expect(page.getByTestId("link-label")).toHaveText("reply");

    // The finish notification (H37): a toast with Open reply card.
    const finished = toast(page, `pi · impl-invoice finished: ${text}`);
    await expect(finished).toBeVisible();
    await expect(finished.getByRole("button", { name: "Open reply card" })).toBeVisible();

    // The bell: one unread line of kind agent on the sent card.
    await expect(page.getByTestId("notification-count")).toHaveText("1");
    await clearSelection(page);
    await page.getByTestId("notification-bell").click();
    const row = notificationRow(page, text);
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute("data-kind", "agent");
    await expect(row).toHaveAttribute("data-unread", "true");
    await expect(row).toContainText("pi · impl-invoice finished ·");

    // A click opens the reply card and marks the line read.
    await row.getByRole("button", { name: new RegExp(text) }).click();
    await expect(selectedCard(page)).toHaveCount(1);
    await expect(selectedCard(page)).toContainText("Reply from impl-invoice");
    await expect(page.getByTestId("notification-count")).toHaveCount(0);
  });

  test("a card sent to two agents shows the other agent as a chip under the strip", async ({ page }) => {
    const text = "Herdr chips marker P7";
    await gotoHerdr(page);
    await addCard(page, text);
    const card = cardNode(page, text);
    const strip = card.getByTestId("card-send-strip");

    // No reply cards: a reply card repeats the card text, and the card locator must stay unique.
    await sendByMenu(page, text, "w1:p1", { replyCard: false });
    await expect(strip).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
    await expect(card.getByTestId("card-send-chip")).toHaveCount(0);

    await sendByMenu(page, text, "w2:p1", { replyCard: false });
    await expect(strip).toContainText("docs-check");
    const chip = card.getByTestId("card-send-chip");
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText("impl-invoice");
    await expect(chip).toHaveAttribute("data-status", "replied");

    // A click on the chip opens the saved reply of impl-invoice.
    await chip.click();
    const preview = page.getByTestId("terminal-preview");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("impl-invoice");
    await page.getByTestId("terminal-preview-close").click();

    // A new send to impl-invoice moves it to the main strip, and docs-check becomes the chip.
    await sendByMenu(page, text, "w1:p1", { replyCard: false });
    await expect(strip).toContainText("impl-invoice");
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText("docs-check");

    // A plain terminal is never a chip.
    await runByMenu(page, text, "w2:p2");
    await page.getByTestId("herdr-run-confirm").click();
    await expect(strip).toHaveAttribute("data-status", "ran");
    await expect(card.getByTestId("card-send-chip").filter({ hasText: "shell" })).toHaveCount(0);
  });

  test("the library Generated filter hides the Herdr reply cards", async ({ page }) => {
    const text = "Herdr origin marker P8";
    await gotoHerdr(page);
    await addCard(page, text);
    await sendByMenu(page, text, "w1:p1");
    await expect(cardNode(page, "Reply from impl-invoice")).toBeVisible({ timeout: REPLY_TIMEOUT });

    await page.getByTestId("library-button").click();
    const rows = page.getByTestId("library-row");
    await expect(rows.filter({ hasText: "Reply from impl-invoice" })).toHaveCount(1);
    await page.getByTestId("filter-origin-toggle").click();
    await page.getByTestId("filter-origin").getByTestId("filter-option").filter({ hasText: "Mine" }).click();
    await expect(rows.filter({ hasText: "Reply from impl-invoice" })).toHaveCount(0);
    await expect(rows.filter({ hasText: text })).toHaveCount(1);
  });

  test("Reply on a reply card opens a follow-up side by side, and Ctrl+Enter sends it to the same agent", async ({ page }) => {
    const text = "Herdr thread marker P9";
    await gotoHerdr(page);
    await addCard(page, text);
    await sendByMenu(page, text, "w1:p1");
    const reply = cardNode(page, "Reply from impl-invoice");
    await expect(reply).toBeVisible({ timeout: REPLY_TIMEOUT });
    await expect(reply.getByTestId("card-reply-row")).toBeVisible();

    await reply.getByTestId("card-reply").click();
    const editors = page.getByTestId("floating-editor");
    await expect(editors).toHaveCount(2);
    const [left, right] = [await editors.nth(0).boundingBox(), await editors.nth(1).boundingBox()];
    expect(left !== null && right !== null && left.x < right.x).toBe(true);

    await page.keyboard.type("Follow-up marker P9");
    await page.keyboard.press("Control+Enter");
    const dialog = page.getByTestId("herdr-send-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("herdr-send-target")).toContainText("impl-invoice");
    // The same agent has the context already: Context starts on None.
    await expect(page.getByTestId("herdr-send-context-none")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("herdr-send-text")).not.toContainText("Conversation so far");
    await page.getByTestId("herdr-send-confirm").click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Sent to impl-invoice.").last()).toBeVisible();
  });

  test("a follow-up whose agent is gone picks another agent and sends the last exchange first", async ({ page }) => {
    const text = "Herdr gone marker P9";
    await gotoHerdr(page);
    await addCard(page, text);
    await sendByMenu(page, text, "w2:p1");
    const reply = cardNode(page, "Reply from docs-check");
    await expect(reply).toBeVisible({ timeout: REPLY_TIMEOUT });
    await reply.getByTestId("card-reply").click();
    await expect(page.getByTestId("floating-editor")).toHaveCount(2);
    await page.keyboard.type("Gone follow-up P9");

    // Close the pane of docs-check from the sidebar menu.
    await openHerdrMode(page);
    await paneRow(page, "w2:p1").click({ button: "right" });
    await page.getByTestId("herdr-menu-close").click();
    await expect(page.getByTestId("herdr-close-text")).toHaveText("1 agent stops: docs-check.");
    await expect(page.getByTestId("herdr-close-cancel")).toBeFocused();
    await page.getByTestId("herdr-close-confirm").click();
    await expect(paneRow(page, "w2:p1")).toHaveCount(0);

    // The floating editor of the follow-up has the send button too.
    const followUp = page.getByTestId("floating-editor").nth(1);
    await followUp.getByTestId("follow-up-send").click();
    const dialog = page.getByTestId("herdr-send-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("herdr-send-gone")).toBeVisible();
    // The agent select has the focus, Send waits for an agent.
    const target = page.getByTestId("herdr-send-target");
    await expect(target).toBeFocused();
    await expect(target).toContainText("Pick an agent");
    await expect(page.getByTestId("herdr-send-confirm")).toHaveAttribute("aria-disabled", "true");
    await target.click();
    await agentItem(page, "w1:p1").click();
    await expect(page.getByTestId("herdr-send-context-last")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("herdr-send-context-help")).toContainText("2 cards");
    await expect(page.getByTestId("herdr-send-text")).toContainText("Conversation so far (2 messages):");
    await page.getByTestId("herdr-send-context-none").click();
    await expect(page.getByTestId("herdr-send-text")).not.toContainText("Conversation so far");
    await page.getByTestId("herdr-send-confirm").click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Sent to impl-invoice.")).toBeVisible();
  });

  test("the sidebar menu renames a pane inline and closes a tab after a confirmation", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrMode(page);
    const row = paneRow(page, "w1:p1");
    await expect(row).toBeVisible({ timeout: 5000 });

    await row.click({ button: "right" });
    for (const id of ["rename", "color", "show-output", "show-in-herdr", "close"]) {
      await expect(page.getByTestId(`herdr-menu-${id}`)).toBeVisible();
    }
    await page.getByTestId("herdr-menu-rename").click();
    const input = page.getByTestId("herdr-rename-input");
    await expect(input).toBeFocused();
    await input.fill("impl-bill");
    await input.press("Enter");
    await expect(row).toContainText("impl-bill");

    await paneRow(page, "w2:p2").click({ button: "right" });
    await expect(page.getByTestId("herdr-menu-color")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.getByTestId("herdr-tab").first().click({ button: "right" });
    await page.getByTestId("herdr-menu-close").click();
    await expect(page.getByTestId("herdr-close-text")).toContainText("agents stop");
    await page.getByTestId("herdr-close-cancel").click();
    await expect(row).toBeVisible();
  });

  test("New agent from the tab menu starts an agent without a card", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrMode(page);
    await expect(paneRow(page, "w1:p1")).toBeVisible({ timeout: 5000 });
    await page.getByTestId("herdr-tab").first().click({ button: "right" });
    await page.getByTestId("herdr-menu-new-agent").click();
    const dialog = page.getByTestId("new-agent-dialog");
    await expect(dialog).toContainText("New agent");
    await expect(page.getByTestId("new-agent-reply-card")).toHaveCount(0);
    await page.getByTestId("new-agent-name").fill("helper");
    await page.getByTestId("new-agent-start").click();
    await expect(toast(page, "Started helper.")).toBeVisible();
    await expect(page.getByTestId("herdr-pane-row").filter({ hasText: "helper" })).toBeVisible({ timeout: 5000 });
  });

  test("the send confirmation adds a header and a footer template, and remembers them for the agent", async ({ page }) => {
    const text = "Fix template marker";
    await gotoHerdr(page);
    await addCard(page, text);
    await openHerdrMode(page);
    const row = paneRow(page, "w1:p1");
    await expect(row).toBeVisible({ timeout: 5000 });
    await dragRowOver(page, row, cardNode(page, text));
    await page.mouse.up();

    const dialog = page.getByTestId("herdr-send-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("herdr-send-header").click();
    await page.getByTestId("herdr-send-header-search").fill("plan");
    await page.keyboard.press("Enter");
    await page.getByTestId("herdr-send-footer").click();
    await page.getByTestId("herdr-send-footer-item").filter({ hasText: "Report" }).click();
    // Without the reply footer: the preview is the composed text alone.
    await replyFromScreen(page);
    await expect(page.getByTestId("herdr-send-text")).toHaveText(
      "Make a plan in numbered steps. Do not write code until I approve the plan.\n\n" +
        `${text}\n\n` +
        "End with a short report: files changed, commands run with their result, open points.",
    );
    // No reply card: a reply card folds the card into a stack, and the card menu below needs the card.
    await page.getByTestId("herdr-send-reply-card").setChecked(false);
    await page.getByTestId("herdr-send-confirm").click();
    await expect(toast(page, "Sent to impl-invoice with Plan only and Report.")).toBeVisible();

    // The card menu opens on the last agent of the card, with the remembered templates of this agent.
    await expect(page.getByTestId("card-send-strip")).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
    await openSendDialog(page, text);
    await expect(page.getByTestId("herdr-send-target")).toContainText("impl-invoice");
    await expect(page.getByTestId("herdr-send-header")).toContainText("Plan only");
    await expect(page.getByTestId("herdr-send-footer")).toContainText("Report");
    await page.getByTestId("herdr-send-confirm").click();
    await expect(toast(page, "Sent to impl-invoice with Plan only and Report.").last()).toBeVisible();
  });

  test("the card images go to the agent host and their paths into the sent text", async ({ page }) => {
    const text = "Image send marker R9";
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAMAASsJTYQAAAAASUVORK5CYII=";
    await gotoHerdr(page);
    await createCard(page, text);
    await page
      .getByTestId("inspector")
      .getByTestId("add-image-input")
      .setInputFiles([{ name: "one.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") }]);
    await page.keyboard.press("Escape");
    await openHerdrMode(page);
    const row = paneRow(page, "w1:p1");
    await expect(row).toBeVisible({ timeout: 5000 });
    await dragRowOver(page, row, cardNode(page, text));
    await page.mouse.up();

    const images = page.getByTestId("herdr-send-images");
    await expect(images).toBeChecked();
    await expect(page.getByText("Attach 1 image")).toBeVisible();
    await expect(page.getByTestId("herdr-send-text")).toContainText("Images:");
    await images.click();
    await expect(page.getByTestId("herdr-send-text")).not.toContainText("Images:");
    await images.click();
    // Without the reply footer: Toko writes no prompt.md and the fake agent no reply.md. The image is the only file.
    await replyFromScreen(page);
    await page.getByTestId("herdr-send-confirm").click();

    const written = async () => (await herdrFake(page, "writtenFiles")).map((file) => file.path);
    await expect.poll(written).toHaveLength(1);
    expect((await written())[0]).toMatch(/\.cache\/toko\/herdr\/[^/]+\/image-1\.png$/);
  });

  test("the reply card switch off during the wait, then Turn into card", async ({ page }) => {
    const text = "Herdr switch marker B";
    await gotoHerdr(page);
    // The switch turns off during the wait: the default 1200 ms leaves the time.
    await herdrFake(page, "setReplyDelay", 1200);
    await addCard(page, text);
    await sendByMenu(page, text, "w1:p1");

    // The fake agent replies after 1200 ms: turn the switch off at once.
    const replySwitch = page.getByTestId("card-send-reply-switch");
    await expect(replySwitch).toBeChecked();
    await replySwitch.click();
    await expect(replySwitch).not.toBeChecked();

    const strip = page.getByTestId("card-send-strip");
    await expect(strip).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
    await expect(strip).toContainText("Reply saved");
    await expect(cardNode(page, "Reply from impl-invoice")).toHaveCount(0);
    await expect(page.getByTestId("link-edge")).toHaveCount(0);
    await expect(page.getByTestId("card-send-open-reply")).toBeVisible();

    await page.getByTestId("card-send-turn-into-card").click();
    // The new reply card folds the card and its reply into a stack: expand it to see the strip again.
    await waitForReply(page, text, { expand: true });
    await expect(cardNode(page, "Reply from impl-invoice")).toBeVisible();
    await expect(page.getByTestId("link-label")).toHaveText("reply");
    await expect(page.getByTestId("card-send-open-reply-card")).toBeVisible();
    await expect(page.getByTestId("card-send-turn-into-card")).toHaveCount(0);
  });

  test("a working agent shows a warning in the send dialog before the send", async ({ page }) => {
    const text = "Herdr working marker C";
    await gotoHerdr(page);
    await addCard(page, text);

    // Cancel: no send. Clear context first (checked for a new topic) can't go in the middle of a task (H49): the card
    // waits in the queue. Unchecked, the card steers the task.
    const dialog = await openSendDialog(page, text);
    await expect(page.getByTestId("herdr-send-warning")).toHaveCount(0);
    await pickAgent(page, "w1:p3");
    const warning = page.getByTestId("herdr-send-warning");
    await expect(page.getByTestId("herdr-send-clear")).toBeChecked();
    await expect(warning).toHaveText("claude · prompt-forger is on a task. Your card waits in its queue for the end of the task.");
    await page.getByTestId("herdr-send-clear").setChecked(false);
    await expect(warning).toHaveText("claude · prompt-forger is on a task. Your card steers or interrupts this task.");
    await page.getByTestId("herdr-send-cancel").click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("card-send-strip")).toHaveCount(0);

    // Send without Clear context first: the card goes to the agent at once.
    await openSendDialog(page, text);
    await pickAgent(page, "w1:p3");
    await expect(warning).toBeVisible();
    await page.getByTestId("herdr-send-clear").setChecked(false);
    await page.getByTestId("herdr-send-confirm").click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Sent to prompt-forger.")).toBeVisible();
    await waitForReply(page, text);
    await expect(cardNode(page, "Reply from claude")).toBeVisible();
  });

  test("a blocked agent cannot receive a card", async ({ page }) => {
    const text = "Herdr blocked marker D";
    await gotoHerdr(page);
    await addCard(page, text);

    // The agent select of the send dialog shows the blocked agent disabled.
    const dialog = await openSendDialog(page, text);
    await page.getByTestId("herdr-send-target").click();
    await expect(agentItem(page, "w1:p2")).toHaveAttribute("aria-disabled", "true");
    await expect(agentItem(page, "w1:p1")).not.toHaveAttribute("aria-disabled", "true");
    // Escape closes the agent list, then the dialog.
    await page.keyboard.press("Escape");
    await expect(agentItem(page, "w1:p1")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // A drop of the blocked row on the card is refused too.
    await openHerdrMode(page);
    await dragRowOver(page, paneRow(page, "w1:p2"), cardNode(page, text));
    await page.mouse.up();
    await expect(toast(page, "impl-ui is blocked. Answer it in Herdr first.")).toBeVisible();
    await expect(page.getByTestId("card-send-strip")).toHaveCount(0);
  });

  test("Run in terminal shows the command and Enter runs it", async ({ page }) => {
    const text = "echo run-marker-E";
    await gotoHerdr(page);
    await addCard(page, text);
    await runByMenu(page, text, "w2:p2");

    const dialog = page.getByTestId("herdr-run-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Run in terminal?");
    await expect(page.getByTestId("herdr-run-text")).toHaveText(text);
    // The Run button has the focus: Enter submits.
    await expect(page.getByTestId("herdr-run-confirm")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();

    const strip = page.getByTestId("card-send-strip");
    await expect(strip).toHaveAttribute("data-status", "ran");
    await expect(strip).toContainText("Ran in");
    await expect(strip).toContainText("shell");
    await expect(toast(page, "Ran in shell.")).toBeVisible();
  });

  test("a drag of an agent onto a card asks first: the dialog shows the card text, Cancel sends nothing, Enter sends and marks the card sent", async ({ page }) => {
    const text = "Herdr drag marker F";
    await gotoHerdr(page);
    await addCard(page, text);
    await openHerdrMode(page);
    const row = paneRow(page, "w1:p1");
    await expect(row).toBeVisible({ timeout: 5000 });
    const card = cardNode(page, text);
    const dialog = page.getByTestId("herdr-send-dialog");

    // The drag shows a ghost and the drop hint on the card.
    await dragRowOver(page, row, card);
    await expect(page.getByTestId("herdr-drag-ghost")).toBeVisible();
    await expect(card).toHaveAttribute("data-herdr-drop", "Release to send to pi · impl-invoice");
    await page.mouse.up();
    await expect(page.getByTestId("herdr-drag-ghost")).toBeHidden();
    await expect(card).not.toHaveAttribute("data-herdr-drop");

    // Title, then the card title; the agent select shows the agent on two lines. Cancel: no send.
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Send to agent" })).toBeVisible();
    await expect(page.getByTestId("herdr-send-title")).toHaveText(text);
    const target = page.getByTestId("herdr-send-target");
    await expect(target).toContainText("impl-invoice");
    await expect(target).toContainText("This computer · toko / agents · ~/dev/prompt-forger");
    await replyFromScreen(page);
    await expect(page.getByTestId("herdr-send-text")).toHaveText(text);
    await expect(page.getByTestId("herdr-send-reply-card")).toBeChecked();
    await page.getByTestId("herdr-send-cancel").click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("card-send-strip")).toHaveCount(0);

    // The confirmation has the focus on Send: Enter sends. The card status is Sent (setting on by default).
    await dragRowOver(page, row, card);
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("herdr-send-confirm")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Sent to impl-invoice.")).toBeVisible();
    // The card and its reply fold into a stack: expand it to click the card.
    await waitForReply(page, text, { expand: true });
    await expect(cardNode(page, "Reply from impl-invoice")).toBeVisible();
    // The canvas can still pan to the reply card: force the click (the inspector check below proves the selection).
    await card.getByText(text).first().click({ force: true });
    await expect(page.getByTestId("inspector").getByTestId("status-select")).toContainText("Sent");
  });

  test("the terminal preview opens from the strip, switches lines and source, and saves a card", async ({ page }) => {
    const text = "echo preview-marker-G";
    await gotoHerdr(page);
    // High on the canvas: the preview opens at the bottom left.
    await addCard(page, text, { x: 650, y: 250 });
    await runByMenu(page, text, "w2:p2");
    await page.getByTestId("herdr-run-confirm").click();
    await expect(page.getByTestId("card-send-strip")).toHaveAttribute("data-status", "ran");

    await page.getByTestId("card-send-open-preview").click();
    const preview = page.locator('[data-testid="terminal-preview"][data-pane-id="w2:p2"]');
    await expect(preview).toBeVisible();
    const body = preview.getByTestId("terminal-preview-body");
    await expect(body).toContainText("ran: echo preview-marker-G", { timeout: 5000 });
    await expect(preview.getByTestId("terminal-preview-live")).toHaveText("Live");

    await expect(preview.getByTestId("terminal-preview-lines-200")).toHaveAttribute("aria-pressed", "true");
    await preview.getByTestId("terminal-preview-lines-50").click();
    await expect(preview.getByTestId("terminal-preview-lines-50")).toHaveAttribute("aria-pressed", "true");
    await expect(preview.getByTestId("terminal-preview-lines-200")).toHaveAttribute("aria-pressed", "false");
    await expect(preview.getByTestId("terminal-preview-source-recent-unwrapped")).toHaveAttribute("aria-pressed", "true");
    await preview.getByTestId("terminal-preview-source-visible").click();
    await expect(preview.getByTestId("terminal-preview-source-visible")).toHaveAttribute("aria-pressed", "true");
    await expect(body).toContainText("ran: echo preview-marker-G", { timeout: 5000 });

    await preview.getByTestId("terminal-preview-show").click();
    await expect.poll(() => herdrFake(page, "focusedPane", null)).toBe("w2:p2");

    await preview.getByTestId("terminal-preview-save").click();
    await expect(cardNode(page, "Output of shell")).toBeVisible();
    await expect(page.getByTestId("link-label")).toHaveText("output");

    await preview.getByTestId("terminal-preview-close").click();
    await expect(preview).toBeHidden();
  });

  test("the settings add an SSH host: it shows in the Herdr mode and in the send dialog", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrSettings(page);
    await expect(page.getByTestId("herdr-local-row")).toContainText("Live", { timeout: 5000 });

    // A save with empty fields shows the errors and keeps the dialog open.
    await page.getByTestId("herdr-add-host").click();
    await page.getByTestId("herdr-host-save").click();
    const dialog = page.getByTestId("herdr-host-dialog");
    await expect(dialog).toContainText("Enter a name.");
    await expect(dialog).toContainText("Enter a valid SSH target, for example atlas or me@atlas.example.");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    const hostId = await addHost(page, "atlas", "me@atlas.example");
    const row = page.locator(`[data-testid="herdr-host-row"][data-host-id="${hostId}"]`);
    await expect(row.getByTestId("herdr-host-status")).toHaveText("Connected", { timeout: 5000 });
    await expect(row).toContainText("ssh me@atlas.example · 0.8.2");
    await backToBoard(page);

    await openHerdrMode(page);
    const host = hostGroup(page, hostId);
    await expect(host).toContainText("atlas");
    await expect(host).toContainText("SSH · every 5 s");
    await expect(paneRow(page, "w9:p1", hostId)).toHaveAttribute("data-status", "done");
    await expect(paneRow(page, "w9:p2", hostId)).toHaveAttribute("data-status", "terminal");

    const text = "Herdr remote marker H";
    await addCard(page, text);
    await sendByMenu(page, text, "w9:p1", { hostId });
    // The card and its reply fold into a stack: expand it to read the strip.
    const strip = await waitForReply(page, text, { expand: true });
    await expect(strip).toContainText("train-eval");
    await expect(cardNode(page, "Reply from train-eval")).toBeVisible();
  });

  test("a host with down in its target is unreachable, Retry keeps it, a fixed target connects", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrSettings(page);
    const hostId = await addHost(page, "lab", "lab-down");
    const row = page.locator(`[data-testid="herdr-host-row"][data-host-id="${hostId}"]`);
    await expect(row.getByTestId("herdr-host-status")).toHaveText("Unreachable", { timeout: 5000 });
    await backToBoard(page);

    await openHerdrMode(page);
    const state = hostGroup(page, hostId).getByTestId("herdr-host-state");
    await expect(state).toHaveAttribute("data-kind", "unreachable");
    await expect(state).toContainText("Can't reach lab");
    await expect(state).toContainText("Connection refused");
    await page.getByTestId("herdr-retry").click();
    await expect(state).toHaveAttribute("data-kind", "unreachable");
    await expect(hostGroup(page, hostId).getByTestId("herdr-pane-row")).toHaveCount(0);

    // The agent select of the send dialog and the Run in terminal section of Herdr show the host as not reachable.
    const text = "Herdr unreachable marker I";
    await addCard(page, text);
    const dialog = await openSendDialog(page, text);
    await page.getByTestId("herdr-send-target").click();
    await expect(page.getByTestId("herdr-send-target-unreachable")).toHaveText("lab · not reachable");
    await page.keyboard.press("Escape");
    // The popover closes with an animation: the second Escape goes to the dialog only after it.
    await expect(page.getByTestId("herdr-send-target-search")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await openCardMenuGroup(page, text, "menu-herdr");
    await expect(page.getByTestId("menu-run-in-terminal-unreachable")).toHaveText("lab · not reachable");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("card-menu")).toBeHidden();

    // Edit the target: the host connects.
    await openHerdrSettings(page);
    await row.getByTestId("herdr-host-menu").click();
    await page.getByTestId("herdr-host-edit").click();
    await expect(page.getByTestId("herdr-host-target")).toHaveValue("lab-down");
    await page.getByTestId("herdr-host-target").fill("lab");
    await page.getByTestId("herdr-host-save").click();
    await expect(row.getByTestId("herdr-host-status")).toHaveText("Connected", { timeout: 5000 });
    await backToBoard(page);
    await expect(paneRow(page, "w9:p1", hostId)).toBeVisible();
  });

  test("Herdr disabled hides the settings tab and the menu entries and keeps the strip", async ({ page }) => {
    const text = "echo disabled-marker-J";
    await gotoHerdr(page);
    await addCard(page, text);
    await runByMenu(page, text, "w2:p2");
    await page.getByTestId("herdr-run-confirm").click();
    await expect(page.getByTestId("card-send-strip")).toHaveAttribute("data-status", "ran");
    await expect(page.getByTestId("card-send-open-preview")).toBeVisible();

    // Settings > Features turns the integrations on and off. Herdr 2 and the direct agents off too: else the Agents
    // tab shows their hosts.
    await page.getByTestId("settings-button").click();
    await page.getByTestId("settings-tab-features").click();
    for (const integration of ["herdr", "hc", "direct"]) {
      await page.getByTestId(`setting-integration-${integration}`).click();
      await expect(page.getByTestId(`setting-integration-${integration}`)).not.toBeChecked();
    }
    // The settings tab of an integration that is off goes away.
    await expect(page.getByTestId("settings-tab-herdr")).toHaveCount(0);
    await expect(page.getByTestId("settings-tab-hc")).toHaveCount(0);
    await expect(page.getByTestId("settings-tab-direct")).toHaveCount(0);
    await backToBoard(page);

    await expect(page.getByTestId("sidebar-mode-agents")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-mode-boards")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-new")).toBeVisible();
    // The strip stays, read only.
    const strip = page.getByTestId("card-send-strip");
    await expect(strip).toHaveAttribute("data-status", "ran");
    await expect(page.getByTestId("card-send-open-preview")).toHaveCount(0);

    await openCardMenu(page, text);
    await expect(page.getByTestId("menu-edit")).toBeVisible();
    await expect(page.getByTestId("menu-send-to-agent")).toHaveCount(0);
    await expect(page.getByTestId("menu-herdr")).toHaveCount(0);
    await expect(page.getByTestId("menu-run-in-terminal")).toHaveCount(0);
    await expect(page.getByTestId("menu-new-agent")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("card-menu")).toBeHidden();

    await page.keyboard.press("ControlOrMeta+Shift+h");
    await expect(toast(page, "Agents are off. Turn on Direct agents, Herdr or Herdr 2 in Settings > Features.")).toBeVisible();
    await expect(page.getByTestId("herdr-sidebar")).toHaveCount(0);
  });

  test("not found and not running states, Start Herdr brings this computer back to live", async ({ page }) => {
    await gotoHerdr(page);
    await openHerdrMode(page);
    await expect(paneRow(page, "w1:p1")).toBeVisible({ timeout: 5000 });
    const state = hostGroup(page, LOCAL).getByTestId("herdr-host-state");

    // Herdr not found and no SSH host: the hosts of Herdr hide (the Agents tab keeps the hosts of Herdr 2), the
    // settings tab tells why.
    await herdrFake(page, "setInstalled", false);
    await expect(hostGroup(page, LOCAL)).toHaveCount(0, { timeout: 5000 });
    await openHerdrSettings(page);
    await expect(page.getByTestId("herdr-local-row")).toContainText("Herdr not found");
    // The desktop webview opens no browser: the button copies the address.
    await page.getByTestId("herdr-install-guide").click();
    await expect(toast(page, "Link copied: https://herdr.dev")).toBeVisible();
    await backToBoard(page);

    await herdrFake(page, "setInstalled", true);
    await openHerdrMode(page);
    await expect(paneRow(page, "w1:p1")).toBeVisible({ timeout: 5000 });

    await herdrFake(page, "setRunning", false);
    await expect(state).toHaveAttribute("data-kind", "not-running", { timeout: 5000 });
    await expect(state).toContainText("Herdr is not running");
    await page.getByTestId("herdr-start-server").click();
    await expect(state).toBeHidden({ timeout: 5000 });
    await expect(hostGroup(page, LOCAL)).toContainText("Live");
    await expect(hostGroup(page, LOCAL).getByTestId("herdr-pane-row")).toHaveCount(5);
  });

  test("New agent from card starts an agent on a new tab and sends the card", async ({ page }) => {
    const text = "Refactor invoice service";
    const name = "refactor-invoice-service";
    await gotoHerdr(page);
    await addCard(page, text);
    await openCardMenuGroup(page, text, "menu-herdr");
    await page.getByTestId("menu-new-agent").click();

    const dialog = page.getByTestId("new-agent-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("New agent from card");
    await expect(page.getByTestId("new-agent-host")).toContainText("This computer");
    await expect(page.getByTestId("new-agent-folder")).toHaveValue("~/dev/prompt-forger");
    await expect(page.getByTestId("new-agent-name")).toHaveValue(name);
    await expect(page.getByTestId("new-agent-place")).toContainText("New tab in toko");
    // The Agent list has a search: Enter picks the first match.
    await page.getByTestId("new-agent-kind").click();
    await page.getByTestId("new-agent-kind-search").fill("cla");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("new-agent-kind")).toContainText("claude");
    await page.getByTestId("new-agent-kind").click();
    await page.getByTestId("new-agent-kind-search").fill("pi");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("new-agent-kind")).toContainText("pi");
    await expect(page.getByTestId("new-agent-prompt")).toContainText(text);
    await expect(page.getByTestId("new-agent-reply-card")).toBeChecked();

    // A bad name keeps the dialog open.
    await page.getByTestId("new-agent-name").fill("bad name");
    await page.getByTestId("new-agent-start").click();
    await expect(page.getByTestId("new-agent-error")).toHaveText("Use letters, digits, dot, dash or underscore.");
    await expect(dialog).toBeVisible();

    await page.getByTestId("new-agent-name").fill(name);
    await page.getByTestId("new-agent-start").click();
    await expect(dialog).toBeHidden({ timeout: REPLY_TIMEOUT });

    // The card and its reply fold into a stack: expand it to read the strip.
    const strip = await waitForReply(page, text, { expand: true });
    await expect(strip).toContainText(name);
    await expect(cardNode(page, `Reply from ${name}`)).toBeVisible();

    // The new agent shows on its own tab in the Herdr mode.
    const sidebar = await openHerdrMode(page);
    await expect(sidebar.getByTestId("herdr-tab").filter({ hasText: name })).toBeVisible();
    await expect(hostGroup(page, LOCAL).getByTestId("herdr-pane-row").filter({ hasText: name })).toBeVisible();
  });
});
