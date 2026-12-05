// Herdr robots (change herdr-robots, design 8): a robot run on a new Herdr agent (H40), the answer in a file (H41),
// Reply in a file for the sends (H42). The fake Herdr world: see herdr-helpers.ts. A robot run creates the workspace
// "Toko robots"; the run uses its first tab (one tab: the sidebar shows no tab row, the agent row is under the
// workspace). The agent is "toko-<robot slug>-<6 characters>" and works in ~/.cache/toko/herdr/robots. The fake agent
// writes "Answer from <agent> in a file." to result.md, the text of setPlanAnswer to result.json, and
// "Reply from <agent> in a file." to reply.md. The run dialog fields, a failed run and Close agent: unit tests.
import type { Locator, Page } from "@playwright/test";
import { replyFooter } from "../../src/herdr/reply-file";
import { cardNode, expect, test } from "./fixtures";
import { REPLY_TIMEOUT, addCard, gotoHerdr, herdrFake, openHerdrMode, openSendDialog, paneRow, pickAgent } from "./herdr-helpers";

/** The footer of Reply in a file in the send preview, with the placeholder folder (src/herdr/reply-file.ts). */
const REPLY_FOOTER = replyFooter("~/.cache/toko/herdr/<send>");

const PLAN_OPTION = "Plan: the answer reorganizes the board";

function dockRobot(page: Page, title: string): Locator {
  return page.getByTestId("robot-dock").getByRole("button", { name: `Run ${title}`, exact: true });
}

/** The answer card of a robot run: the only card with a robot badge. */
function answerCard(page: Page): Locator {
  return page.getByTestId("card-node").filter({ has: page.getByTestId("card-robot-badge") });
}

/** Selects the card, then opens the run dialog of the robot from the dock. */
async function openRunDialog(page: Page, cardText: string, robotTitle: string): Promise<Locator> {
  // The answer card of an earlier run repeats the card text: pick the card without a robot badge.
  await cardNode(page, cardText).filter({ hasNot: page.getByTestId("card-robot-badge") }).click();
  await dockRobot(page, robotTitle).click();
  const dialog = page.getByTestId("robot-run-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Creates "New robot" from the shelf, makes it a plan bot, and sets Apply without asking. */
async function addPlanRobot(page: Page, autoApply: boolean): Promise<void> {
  await page.getByTestId("dock-add").click();
  await page.getByTestId("shelf-new-robot").click();
  await expect(dockRobot(page, "New robot")).toBeVisible();
  const inspector = page.getByTestId("inspector");
  await inspector.getByTestId("tab-bot").click();
  await inspector.getByTestId("bot-output").click();
  await page.getByRole("option", { name: PLAN_OPTION }).click();
  await expect(inspector.getByTestId("bot-output")).toContainText(PLAN_OPTION);
  const apply = inspector.getByTestId("bot-auto-apply");
  await apply.setChecked(autoApply);
  if (autoApply) await expect(apply).toBeChecked();
}

/** The text of a file that Toko or the fake agent wrote, by the end of its path. */
async function fileTexts(page: Page, name: string): Promise<{ path: string; text: string }[]> {
  const files = await herdrFake(page, "writtenFiles");
  return files
    .filter((file) => file.path.endsWith(`/${name}`))
    .map((file) => ({ path: file.path, text: Buffer.from(file.data, "base64").toString("utf8") }));
}

test.describe("Herdr robots", () => {
  test("a text robot on a claude agent: a new agent in Toko robots, the card gets result.md, then the agent and the workspace close", async ({ page }) => {
    test.setTimeout(60_000);
    const input = "Robot agent input marker R40";
    // The clock runs at the real speed until pauseAt: the pause keeps the run on the agent long enough to see its tab.
    await page.clock.install();
    await gotoHerdr(page);
    // A long reply on the paused clock: the sidebar refresh (every second) comes first.
    await herdrFake(page, "setReplyDelay", 3000);
    await addCard(page, input, { x: 450, y: 300 });
    const sidebar = await openHerdrMode(page);
    await expect(paneRow(page, "w1:p1")).toBeVisible({ timeout: 5000 });

    const dialog = await openRunDialog(page, input, "The Simplifier");
    await expect(page.getByTestId("robot-run-with-model")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("robot-run-with-herdr").click();
    await expect(page.getByTestId("robot-run-with-herdr")).toHaveAttribute("aria-checked", "true");
    // No model and no price on an agent run.
    await expect(page.getByTestId("robot-run-model")).toHaveCount(0);
    await expect(page.getByTestId("robot-run-estimate")).toHaveText("Agent run: no token cost.");
    await expect(page.getByTestId("robot-run-host")).toContainText("This computer");
    // claude is the first default kind (then the last kind used).
    await expect(page.getByTestId("robot-run-agent")).toContainText("claude");
    await expect(page.getByTestId("robot-run-command")).toHaveValue("claude --dangerously-skip-permissions");
    await expect(page.getByTestId("robot-run-folder")).toHaveValue("");
    await expect(page.getByTestId("robot-run-folder")).toHaveAttribute("placeholder", "Run folder (isolated)");
    await expect(page.getByTestId("robot-run-folder-warning")).toHaveCount(0);

    // Paused clock: the reply of the fake agent (a 3000 ms timer) waits. Each step moves the clock by 100 ms, so the
    // sidebar refresh (every second) shows the robot agent before the agent replies.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await page.getByTestId("robot-run-run").click();
    await expect(dialog).toHaveCount(0);
    const workspace = sidebar.getByTestId("herdr-workspace").filter({ hasText: "Toko robots" });
    const agentRow = sidebar.getByTestId("herdr-pane-row").filter({ hasText: "toko-the-simplifier-" });
    await expect(async () => {
      await page.clock.runFor(100);
      await expect(workspace).toBeVisible({ timeout: 100 });
      await expect(agentRow).toHaveCount(1, { timeout: 100 });
    }).toPass({ timeout: 15_000 });
    // The agent row is in the group of Toko robots (pane ids start with the workspace id) and in the run folder.
    const workspaceId = await workspace.getAttribute("data-workspace-id");
    await expect(agentRow).toHaveAttribute("data-pane-id", new RegExp(`^${workspaceId}:`));
    await expect(agentRow).toContainText("~/.cache/toko/herdr/robots");
    await page.clock.resume();

    // The answer card gets the text of result.md, then the agent closes and the workspace closes with it.
    const answer = answerCard(page);
    await expect(answer).toContainText(/Answer from toko-the-simplifier-[0-9a-f]{6} in a file\./, { timeout: REPLY_TIMEOUT });
    await expect(agentRow).toHaveCount(0, { timeout: 5000 });
    await expect(workspace).toHaveCount(0);
    const tasks = await fileTexts(page, "task.md");
    expect(tasks).toHaveLength(1);
    expect(tasks[0].text).toContain(input);
    expect(await fileTexts(page, "result.md")).toHaveLength(1);

    // The run dialog keeps the last choice: Herdr agent.
    await openRunDialog(page, input, "The Simplifier");
    await expect(page.getByTestId("robot-run-with-herdr")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("robot-run-dialog").getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByTestId("robot-run-dialog")).toHaveCount(0);
  });

  test("Reply in a file: the reply card gets reply.md as Markdown; unchecked, Toko reads the screen; a new send starts checked", async ({ page }) => {
    test.setTimeout(60_000);
    const inFile = "Reply file marker R42";
    const onScreen = "Reply screen marker R42";
    await gotoHerdr(page);
    await addCard(page, inFile, { x: 450, y: 200 });
    await addCard(page, onScreen, { x: 450, y: 500 });

    // On at first: the preview ends with the footer and its placeholder folder.
    await openSendDialog(page, inFile);
    await pickAgent(page, "w1:p1");
    const replyFile = page.getByRole("checkbox", { name: "Reply in a file" });
    await expect(replyFile).toBeChecked();
    await expect(page.getByTestId("herdr-send-text")).toHaveText(`${inFile}\n\n${REPLY_FOOTER}`);
    await page.getByTestId("herdr-send-confirm").click();
    await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();

    // The reply card has the text of reply.md, as Markdown: no code block.
    const fileReply = cardNode(page, "Reply from impl-invoice");
    await expect(fileReply).toContainText("Reply from impl-invoice in a file.", { timeout: REPLY_TIMEOUT });
    // The text is the title and the body (H46): click the body.
    await fileReply.getByText("Reply from impl-invoice in a file.").last().click();
    const editor = page.getByTestId("inspector").getByTestId("card-editor");
    await expect(editor).toContainText("Reply from impl-invoice in a file.");
    await expect(editor.locator("pre")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // prompt.md holds the sent text without the footer; reply.md is in the same send folder.
    const prompts = await fileTexts(page, "prompt.md");
    const replies = await fileTexts(page, "reply.md");
    expect(prompts).toHaveLength(1);
    expect(replies).toHaveLength(1);
    expect(prompts[0].text).toContain(inFile);
    expect(prompts[0].text).not.toContain("reply.md");
    expect(replies[0].path.replace(/\/reply\.md$/, "")).toBe(prompts[0].path.replace(/\/prompt\.md$/, ""));

    // Unchecked: no footer, no file, the reply comes from the screen in a code block.
    await openSendDialog(page, onScreen);
    await pickAgent(page, "w2:p1");
    await replyFile.setChecked(false);
    await expect(page.getByTestId("herdr-send-text")).toHaveText(onScreen);
    await page.getByTestId("herdr-send-confirm").click();
    await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();
    const screenReply = cardNode(page, "Reply from docs-check");
    await expect(screenReply).toContainText("Reply from docs-check:", { timeout: REPLY_TIMEOUT });
    await expect(screenReply).not.toContainText("in a file.");
    await screenReply.getByText("Reply from docs-check").first().click();
    await expect(editor.locator("pre")).toHaveCount(1);
    await page.keyboard.press("Escape");
    expect(await fileTexts(page, "prompt.md")).toHaveLength(1);
    expect(await fileTexts(page, "reply.md")).toHaveLength(1);

    // Toko does not keep the last value: a new send starts checked. The two sent cards are in their reply stacks now:
    // the reply card of docs-check is the next card to send.
    const dialog = await openSendDialog(page, "Reply from docs-check");
    await expect(replyFile).toBeChecked();
    await page.getByTestId("herdr-send-cancel").click();
    await expect(dialog).toBeHidden();
  });

  test("reply.md after a second turn (H44): the strip waits for reply.md, then the reply card gets the file", async ({ page }) => {
    test.setTimeout(60_000);
    const text = "Late reply marker R44";
    await gotoHerdr(page);
    // late: the first turn ends without reply.md; the second turn writes it. A longer delay keeps the wait visible.
    await herdrFake(page, "setReplyDelay", 1500);
    await herdrFake(page, "setAnswerFiles", "late");
    await addCard(page, text, { x: 450, y: 200 });
    await openSendDialog(page, text);
    await pickAgent(page, "w1:p1");
    await expect(page.getByRole("checkbox", { name: "Reply in a file" })).toBeChecked();
    await page.getByTestId("herdr-send-confirm").click();
    await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();

    const strip = cardNode(page, text).getByTestId("card-send-strip");
    await expect(strip.getByTestId("card-send-awaiting-file")).toHaveText("Waiting for reply.md", { timeout: REPLY_TIMEOUT });
    await expect(strip.getByRole("button", { name: "Use screen reply" })).toBeVisible();
    // The reply card repeats the source text: target it by its title.
    const reply = cardNode(page, "Reply from impl-invoice");
    await expect(reply).toContainText("Reply from impl-invoice in a file.", { timeout: REPLY_TIMEOUT });
    await expect(page.getByTestId("card-send-awaiting-file")).toHaveCount(0);
  });

  test("Use screen reply (H44): the reply card gets the screen in a code block", async ({ page }) => {
    test.setTimeout(60_000);
    const text = "Screen reply marker R44";
    await gotoHerdr(page);
    await herdrFake(page, "setReplyDelay", 1500);
    await herdrFake(page, "setAnswerFiles", "late");
    await addCard(page, text, { x: 450, y: 200 });
    await openSendDialog(page, text);
    await pickAgent(page, "w1:p1");
    await page.getByTestId("herdr-send-confirm").click();
    await expect(page.getByTestId("herdr-send-dialog")).toBeHidden();

    const strip = cardNode(page, text).getByTestId("card-send-strip");
    await expect(strip.getByTestId("card-send-awaiting-file")).toBeVisible({ timeout: REPLY_TIMEOUT });
    // skip: the second turn writes no reply.md. Else the late reply (H45) would replace the screen reply.
    await herdrFake(page, "setAnswerFiles", "skip");
    await strip.getByRole("button", { name: "Use screen reply" }).click();
    const confirm = page.getByTestId("card-send-screen-reply-dialog");
    await expect(confirm).toContainText("You cannot undo this.");
    await confirm.getByRole("button", { name: "Use screen reply" }).click();
    await expect(confirm).toBeHidden();

    const reply = cardNode(page, "Reply from impl-invoice");
    await expect(reply).toContainText("Reply from impl-invoice:", { timeout: REPLY_TIMEOUT });
    await expect(reply).not.toContainText("in a file.");
    await reply.getByText("Reply from impl-invoice").first().click();
    await expect(page.getByTestId("inspector").getByTestId("card-editor").locator("pre")).toHaveCount(1);
    await page.keyboard.press("Escape");
  });

  test("a plan robot with auto apply on an agent: nothing applies, the plan preview opens at the end of the run", async ({ page }) => {
    test.setTimeout(60_000);
    const input = "Plan agent input marker R41";
    await gotoHerdr(page);
    await addCard(page, input, { x: 450, y: 300 });
    await addPlanRobot(page, true);
    await herdrFake(page, "setPlanAnswer", JSON.stringify({ operations: [{ op: "createFrame", title: "Agent plan frame" }] }));

    const dialog = await openRunDialog(page, input, "New robot");
    await page.getByTestId("robot-run-with-herdr").click();
    await expect(page.getByTestId("robot-run-agent-note")).toHaveText("The plan preview opens: auto apply is off for agent runs.");
    await page.getByTestId("robot-run-run").click();
    await expect(dialog).toHaveCount(0);

    // The run ends: the plan preview opens by itself, and the board has no new frame.
    const preview = page.getByTestId("plan-dialog");
    await expect(preview).toBeVisible({ timeout: REPLY_TIMEOUT });
    await expect(preview.getByTestId("plan-dialog-row")).toHaveText(["Create 1 frame"]);
    await expect(page.getByTestId("frame-node")).toHaveCount(0);
    expect(await fileTexts(page, "result.json")).toHaveLength(1);

    // The plan of result.json applies only after the user confirms.
    await page.getByTestId("plan-dialog-apply").click();
    await expect(preview).toBeHidden();
    await expect(page.getByTestId("frame-node").filter({ hasText: "Agent plan frame" })).toHaveCount(1);
  });
});
