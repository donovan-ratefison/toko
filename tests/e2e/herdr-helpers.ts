// Shared helpers of the Herdr specs (herdr.spec.ts, herdr-queue.spec.ts, herdr-history.spec.ts, herdr-robots.spec.ts).
// Browser build: Herdr is the deterministic fake of src/herdr/fake-transport.ts, controlled through
// window.__tokoHerdrFake. A new page load gives a new fake world. The fake agent writes result.md, result.json or
// reply.md when the prompt names the path: "Answer from <agent> in a file.", the plan of setPlanAnswer, "Reply from
// <agent> in a file.". Reply in a file is checked at each open of the send dialog (H42): to read the screen, uncheck it
// with replyFromScreen or the replyInFile choice of confirmSend.
// gotoHerdr loads the app and makes the fake agent reply after 300 ms. Fake ids: this computer w1:p1 pi impl-invoice
// idle, w1:p2 pi impl-ui blocked (tab w1:t1 "agents"), w1:p3 claude working (tab w1:t2 "main"), w2:p1 pi docs-check
// done, w2:p2 terminal shell; each SSH target w9:p1 pi train-eval done, w9:p2 terminal logs; a target that contains "down"
// is unreachable.
import type { Locator, Page } from "@playwright/test";
import { cardNode, createCard, expect, gotoApp, openCardMenu, openCardMenuGroup } from "./fixtures";

/** gotoHerdr: the fake agent replies after 300 ms (1200 ms in the browser build). A test that must see a send wait sets
 * a longer delay with setReplyDelay. The local refresh runs every second, SSH every 5 s. */
export const REPLY_DELAY_MS = 300;
export const REPLY_TIMEOUT = 10_000;
export const LOCAL = "local";

/** Control of the fake Herdr (same shape as FakeHerdrControl in src/herdr/fake-transport.ts). sshTarget null: this
 * computer. */
interface FakeControl {
  setInstalled(installed: boolean): void;
  setRunning(running: boolean): void;
  setStatus(sshTarget: string | null, paneId: string, status: string): void;
  focusedPane(sshTarget: string | null): string | null;
  /** data: base64. Toko writes task.md, prompt.md and the images; the fake agent writes the answer files. */
  writtenFiles(): { sshTarget: string | null; path: string; data: string }[];
  closePane(sshTarget: string | null, paneId: string): void;
  setAnswerFiles(mode: "write" | "skip" | "invalid-once" | "late" | "rewrite"): void;
  setPlanAnswer(json: string): void;
  setReplyDelay(ms: number): void;
}

/** Calls a method of the fake Herdr in the page. */
export async function herdrFake<K extends keyof FakeControl>(
  page: Page,
  method: K,
  ...args: Parameters<FakeControl[K]>
): Promise<ReturnType<FakeControl[K]>> {
  const result = await page.evaluate(
    ({ name, values }) => {
      const control = (window as unknown as { __tokoHerdrFake: Record<string, (...items: unknown[]) => unknown> }).__tokoHerdrFake;
      return control[name](...values);
    },
    { name: method as string, values: args as unknown[] },
  );
  return result as ReturnType<FakeControl[K]>;
}

/** Loads the app, then makes the fake agent reply after REPLY_DELAY_MS. Each Herdr test starts with it. */
export async function gotoHerdr(page: Page): Promise<void> {
  await gotoApp(page);
  await herdrFake(page, "setReplyDelay", REPLY_DELAY_MS);
}

/** The card node that React Flow shows as selected (openCard selects the card). */
export function selectedCard(page: Page): Locator {
  return page.locator(".react-flow__node.selected").getByTestId("card-node");
}

/** A click on an empty spot at the top left of the canvas: no card stays selected. */
export async function clearSelection(page: Page): Promise<void> {
  // Escape clears the selection of the canvas; a click on an empty place of the pane is the fallback.
  await expect(async () => {
    await page.keyboard.press("Escape");
    if ((await selectedCard(page).count()) > 0) await page.locator(".react-flow__pane").click({ position: { x: 30, y: 120 } });
    await expect(selectedCard(page)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
}

export function notificationRow(page: Page, title: string): Locator {
  return page.getByTestId("notification-row").filter({ hasText: title });
}

/** Unchecks Reply in a file in the open send dialog (H42, checked at each open): the send reads the reply from the
 * screen of the fake agent, and the send preview has no reply footer. */
export async function replyFromScreen(page: Page): Promise<void> {
  await page.getByTestId("herdr-send-reply-file").setChecked(false);
}

/** Creates a card, then leaves the editor. */
export async function addCard(page: Page, text: string, position?: { x: number; y: number }): Promise<void> {
  await createCard(page, text, position);
  await page.keyboard.press("Escape");
}

/** Opens the Agents tab with the All scope, so the plain terminals show too. The tab lists the hosts of Herdr, then
 * the hosts of Herdr 2 (change agents-tab). */
export async function openHerdrMode(page: Page): Promise<Locator> {
  await page.getByTestId("sidebar-mode-agents").click();
  const sidebar = page.getByTestId("herdr-sidebar");
  await expect(sidebar).toBeVisible();
  await page.getByTestId("herdr-scope-all").click();
  return sidebar;
}

export function hostGroup(page: Page, hostId: string): Locator {
  return page.locator(`[data-testid="herdr-host"][data-host-id="${hostId}"]`);
}

export function paneRow(page: Page, paneId: string, hostId = LOCAL): Locator {
  return hostGroup(page, hostId).locator(`[data-testid="herdr-pane-row"][data-pane-id="${paneId}"]`);
}

export function toast(page: Page, text: string): Locator {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

/** Drags a row of the Herdr sidebar onto the card. Returns before the release, with the pointer on the card. */
export async function dragRowOver(page: Page, row: Locator, card: Locator): Promise<void> {
  const from = await row.boundingBox();
  const to = await card.boundingBox();
  if (from === null || to === null) throw new Error("The row or the card is not visible");
  // Press on the first line of the row: the row buttons do not start a drag.
  await page.mouse.move(from.x + 24, from.y + 12);
  await page.mouse.down();
  // Several pointer moves: the first one passes the 4 px threshold, the next ones find the card.
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
}

/** Opens the send dialog from the card menu (H33: one item, the dialog opens on the default agent). */
export async function openSendDialog(page: Page, text: string): Promise<Locator> {
  await openCardMenu(page, text);
  await page.getByTestId("menu-send-to-agent").click();
  const dialog = page.getByTestId("herdr-send-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

/** A row of the agent select of the send dialog (open the select first). */
export function agentItem(page: Page, paneId: string, hostId = LOCAL): Locator {
  return page.locator(`[data-testid="herdr-send-target-item"][data-host-id="${hostId}"][data-pane-id="${paneId}"]`);
}

/** Picks the agent in the agent select of the open send dialog. */
export async function pickAgent(page: Page, paneId: string, hostId = LOCAL): Promise<void> {
  await page.getByTestId("herdr-send-target").click();
  await agentItem(page, paneId, hostId).click();
  await expect(page.getByTestId("herdr-send-target-search")).toBeHidden();
}

export interface SendChoices {
  /** Now (default), At a time or When idle. */
  moment?: "now" | "time" | "idle";
  /** A preset of the At a time picker. Default "In 1 h". */
  preset?: "In 5 min" | "In 1 h" | "Tomorrow 9:00";
  /** Unset: the dialog default. */
  replyCard?: boolean;
  forcedStart?: boolean;
  /** Reply in a file. Unset: the dialog default (checked). */
  replyInFile?: boolean;
  /** Clear context first. Unset: the dialog default (checked for a new topic, setting clearNewTopics). Checked, a Now
   * send to a working agent waits in its queue (H49): uncheck it to steer the agent. */
  clearFirst?: boolean;
}

/** Sets the moment and the options of the open send dialog, then clicks Send or Schedule. */
export async function confirmSend(page: Page, choices: SendChoices = {}): Promise<void> {
  const moment = choices.moment ?? "now";
  await page.getByTestId(`herdr-send-later-${moment}`).click();
  if (moment === "time") {
    await page.getByTestId("herdr-send-later-at").click();
    await page.getByTestId("herdr-send-later-at-preset").filter({ hasText: choices.preset ?? "In 1 h" }).click();
  }
  if (choices.replyCard !== undefined) await page.getByTestId("herdr-send-reply-card").setChecked(choices.replyCard);
  if (choices.forcedStart !== undefined) await page.getByTestId("herdr-send-forced-start").setChecked(choices.forcedStart);
  if (choices.replyInFile !== undefined) await page.getByTestId("herdr-send-reply-file").setChecked(choices.replyInFile);
  if (choices.clearFirst !== undefined) await page.getByTestId("herdr-send-clear").setChecked(choices.clearFirst);
  await page.getByTestId("herdr-send-confirm").click();
  await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();
}

/** Sends the card from the card menu: the dialog, the agent, the moment and the options. */
export async function sendByMenu(
  page: Page,
  text: string,
  paneId: string,
  choices: SendChoices & { hostId?: string } = {},
): Promise<void> {
  await openSendDialog(page, text);
  await pickAgent(page, paneId, choices.hostId);
  await confirmSend(page, choices);
}

/** The collapsed stack whose root card shows this text (change card-stacks). */
export function stackNode(page: Page, text: string): Locator {
  return page.getByTestId("stack-node").filter({ has: page.getByTestId("stack-title").filter({ hasText: text }) });
}

/**
 * Waits for the end of a send with Reply card on. The reply card folds the sent card and its reply into a collapsed
 * stack in show last (collapseNewChain): the board shows the stack and the reply card, and hides the sent card with
 * its strip. expand: Expand in the stack menu shows the cards again, then the strip of the card is replied. An
 * expanded stack stays expanded, so a next reply on this chain does not fold it again. Returns the strip of the card.
 */
export async function waitForReply(page: Page, text: string, { expand = false }: { expand?: boolean } = {}): Promise<Locator> {
  const stack = stackNode(page, text);
  await expect(stack).toBeVisible({ timeout: REPLY_TIMEOUT });
  // The reply card can repeat the card text: only the sent card has a strip.
  const strip = cardNode(page, text).getByTestId("card-send-strip");
  if (!expand) return strip;
  await stack.click({ button: "right" });
  await page.getByTestId("stack-menu-expand").click();
  await expect(stack).toHaveCount(0);
  await expect(strip).toHaveAttribute("data-status", "replied");
  return strip;
}

/** Opens Herdr in the card menu, then picks the plain terminal in its Run in terminal section. */
export async function runByMenu(page: Page, text: string, paneId: string, hostId = LOCAL): Promise<void> {
  await openCardMenuGroup(page, text, "menu-herdr");
  await page.locator(`[data-testid="menu-run-in-terminal-item"][data-host-id="${hostId}"][data-pane-id="${paneId}"]`).click();
}
