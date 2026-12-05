// Herdr round 4 (change herdr-round-4, design 5): one send dialog (H33), agent queue (H29), forced start (H30),
// Day capsules (H31), reply cards (H32), Herdr sidebar (H34). The template band and the image strip (H35) and the
// relink after a Herdr restart (H36) have unit tests only. The fake Herdr world: see herdr-helpers.ts. claude (w1:p3) works and stays working until a
// test sets it idle, so its queue holds. w1:p3 has no label: its name is its folder, "prompt-forger" (paneName).
import type { Locator, Page } from "@playwright/test";
import { cardNode, closeFloatingEditor, expect, openCardMenu, test } from "./fixtures";
import {
  LOCAL,
  REPLY_TIMEOUT,
  addCard,
  agentItem,
  confirmSend,
  gotoHerdr,
  herdrFake,
  hostGroup,
  openHerdrMode,
  openSendDialog,
  paneRow,
  sendByMenu,
  toast,
} from "./herdr-helpers";

const FIRST = "Queue first marker";
const SECOND = "Queue second marker";
const TIMED = "Queue timed marker";

function titles(...names: string[]): RegExp[] {
  return names.map((name) => new RegExp(name));
}

function queueRow(preview: Locator, title: string): Locator {
  return preview.getByTestId("agent-queue-row").filter({ hasText: title });
}

function strip(page: Page, text: string): Locator {
  return cardNode(page, text).getByTestId("card-send-strip");
}

/** Queues three sends to claude (working): two When idle, then one At a time (in 1 h). No reply cards: a reply card
 * repeats the card text, and the card locators must stay unique. */
async function queueThreeSends(page: Page): Promise<void> {
  await addCard(page, FIRST, { x: 450, y: 200 });
  await addCard(page, SECOND, { x: 450, y: 400 });
  await addCard(page, TIMED, { x: 450, y: 600 });
  await sendByMenu(page, FIRST, "w1:p3", { moment: "idle", replyCard: false });
  await expect(toast(page, "Queued for prompt-forger.")).toBeVisible();
  await expect(strip(page, FIRST)).toHaveAttribute("data-status", "scheduled");

  // A card without a send opens on the last agent used, with its queue size.
  await openSendDialog(page, SECOND);
  const target = page.getByTestId("herdr-send-target");
  await expect(target).toContainText("claude");
  await expect(target.getByTestId("agent-select-queued")).toHaveText("1 queued");
  await confirmSend(page, { moment: "idle", replyCard: false });

  await sendByMenu(page, TIMED, "w1:p3", { moment: "time", preset: "In 1 h", replyCard: false });
  await expect(toast(page, "Scheduled for")).toBeVisible();
  await expect(strip(page, TIMED)).toContainText("Scheduled");
}

/** Opens the Queue tab of claude with the queue badge of its sidebar row. */
async function openClaudeQueue(page: Page): Promise<Locator> {
  await openHerdrMode(page);
  await paneRow(page, "w1:p3").getByTestId("herdr-queue-badge").click();
  const preview = page.locator('[data-testid="terminal-preview"][data-pane-id="w1:p3"]');
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId("terminal-preview-tab-queue")).toHaveAttribute("aria-selected", "true");
  return preview;
}

test.describe("Herdr queue and round 4", () => {
  test("Send to agent... opens the dialog on the default agent; without a live agent the item is disabled", async ({ page }) => {
    const text = "Dialog marker D1";
    await gotoHerdr(page);
    await addCard(page, `${text}\nline two\nline three\nline four`);
    const dialog = await openSendDialog(page, text);
    await expect(dialog.getByRole("heading", { name: "Send to agent" })).toBeVisible();
    await expect(page.getByTestId("herdr-send-title")).toHaveText(text);

    // No send yet and no recent agent: the first live agent that is not blocked, on two lines.
    const target = page.getByTestId("herdr-send-target");
    await expect(target).toContainText("impl-invoice");
    await expect(target).toContainText("This computer · toko / agents · ~/dev/prompt-forger");

    // Header and Footer side by side.
    const header = await page.getByTestId("herdr-send-header").boundingBox();
    const footer = await page.getByTestId("herdr-send-footer").boundingBox();
    if (header === null || footer === null) throw new Error("The template selects are not visible");
    expect(Math.abs(header.y - footer.y)).toBeLessThan(2);
    expect(header.x).toBeLessThan(footer.x);

    // The preview folds to 3 lines.
    const fold = page.getByTestId("herdr-send-text-toggle");
    await expect(fold).toHaveText(/^Show full text \(\d+ lines\)$/);
    await fold.click();
    await expect(fold).toHaveText("Show less");

    // One moment choice. Forced start shows only for a send later, checked by default.
    await expect(page.getByTestId("herdr-send-later-now")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("herdr-send-forced-start")).toHaveCount(0);
    const confirm = page.getByTestId("herdr-send-confirm");
    await expect(confirm).toContainText("Send");
    await page.getByTestId("herdr-send-later-idle").click();
    await expect(page.getByTestId("herdr-send-forced-start")).toBeChecked();
    await expect(confirm).toContainText("Schedule");
    await page.getByTestId("herdr-send-later-now").click();
    await expect(page.getByTestId("herdr-send-forced-start")).toHaveCount(0);

    // The agent select searches the agents.
    await target.click();
    await page.getByTestId("herdr-send-target-search").fill("docs");
    await expect(page.getByTestId("herdr-send-target-item")).toHaveCount(1);
    await agentItem(page, "w2:p1").click();
    await expect(target).toContainText("docs-check");
    await page.getByTestId("herdr-send-reply-card").setChecked(false);
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Sent to docs-check.")).toBeVisible();

    // The last agent of the card comes first.
    await openSendDialog(page, text);
    await expect(target).toContainText("docs-check");
    await page.getByTestId("herdr-send-cancel").click();
    await expect(dialog).toBeHidden();

    // Herdr stops: no agent, the item is disabled. Herdr 2 (hc-pi) and the direct agents give agents too: Settings >
    // Features turns them off.
    await herdrFake(page, "setRunning", false);
    await openHerdrMode(page);
    await expect(hostGroup(page, LOCAL).getByTestId("herdr-host-state")).toHaveAttribute("data-kind", "not-running", { timeout: 5000 });
    await page.getByTestId("settings-button").click();
    await page.getByTestId("settings-tab-features").click();
    for (const integration of ["hc", "direct"]) {
      await page.getByTestId(`setting-integration-${integration}`).click();
      await expect(page.getByTestId(`setting-integration-${integration}`)).not.toBeChecked();
    }
    await page.getByTestId("settings-back").click();
    await expect(page.getByTestId("canvas")).toBeVisible();
    await closeFloatingEditor(page);
    await openCardMenu(page, text);
    const item = page.getByTestId("menu-send-to-agent");
    await expect(item).toHaveText("No agent available");
    await expect(item).toHaveAttribute("aria-disabled", "true");
  });

  test("the agent queue: order, Waits for, keyboard reorder, Send now, Cancel, then the sends go in order", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoHerdr(page);
    // The default 1200 ms: the Running row of each send stays long enough to check it.
    await herdrFake(page, "setReplyDelay", 1200);
    await queueThreeSends(page);

    // The badge of the sidebar row counts the queue and opens the Queue tab.
    const preview = await openClaudeQueue(page);
    const badge = paneRow(page, "w1:p3").getByTestId("herdr-queue-badge");
    await expect(badge).toHaveText("3");
    await expect(preview.getByTestId("terminal-preview-tab-queue")).toHaveAccessibleName("Queue (3)");

    // claude works on a task without a Toko send: a fixed Working row, then the queue in the order of the sends.
    await expect(preview.getByTestId("agent-queue-running")).toHaveText("Working");
    const rows = preview.getByTestId("agent-queue-row");
    await expect(rows).toHaveText(titles(FIRST, SECOND, TIMED));
    await expect(queueRow(preview, FIRST).getByTestId("agent-queue-moment")).toHaveText("When idle");
    await expect(queueRow(preview, TIMED).getByTestId("agent-queue-moment")).toHaveText(/^At /);
    await expect(preview.getByTestId("agent-queue-forced")).toHaveCount(3);
    await expect(preview.getByTestId("agent-queue-wait")).toHaveCount(0);
    await expect(preview).toContainText("Toko sends the next item when claude is idle.");

    // Alt+Up twice: the send at a time goes first and holds the sends after it.
    const timed = queueRow(preview, TIMED);
    await timed.press("Alt+ArrowUp");
    await expect(rows).toHaveText(titles(FIRST, TIMED, SECOND));
    await expect(timed).toBeFocused();
    await timed.press("Alt+ArrowUp");
    await expect(rows).toHaveText(titles(TIMED, FIRST, SECOND));
    await expect(preview.getByTestId("agent-queue-wait")).toHaveCount(2);
    await expect(queueRow(preview, FIRST).getByTestId("agent-queue-wait")).toHaveText(/^Waits for: At .+ above$/);

    // Alt+Down: only the last send waits for it.
    await timed.press("Alt+ArrowDown");
    await expect(rows).toHaveText(titles(FIRST, TIMED, SECOND));
    await expect(preview.getByTestId("agent-queue-wait")).toHaveCount(1);
    await expect(queueRow(preview, SECOND).getByTestId("agent-queue-wait")).toBeVisible();

    // Send now on a working agent: the send goes first, when idle.
    await queueRow(preview, SECOND).hover();
    await queueRow(preview, SECOND).getByTestId("agent-queue-send-now").click();
    await expect(toast(page, "It goes next: prompt-forger is working.")).toBeVisible();
    await expect(rows).toHaveText(titles(SECOND, FIRST, TIMED));
    await expect(queueRow(preview, SECOND).getByTestId("agent-queue-moment")).toHaveText("When idle");

    // Cancel: the send leaves the queue and its strip shows the stop.
    await timed.hover();
    await timed.getByTestId("agent-queue-cancel").click();
    await expect(rows).toHaveText(titles(SECOND, FIRST));
    await expect(badge).toHaveText("2");
    await expect(strip(page, TIMED)).toHaveAttribute("data-status", "stopped");

    // claude is idle: the sends go one at a time, in the queue order.
    await herdrFake(page, "setStatus", null, "w1:p3", "idle");
    const running = preview.getByTestId("agent-queue-running");
    await expect(running).toContainText(SECOND, { timeout: REPLY_TIMEOUT });
    await expect(running).toContainText("Running");
    await expect(rows).toHaveText(titles(FIRST));
    await expect(strip(page, SECOND)).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
    await expect(strip(page, FIRST)).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
    await expect(preview.getByTestId("agent-queue-empty")).toBeVisible();
    await expect(badge).toHaveCount(0);
  });

  test("a drag of a queue row changes the order, and the order stays", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoHerdr(page);
    await queueThreeSends(page);
    let preview = await openClaudeQueue(page);
    const rows = () => preview.getByTestId("agent-queue-row");
    await expect(rows()).toHaveText(titles(FIRST, SECOND, TIMED));

    // Native drag and drop: a drop on the top half of the first row inserts before it.
    await queueRow(preview, TIMED).dragTo(queueRow(preview, FIRST), { targetPosition: { x: 40, y: 4 } });
    await expect(rows()).toHaveText(titles(TIMED, FIRST, SECOND));

    await preview.getByTestId("terminal-preview-close").click();
    await expect(preview).toBeHidden();
    preview = await openClaudeQueue(page);
    await expect(rows()).toHaveText(titles(TIMED, FIRST, SECOND));
  });

  test("Forced start: a queued send to a closed agent starts the agent again, then sends; off, the send fails", async ({ page }) => {
    test.setTimeout(60_000);
    const off = "Forced start off marker";
    const on = "Forced start on marker";
    await gotoHerdr(page);

    // Off, on docs-check: it works, so the send waits; then its pane closes.
    await herdrFake(page, "setStatus", null, "w2:p1", "working");
    await addCard(page, off, { x: 450, y: 250 });
    await sendByMenu(page, off, "w2:p1", { moment: "idle", replyCard: false, forcedStart: false });
    await expect(strip(page, off)).toHaveAttribute("data-status", "scheduled");
    await herdrFake(page, "closePane", null, "w2:p1");
    await expect(strip(page, off)).toHaveAttribute("data-status", "failed", { timeout: REPLY_TIMEOUT });
    // The finish notification (H37) gives the failure, with the error as its second line.
    await expect(toast(page, "pi · docs-check failed:")).toContainText("The pane is closed.");

    // On (the default), on claude: Toko opens a tab with the same name and starts claude again, then sends.
    await addCard(page, on, { x: 450, y: 500 });
    await sendByMenu(page, on, "w1:p3", { moment: "idle", replyCard: false });
    await expect(strip(page, on)).toHaveAttribute("data-status", "scheduled");
    await herdrFake(page, "closePane", null, "w1:p3");
    await expect(toast(page, "Started claude again in toko / main.")).toBeVisible({ timeout: REPLY_TIMEOUT });
    await expect(strip(page, on)).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
    await expect(strip(page, on)).toContainText("claude");

    // The new claude pane is in a new tab "main" of toko (the old tab closed with its pane).
    await openHerdrMode(page);
    await expect(paneRow(page, "w1:p3")).toHaveCount(0);
    await expect(hostGroup(page, LOCAL).getByTestId("herdr-pane-row").filter({ hasText: "claude" })).toHaveCount(1);
    await expect(hostGroup(page, LOCAL).getByTestId("herdr-tab")).toHaveText(["agents", "main"]);
  });

  test("a reply card is Ready with the tag agent-reply and a provenance comment, and its agent link reveals the agent", async ({ page }) => {
    const text = "Reply tags marker R1";
    await gotoHerdr(page);
    await addCard(page, text, { x: 450, y: 300 });
    await sendByMenu(page, text, "w1:p1");
    // The reply card repeats the source text: the locator targets its title.
    const reply = cardNode(page, "Reply from impl-invoice");
    await expect(reply).toBeVisible({ timeout: REPLY_TIMEOUT });
    const tags = reply.getByTestId("tag-chip");
    await expect(tags.filter({ hasText: "agent-reply" })).toHaveCount(1);
    await expect(tags.filter({ hasText: "toko/agents/pi" })).toHaveCount(0);
    await reply.getByText("Reply from impl-invoice").first().click();
    const inspector = page.getByTestId("inspector");
    await expect(inspector.getByTestId("status-select")).toContainText("Ready");
    // The provenance is an Agent comment.
    await inspector.getByTestId("tab-comments").click();
    const comment = inspector.getByTestId("comment-item");
    await expect(comment).toHaveCount(1);
    await expect(comment.getByTestId("comment-author")).toHaveText("Agent");
    await expect(comment).toContainText("Reply from pi · impl-invoice · toko / agents · local · sent ");
    await expect(comment.getByRole("link", { name: "Source card" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Fold the workspace of the agent and hide the agents, then go back to the boards.
    const sidebar = await openHerdrMode(page);
    const toko = sidebar.locator('[data-testid="herdr-workspace"][data-workspace-id="w1"]');
    await toko.click();
    await expect(toko).toHaveAttribute("aria-expanded", "false");
    await page.getByTestId("herdr-scope-terminals").click();
    await page.getByTestId("sidebar-mode-boards").click();
    await expect(sidebar).toBeHidden();

    // The agent link shows the Herdr sidebar, unfolds the tree and lights the row of the agent.
    const link = reply.getByTestId("send-strip-agent-link");
    await link.click();
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId("herdr-scope-all")).toHaveAttribute("aria-pressed", "true");
    await expect(toko).toHaveAttribute("aria-expanded", "true");
    const row = paneRow(page, "w1:p1");
    await expect(row).toHaveAttribute("data-lit", "true");
    await expect(row).toBeFocused();

    // A gone agent: a toast.
    await herdrFake(page, "closePane", null, "w1:p1");
    await expect(row).toHaveCount(0, { timeout: 5000 });
    await link.click();
    await expect(toast(page, "This agent is no longer available.")).toBeVisible();
  });

  test("the Herdr sidebar: three scopes with counts, Terminals shows the plain terminals, the filter at the top", async ({ page }) => {
    await gotoHerdr(page);
    const sidebar = await openHerdrMode(page);
    await expect(paneRow(page, "w1:p1")).toBeVisible({ timeout: 5000 });
    const count = (scope: string) => page.getByTestId(`herdr-scope-${scope}`).getByTestId("herdr-scope-count");
    // The counts add the hosts of Herdr 2 (change agents-tab): hc-pi, hc-review and the terminal t2.
    await expect(count("agents")).toHaveText("6", { timeout: 5000 });
    await expect(count("terminals")).toHaveText("2");
    await expect(count("all")).toHaveText("8");
    const filter = page.getByTestId("herdr-filter");
    await expect(filter).toHaveAttribute("placeholder", "Filter all");

    await page.getByTestId("herdr-scope-terminals").click();
    await expect(page.getByTestId("herdr-scope-terminals")).toHaveAttribute("aria-pressed", "true");
    const local = hostGroup(page, LOCAL);
    const rows = local.getByTestId("herdr-pane-row");
    await expect(rows).toHaveCount(1);
    await expect(paneRow(page, "w2:p2")).toBeVisible();
    await expect(filter).toHaveAttribute("placeholder", "Filter terminals");
    await filter.fill("docs");
    await expect(local.getByText("No match.")).toBeVisible();
    await filter.fill("");
    await expect(rows).toHaveCount(1);

    await page.getByTestId("herdr-scope-agents").click();
    await expect(rows).toHaveCount(4);
    await expect(filter).toHaveAttribute("placeholder", "Filter agents");

    // The filter is at the top, under the scope switch and above the tree; the drag hint stays at the bottom.
    const scopes = await page.getByTestId("herdr-scope-agents").boundingBox();
    const field = await filter.boundingBox();
    const first = await rows.first().boundingBox();
    const last = await rows.last().boundingBox();
    const hint = await sidebar.getByText("Drag an agent onto a card to send it.").boundingBox();
    if (scopes === null || field === null || first === null || last === null || hint === null) throw new Error("The sidebar parts are not visible");
    expect(field.y).toBeGreaterThan(scopes.y);
    expect(field.y).toBeLessThan(first.y);
    expect(hint.y).toBeGreaterThan(last.y);
  });

  test("a send at a time shows on the Day view as a capsule; a drag changes its time, a click opens the queue", async ({ page }) => {
    // ponytail: real clock; the send in 1 h must stay on the shown day. Use page.clock if this skip shows too often.
    test.skip(new Date().getHours() >= 21, "The send in 1 h and the drag must stay on today.");
    const text = "Day capsule marker";
    await gotoHerdr(page);
    await addCard(page, text);
    await sendByMenu(page, text, "w1:p3", { moment: "time", preset: "In 1 h", replyCard: false });
    await expect(strip(page, text)).toHaveAttribute("data-status", "scheduled");

    await page.getByTestId("day-button").click();
    await expect(page.getByTestId("day-view")).toBeVisible();
    const capsule = page.getByTestId("day-agent-send").getByRole("button");
    await expect(capsule).toHaveCount(1);
    await expect(capsule).toContainText(`claude · ${text}`);
    const before = await capsule.getAttribute("aria-label");

    // A drag to the right: the drag tip shows the time, the drop saves it.
    await capsule.hover();
    const box = await capsule.boundingBox();
    if (box === null) throw new Error("The capsule is not visible");
    await page.mouse.move(box.x + 12, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 72, box.y + box.height / 2, { steps: 10 });
    await expect(page.getByTestId("day-drag-tip")).toBeVisible();
    await page.mouse.up();
    await expect.poll(() => capsule.getAttribute("aria-label")).not.toBe(before);

    // A click opens the queue of the agent.
    await capsule.click();
    const preview = page.locator('[data-testid="terminal-preview"][data-pane-id="w1:p3"]');
    await expect(preview.getByTestId("terminal-preview-tab-queue")).toHaveAttribute("aria-selected", "true");
    await expect(queueRow(preview, text).getByTestId("agent-queue-moment")).toHaveText(/^At /);
  });
});
