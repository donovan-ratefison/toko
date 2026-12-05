// Direct agents (change direct-agents): the direct host in the Agents tab, New agent on it, a send up to its reply
// card with the session resumed at the next send, the hidden Herdr actions, and Settings > Direct agents. Browser
// build: the programs claude and pi are the fake of src/herdr/fake-direct.ts (window.__tokoHerdrFake.direct). It
// finds both programs, and it replies "Reply from <kind>: <start of the input>". A run without --session-id (pi) gets
// a new session "fake-session-<n>". The id of a direct agent is random: the specs read it on its row.
import type { Locator, Page } from "@playwright/test";
import { cardNode, expect, test } from "./fixtures";
import { REPLY_TIMEOUT, addCard, confirmSend, gotoHerdr, hostGroup, openHerdrMode, openSendDialog, pickAgent } from "./herdr-helpers";

const DIRECT = "direct:@local";
const NAME = "e2e-direct";
const FOLDER = "/home/me/direct-e2e";

/** A run of the fake programs (same shape as FakeDirectRun in src/herdr/fake-direct.ts). */
interface DirectRun {
  program: string;
  args: string[];
  input: string;
  cwd: string | null;
}

function directRuns(page: Page): Promise<DirectRun[]> {
  return page.evaluate(() => (window as unknown as { __tokoHerdrFake: { direct: { runs(): DirectRun[] } } }).__tokoHerdrFake.direct.runs());
}

function strip(page: Page, text: string): Locator {
  return cardNode(page, text).getByTestId("card-send-strip");
}

/** Opens the Agents tab, adds the pi agent NAME in FOLDER with New agent on the direct host, and returns its row and
 * its id. */
async function addDirectAgent(page: Page): Promise<{ row: Locator; id: string }> {
  await openHerdrMode(page);
  const host = hostGroup(page, DIRECT);
  await expect(host).toContainText("No direct agent yet. Add one with New agent.", { timeout: 5000 });
  await page.getByTestId(`herdr-host-toggle-${DIRECT}`).hover();
  await host.getByTestId("herdr-add").click();

  const dialog = page.getByTestId("new-agent-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Toko saves the agent. Each send runs the agent in its folder.");
  await expect(page.getByTestId("new-agent-host")).toContainText("This computer (direct)");
  // pi first when both programs are found. A direct agent has no place.
  await expect(page.getByTestId("new-agent-command")).toHaveValue("pi");
  await expect(page.getByTestId("new-agent-place")).toHaveCount(0);
  await page.getByTestId("new-agent-folder").fill(FOLDER);
  await page.getByTestId("new-agent-name").fill(NAME);
  await expect(page.getByTestId("new-agent-start")).toHaveText("Add agent");
  await page.getByTestId("new-agent-start").click();
  await expect(dialog).toBeHidden();

  const row = host.getByTestId("herdr-pane-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(NAME);
  await expect(row).toHaveAttribute("data-status", "idle");
  const id = await row.getAttribute("data-pane-id");
  if (id === null) throw new Error("The row of the direct agent has no pane id");
  return { row, id };
}

/** Opens the send dialog of the card, picks the direct agent, sets Clear context first, then sends. */
async function sendToDirect(page: Page, text: string, id: string, clearFirst: boolean, replyCard: boolean): Promise<void> {
  await openSendDialog(page, text);
  await pickAgent(page, id, DIRECT);
  await page.getByTestId("herdr-send-clear").setChecked(clearFirst);
  await confirmSend(page, { replyCard });
  // With a reply card, the card and its reply make a folded stack, which hides the strip: wait for the reply card.
  if (replyCard) await expect(cardNode(page, `Reply from pi: ${text}`).first()).toBeVisible({ timeout: REPLY_TIMEOUT });
  else await expect(strip(page, text)).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });
}

test.describe("Direct agents", () => {
  test("New agent on the direct host adds an agent; its row and its menus have no Herdr actions", async ({ page }) => {
    await gotoHerdr(page);
    const { row } = await addDirectAgent(page);

    await row.hover();
    await expect(row.getByTestId("herdr-show-output")).toBeVisible();
    await expect(row.getByTestId("herdr-show-in-herdr")).toHaveCount(0);

    // The agent menu: Rename and Remove of the record, no Show in Herdr, no slash commands.
    await row.click({ button: "right" });
    await expect(page.getByTestId("herdr-menu-show-output")).toBeVisible();
    await expect(page.getByTestId("herdr-menu-rename")).toBeVisible();
    await expect(page.getByTestId("herdr-menu-close")).toHaveText("Remove...");
    await expect(page.getByTestId("herdr-menu-show-in-herdr")).toHaveCount(0);
    await expect(page.getByTestId("herdr-menu-clear")).toHaveCount(0);
    await expect(page.getByTestId("herdr-menu-model")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("herdr-tree-menu")).toBeHidden();

    // The host menu: New agent only, no workspace.
    await page.getByTestId(`herdr-host-toggle-${DIRECT}`).click({ button: "right" });
    await expect(page.getByTestId("herdr-menu-new-agent")).toBeVisible();
    await expect(page.getByTestId("herdr-menu-new-workspace")).toHaveCount(0);
  });

  test("a send runs pi in the folder without a reply file, the next send resumes the session, Clear context first starts a new one", async ({ page }) => {
    const first = "Direct send marker one";
    const second = "Direct send marker two";
    const third = "Direct send marker three";
    await gotoHerdr(page);
    const { row, id } = await addDirectAgent(page);
    await addCard(page, first, { x: 450, y: 200 });
    await addCard(page, second, { x: 450, y: 400 });
    await addCard(page, third, { x: 450, y: 600 });

    // A direct send has no Reply in a file, and Clear context first shows no command. No reply card: it repeats the
    // card text, and the card locator must stay unique.
    await openSendDialog(page, first);
    await pickAgent(page, id, DIRECT);
    await expect(page.getByTestId("herdr-send-reply-file")).toHaveCount(0);
    await expect(page.getByTestId("herdr-send-clear")).toBeChecked();
    await expect(page.getByTestId("herdr-send-clear-chip")).toHaveCount(0);
    await confirmSend(page, { replyCard: false });
    await expect(strip(page, first)).toHaveAttribute("data-status", "replied", { timeout: REPLY_TIMEOUT });

    // Without Clear context first, the run resumes the session of the last run.
    await sendToDirect(page, second, id, false, false);
    // With Clear context first, the run starts a new session. This send makes the reply card.
    await sendToDirect(page, third, id, true, true);

    const runs = await directRuns(page);
    expect(runs).toHaveLength(3);
    expect(runs[0]).toMatchObject({ program: "/usr/local/bin/pi", cwd: FOLDER, args: ["-p", "--mode", "json"] });
    expect(runs[0]?.input).toContain(first);
    expect(runs[0]?.input).not.toContain("reply.md");
    expect(runs[1]?.args).toEqual(["-p", "--mode", "json", "--session-id", "fake-session-1"]);
    expect(runs[2]?.args).toEqual(["-p", "--mode", "json"]);

    // Show output: the reply of the last run, and no input field.
    await row.hover();
    await row.getByTestId("herdr-show-output").click();
    const preview = page.locator(`[data-testid="terminal-preview"][data-pane-id="${id}"]`);
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("The output of the last run.");
    await expect(preview.getByTestId("terminal-preview-body")).toContainText("Reply from pi:");
    await expect(preview.getByTestId("terminal-preview-command")).toHaveCount(0);
  });

  test("Settings > Direct agents lists the agent; Remove after the confirmation deletes it from the list and the Agents tab", async ({ page }) => {
    await gotoHerdr(page);
    await addDirectAgent(page);

    await page.getByTestId("settings-button").click();
    await page.getByTestId("settings-tab-direct").click();
    await expect(page.getByTestId("settings-direct")).toBeVisible();
    await expect(page.locator('[data-testid="direct-program-row"][data-kind="pi"]')).toContainText("Found");
    const agent = page.getByTestId("direct-agent-row");
    await expect(agent).toHaveCount(1);
    await expect(agent).toContainText(`${NAME} · pi`);
    await expect(agent).toContainText(FOLDER);

    // Cancel keeps the agent.
    const dialog = page.getByTestId("direct-remove-dialog");
    await agent.getByTestId("direct-agent-remove").click();
    await expect(dialog).toContainText(`Remove ${NAME}?`);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(agent).toHaveCount(1);

    await agent.getByTestId("direct-agent-remove").click();
    await page.getByTestId("direct-remove-confirm").click();
    await expect(dialog).toBeHidden();
    await expect(agent).toHaveCount(0);
    await expect(page.getByTestId("direct-no-agent")).toBeVisible();

    await page.getByTestId("settings-back").click();
    await openHerdrMode(page);
    const host = hostGroup(page, DIRECT);
    await expect(host.getByTestId("herdr-pane-row")).toHaveCount(0);
    await expect(host).toContainText("No direct agent yet. Add one with New agent.");
  });
});
