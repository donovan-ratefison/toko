// Herdr 2 (change herdr2, design 4.9): Settings > Herdr 2, the hosts of Herdr 2 in the Agents tab of the sidebar
// (change agents-tab), and a send to an agent of
// Herdr 2 up to its reply card. Browser build: hc is the fake of src/herdr/fake-hc.ts, controlled through
// window.__tokoHerdrFake.hc. Fake world: this computer t1 pi "hc-pi" idle (space "toko"), t2 a plain terminal; the
// machine tower (connected) with tower/t1 claude "hc-review" done. Toko adds tower to the machines at the first read.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "./fixtures";
import { addCard, gotoHerdr, hostGroup, paneRow, sendByMenu, waitForReply } from "./herdr-helpers";

const HC_LOCAL = "hc:@local";

/** Calls a method of the fake hc in the page (window.__tokoHerdrFake.hc). */
async function hcFake(page: Page, method: string, ...args: unknown[]): Promise<unknown> {
  return page.evaluate(
    ({ name, values }) => {
      const control = (window as unknown as { __tokoHerdrFake: { hc: Record<string, (...items: unknown[]) => unknown> } }).__tokoHerdrFake.hc;
      return control[name](...values);
    },
    { name: method, values: args },
  );
}

test.describe("Herdr 2", () => {
  test("Settings > Herdr 2 shows this computer and the machine tower", async ({ page }) => {
    await gotoHerdr(page);
    await page.getByTestId("settings-button").click();
    await page.getByTestId("settings-tab-hc").click();
    const settings = page.getByTestId("settings-hc");
    await expect(settings).toBeVisible();

    const local = page.getByTestId("hc-local-row");
    await expect(local).toContainText("This computer");
    await expect(local).toContainText("Live", { timeout: 5000 });

    // Toko adds the machines of hc machine ls.
    const tower = page.locator('[data-testid="hc-machine-row"][data-machine="tower"]');
    await expect(tower).toContainText("Live", { timeout: 5000 });
    await expect(tower).toContainText("To remove it, run hc machine rm tower in a terminal.");
    await expect(tower.getByTestId("hc-machine-remove")).toHaveCount(0);
    await expect(settings).toContainText("Toko asks hc machine add to dial the machine over ssh. The advanced options (--via, --temp) stay in a terminal.");
    // The release of this computer and of the machine, and Update for the older machine.
    await expect(local).toContainText("Release 0.1.21", { timeout: 5000 });
    await expect(tower).toContainText("Herdr 2 0.1.20");
    await expect(tower.getByTestId("hc-machine-update")).toBeVisible();
    await expect(page.getByTestId("hc-machine-add")).toBeVisible();
  });

  test("Add a machine runs hc machine add, and Toko shows the machine", async ({ page }) => {
    await gotoHerdr(page);
    await page.getByTestId("settings-button").click();
    await page.getByTestId("settings-tab-hc").click();
    await page.getByTestId("hc-machine-add").click();
    await page.getByTestId("hc-machine-target").fill("can@10.0.0.7");
    await page.getByTestId("hc-machine-name").fill("box");
    await page.getByTestId("hc-machine-submit").click();
    // The next read of hc lists the new machine: its row shows.
    const box = page.locator('[data-testid="hc-machine-row"][data-machine="box"]');
    await expect(box).toContainText("Live", { timeout: 5000 });
  });

  test("the Agents tab lists the agent hc-pi under Herdr 2, without Show in Herdr", async ({ page }) => {
    await gotoHerdr(page);
    await page.getByTestId("sidebar-mode-agents").click();
    await expect(page.getByTestId("sidebar-mode-agents")).toHaveAttribute("aria-pressed", "true");
    const sidebar = page.getByTestId("herdr-sidebar");
    await expect(sidebar).toBeVisible();

    // The direct host, the hosts of Herdr, then the hosts of Herdr 2, each group under its label (change direct-agents).
    await expect(sidebar.getByTestId("herdr-family-label")).toHaveText(["Direct", "Herdr", "Herdr 2"]);
    await expect(sidebar.getByTestId("herdr-host").first()).toHaveAttribute("data-host-id", "direct:@local");
    await expect(sidebar.getByTestId("herdr-host").nth(1)).toHaveAttribute("data-host-id", "local");
    const local = hostGroup(page, HC_LOCAL);
    await expect(local).toContainText("This computer");
    await expect(local).not.toContainText("Herdr 2");

    const row = paneRow(page, "t1", HC_LOCAL);
    await expect(row).toContainText("hc-pi");
    await expect(row).toHaveAttribute("data-status", "idle");
    await row.hover();
    await expect(row.getByTestId("herdr-show-output")).toBeVisible();
    await expect(row.getByTestId("herdr-show-in-herdr")).toHaveCount(0);

    // The sidebar reads hc every second.
    await hcFake(page, "setStatus", "t1", "working");
    await expect(row).toHaveAttribute("data-status", "working", { timeout: 5000 });
  });

  test("a card sent to hc-pi gives a reply card", async ({ page }) => {
    const text = "Herdr 2 send marker";
    await gotoHerdr(page);
    // The agent select lists hc-pi once Herdr 2 is live.
    await expect(page.getByTestId("sidebar-mode-agents")).toBeVisible({ timeout: 5000 });
    await addCard(page, text);
    await sendByMenu(page, text, "t1", { hostId: HC_LOCAL });

    // The card and its reply fold into a stack: expand it to see the strip again.
    await waitForReply(page, text, { expand: true });
    await expect(page.getByTestId("card-send-open-reply-card")).toBeVisible();
    await expect(cardNode(page, "Reply from hc-pi")).toBeVisible();
  });
});
