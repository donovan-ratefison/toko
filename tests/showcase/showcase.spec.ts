// The showcase videos of the README: one test per video, with mock data (the memory adapter and the fake agents of
// the browser build). Each test builds its data off camera, marks the start, plays the feature with a visible
// pointer, then marks the end. Run: make showcase (then scripts/showcase.sh cuts and converts the videos).
import type { Page } from "@playwright/test";
import { cardNode, createCard, expect, gotoApp, test } from "../e2e/fixtures";
import { herdrFake, hostGroup, openHerdrMode } from "../e2e/herdr-helpers";
import { addPointer, click, clipMarks, doubleClick, moveTo, point, type } from "./human";

const DIRECT = "direct:@local";

interface Script {
  text: string;
  model: string;
  tools: { name: string; input: Record<string, string> }[];
}

const FIX_REFRESH: Script = {
  model: "claude-opus-5-5",
  tools: [
    { name: "Grep", input: { pattern: "refreshTimer" } },
    { name: "Read", input: { file_path: "/home/me/dev/shop-api/src/auth/session.ts" } },
    { name: "Edit", input: { file_path: "/home/me/dev/shop-api/src/auth/session.ts" } },
    { name: "Bash", input: { command: "pnpm test auth" } },
  ],
  text: [
    "Token refresh fixed",
    "",
    "## Cause",
    "",
    "The refresh timer starts at login and never starts again. After 15 minutes the access token ends, also for an active user.",
    "",
    "## Fix",
    "",
    "- `src/auth/session.ts`: start the timer again after each refresh.",
    "- `src/auth/session.test.ts`: new test, an active user after 20 minutes.",
    "",
    "All 48 tests pass.",
  ].join("\n"),
};

const RELEASE_NOTES: Script = {
  model: "claude-opus-5-5",
  tools: [{ name: "Bash", input: { command: "git log v1.3.0..HEAD --oneline" } }],
  text: ["Release notes for Shop API 1.4", "", "- Sessions stay open while you work.", "- Faster search in the order list.", "- Export the invoices as CSV."].join("\n"),
};

const LOG_REFRESH: Script = {
  model: "claude-opus-5-5",
  tools: [
    { name: "Edit", input: { file_path: "/home/me/dev/shop-api/src/auth/session.ts" } },
    { name: "Bash", input: { command: "pnpm test auth" } },
  ],
  text: "Done. Each refresh now writes `session refreshed` at debug level, with the user id and the new expiry time. The tests pass.",
};

async function setReply(page: Page, script: Script | null, delayMs: number): Promise<void> {
  await herdrFake(page, "setReplyDelay", delayMs);
  await page.evaluate((value) => {
    (window as unknown as { __tokoHerdrFake: { direct: { setReply(script: unknown): void } } }).__tokoHerdrFake.direct.setReply(value);
  }, script);
}

/** Adds the direct claude agent "api" in the Agents tab. */
async function addDirectAgent(page: Page): Promise<void> {
  await openHerdrMode(page);
  await page.getByTestId(`herdr-host-toggle-${DIRECT}`).hover();
  await hostGroup(page, DIRECT).getByTestId("herdr-add").click();
  await page.getByTestId("new-agent-command").fill("claude");
  await page.getByTestId("new-agent-folder").fill("/home/me/dev/shop-api");
  await page.getByTestId("new-agent-name").fill("api");
  await page.getByTestId("new-agent-start").click();
  const row = hostGroup(page, DIRECT).getByTestId("herdr-pane-row");
  await expect(row).toHaveCount(1);
}

/** Closes the inspector and clears the selection, so the board is calm before the clip starts. */
async function calm(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  const close = page.getByTestId("inspector-close");
  if (await close.isVisible()) await close.click();
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 400 } });
  await page.mouse.move(1100, 700);
  // The toasts of the setup must be gone.
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(600);
}

/** Sends the card with the card menu and the send dialog, as the user does. */
async function sendCard(page: Page, title: string): Promise<void> {
  await click(cardNode(page, title), { button: "right" });
  await click(page.getByTestId("menu-send-to-agent"));
  const dialog = page.getByTestId("herdr-send-dialog");
  await expect(dialog).toBeVisible();
  // The only direct agent is the default target.
  await expect(page.getByTestId("herdr-send-target")).toContainText("api");
  await page.waitForTimeout(1200);
  await click(page.getByTestId("herdr-send-confirm"));
  await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await addPointer(page);
});

test("board", async ({ page }, info) => {
  const marks = clipMarks(info, "board");
  await gotoApp(page);
  await createCard(page, "Code review prompt\nYou are a senior reviewer. Read the diff and list the defects by severity.", { x: 420, y: 190 });
  await createCard(page, "Bug report template\nSteps to reproduce, expected result, actual result, version.", { x: 760, y: 190 });
  await createCard(page, "Commit message rules\nConventional prefix. One commit for each change. Say why, not how.", { x: 760, y: 470 });
  await calm(page);

  marks.start();
  await doubleClick(page, 420, 470);
  await type(page, "Release notes\nSummarize the merged changes for the users. One line for each change, no jargon.", 35);
  await page.waitForTimeout(700);
  await page.keyboard.press("Escape");
  await click(page.getByTestId("inspector-close"));
  await click(cardNode(page, "Code review prompt"));
  for (const title of ["Bug report template", "Commit message rules", "Release notes"]) {
    await point(cardNode(page, title));
    await page.keyboard.down("Shift");
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(400);
  await page.keyboard.press("g");
  await expect(page.getByTestId("frame-node")).toBeVisible();
  await page.waitForTimeout(1800);
  marks.end();
});

test("send-to-agent", async ({ page }, info) => {
  const marks = clipMarks(info, "send-to-agent");
  await gotoApp(page);
  await addDirectAgent(page);
  await createCard(page, "Fix the token refresh\nThe session ends after 15 minutes, also when the user is active. Find the cause in src/auth and fix it. Add a test.", { x: 330, y: 170 });
  await createCard(page, "Release notes\nSummarize the merged changes for the users.", { x: 330, y: 470 });
  await setReply(page, FIX_REFRESH, 9000);
  await calm(page);

  marks.start();
  await sendCard(page, "Fix the token refresh");
  const row = hostGroup(page, DIRECT).getByTestId("herdr-pane-row");
  await point(row);
  await page.waitForTimeout(300);
  await click(row.getByTestId("herdr-show-output"));
  await moveTo(page, 900, 420);
  const reply = page.getByTestId("card-node").filter({ hasText: "Token refresh fixed" });
  await expect(reply).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await click(page.getByTestId("terminal-preview-close"));
  await click(reply);
  await page.waitForTimeout(2500);
  marks.end();
});

test("threads", async ({ page }, info) => {
  const marks = clipMarks(info, "threads");
  await gotoApp(page);
  await addDirectAgent(page);
  await createCard(page, "Release notes\nSummarize the merged changes since v1.3.0 for the users.", { x: 330, y: 170 });
  await createCard(page, "Fix the token refresh\nThe session ends after 15 minutes, also when the user is active. Find the cause in src/auth and fix it. Add a test.", { x: 330, y: 470 });
  await calm(page);
  await setReply(page, RELEASE_NOTES, 300);
  await sendCard(page, "Release notes");
  await expect(page.getByTestId("card-node").filter({ hasText: "Release notes for Shop API" })).toBeVisible({ timeout: 10_000 });
  await setReply(page, FIX_REFRESH, 300);
  await sendCard(page, "Fix the token refresh");
  await expect(page.getByTestId("card-node").filter({ hasText: "Token refresh fixed" })).toBeVisible({ timeout: 10_000 });
  await setReply(page, LOG_REFRESH, 6000);
  await calm(page);

  marks.start();
  await click(page.getByTestId("threads-button"));
  await page.waitForTimeout(1500);
  await click(page.getByTestId("thread-reply-input"));
  await type(page, "Also log each refresh at debug level.", 40);
  await page.waitForTimeout(400);
  await page.keyboard.press("Enter");
  await moveTo(page, 900, 450);
  // The second stats line shows when the run of the reply ends.
  await expect(page.getByTestId("thread-message-stats")).toHaveCount(2, { timeout: 15_000 });
  await page.waitForTimeout(2500);
  marks.end();
});

test("search", async ({ page }, info) => {
  const marks = clipMarks(info, "search");
  await gotoApp(page);
  await createCard(page, "Fix the token refresh\nThe session ends after 15 minutes, also when the user is active.", { x: 330, y: 170 });
  await createCard(page, "Code review prompt\nYou are a senior reviewer. Read the diff and list the defects by severity.", { x: 700, y: 170 });
  await createCard(page, "Release notes\nSummarize the merged changes for the users.", { x: 330, y: 470 });
  await createCard(page, "Rotate the API keys\nList the services that read a key from the vault. Plan the rotation with no downtime.", { x: 700, y: 470 });
  await calm(page);

  marks.start();
  await click(page.getByTestId("search-trigger"));
  await type(page, "review", 120);
  await page.waitForTimeout(1200);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(1200);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2500);
  marks.end();
});
