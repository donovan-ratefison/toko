// Start guide (change start-guide): it opens once on a new install. Step 1 adds a direct agent, step 2 offers Herdr 2,
// step 3 makes a card on the board Start here and sends it. Browser build: the fake of src/herdr/fake-direct.ts finds
// claude and pi and replies "Reply from <kind>: <start of the input>"; the fake hc is installed until a spec removes it.
import type { Page } from "@playwright/test";
import { cardNode, expect, gotoApp, openPalette, test } from "./fixtures";
import { REPLY_TIMEOUT, herdrFake } from "./herdr-helpers";

// No toko-settings item: a new install.
test.use({ storageState: { cookies: [], origins: [] } });

const CARD = "Explain in 3 short lines what this folder contains.";

function guide(page: Page) {
  return page.getByTestId("start-guide");
}

test.describe("Start guide", () => {
  test("a new install: an agent, a first card on Start here, the send and its reply card", async ({ page }) => {
    await gotoApp(page);
    await herdrFake(page, "setReplyDelay", 200);
    await expect(guide(page)).toBeVisible();
    await expect(page.getByTestId("start-guide-step")).toHaveText("Step 1 of 3");
    await expect(page.getByTestId("start-guide-program")).toHaveCount(2);
    // The first program found is selected.
    await expect(page.getByTestId("start-guide-kind")).toContainText("claude");
    await expect(page.getByTestId("start-guide-next")).toHaveCount(0);
    await page.getByTestId("start-guide-folder").fill("/home/me/start-e2e");
    await page.getByTestId("start-guide-folder").press("Enter");
    await expect(page.getByTestId("start-guide-agent-ready")).toContainText("Agent ready: claude");

    await page.getByTestId("start-guide-next").click();
    await expect(page.getByTestId("start-guide-step")).toHaveText("Step 2 of 3");
    await expect(page.getByTestId("start-guide-hc-found")).toContainText("Herdr 2 is installed");
    await page.getByTestId("start-guide-next").click();

    await expect(page.getByTestId("start-guide-step")).toHaveText("Step 3 of 3");
    await page.getByTestId("start-guide-create-card").click();
    await expect(page.getByTestId("board-switcher")).toContainText("Start here");
    await expect(cardNode(page, CARD)).toBeVisible();
    await page.getByTestId("start-guide-send").click();
    await expect(guide(page)).toBeHidden();
    await expect(cardNode(page, "Reply from claude: Explain").first()).toBeVisible({ timeout: REPLY_TIMEOUT });

    // The guide does not open again after a reload.
    await page.reload();
    await expect(page.getByTestId("canvas")).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
  });

  test("Skip guide closes it; the palette opens it again at step 1; Install Herdr 2 when hc is missing", async ({ page }) => {
    await gotoApp(page);
    await page.getByTestId("start-guide-skip-guide").click();
    await expect(guide(page)).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("canvas")).toBeVisible();
    await expect(guide(page)).toHaveCount(0);

    await page.evaluate(() => (window as unknown as { __tokoHerdrFake: { hc: { setInstalled(value: boolean): void } } }).__tokoHerdrFake.hc.setInstalled(false));
    await openPalette(page);
    await page.getByTestId("palette-input").fill("Open start");
    await page.getByTestId("palette-command").filter({ hasText: "Open start guide" }).click();
    await expect(page.getByTestId("start-guide-step")).toHaveText("Step 1 of 3");
    await page.getByTestId("start-guide-skip").click();
    await expect(page.getByTestId("start-guide-step")).toHaveText("Step 2 of 3");
    await page.getByTestId("start-guide-install-hc").click();
    await expect(page.getByTestId("start-guide-hc-found")).toContainText("Herdr 2 is installed");
    await expect(page.getByTestId("start-guide-hc-enabled")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("start-guide-next").click();

    // Without an agent: the text tells how to send, and Finish closes the guide.
    await expect(page.getByTestId("start-guide-no-agent")).toHaveText("Open the Agents tab to add an agent, then use Send on the card.");
    await page.getByTestId("start-guide-finish").click();
    await expect(guide(page)).toBeHidden();
  });
});
