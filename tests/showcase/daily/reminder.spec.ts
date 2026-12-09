// Daily use video S2.1 "The post-it that does not get lost": at the end of the day, the person puts a reminder on a
// card with the bell. The next morning at 9:00 the reminder rings in Toko. The browser clock is a Playwright clock: it
// runs at the normal speed, and one jump goes to the next morning. A badge shows the time of the browser clock.
// One test for each language: the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Script {
  locale: string;
  boards: StageBoard[];
  card: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    locale: "en-GB",
    boards: [
      {
        name: "Client follow-up",
        background: "notebook",
        cards: [
          "Call Hery back\nWaiting for the new offer before noon.",
          "Invoice 2026-121\nSent on December 5.",
          "Meeting Rabe & Co\nThursday, 10:00, room 2.",
          "Offer Miora Design\nCheck the second version.",
        ],
      },
    ],
    card: "Call Hery back",
    lines: [
      "Hang on, Hery wants a call back tomorrow morning.",
      "I used to stick a post-it on my screen. It fell off.",
      "Now I just put a bell on the card.",
      "Tomorrow, 9:00. There, I can go home.",
      "And tomorrow at 9 sharp... look.",
      "The reminder pops up. One click, there's the card.",
      "OK, I'll call Hery before I even open my email.",
    ],
  },
  fr: {
    locale: "fr-FR",
    boards: [
      {
        name: "Suivi clients",
        background: "notebook",
        cards: [
          "Rappeler Hery\nAttend la nouvelle offre avant midi.",
          "Facture 2026-121\nEnvoyée le 5 décembre.",
          "Réunion Rabe & Cie\nJeudi, 10 h, salle 2.",
          "Offre Miora Design\nRelire la deuxième version.",
        ],
      },
    ],
    card: "Rappeler Hery",
    lines: [
      "Attends, Hery veut que je rappelle demain matin.",
      "Avant, je collais un post-it sur l'écran. Il tombait.",
      "Là, je mets juste une cloche sur la carte.",
      "Demain, 9 h. Voilà, je peux rentrer.",
      "Et demain matin, à 9 h pile... regarde.",
      "Le rappel sonne. Un clic, et la carte est là.",
      "Bon, j'appelle Hery avant même d'ouvrir mes mails.",
    ],
  },
};

/** A badge of the video at the top of the board: the day and the time of the browser clock, with a clock icon. */
async function showClock(page: Page, locale: string): Promise<void> {
  await page.evaluate((loc) => {
    const badge = document.createElement("div");
    badge.id = "__clock";
    Object.assign(badge.style, {
      position: "fixed", left: "50%", top: "52px", transform: "translateX(-50%)", zIndex: "2147483000",
      display: "flex", alignItems: "center", gap: "8px", padding: "7px 14px", borderRadius: "999px",
      background: "#3a3d37", color: "#fffcf5", font: "500 14px system-ui, sans-serif", pointerEvents: "none",
    });
    // The clock icon of lucide.
    badge.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><span></span>';
    const format = new Intl.DateTimeFormat(loc, { weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const update = () => {
      badge.querySelector("span")!.textContent = format.format(new Date());
    };
    update();
    setInterval(update, 1000);
    document.body.append(badge);
  }, locale);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`reminder-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `reminder-${lang}`);
    await marks.splash(page);

    // After the splash (its animations are set by hand), before the app loads: the app timers use this clock.
    const evening = new Date();
    evening.setHours(17, 40, 0, 0);
    await page.clock.install({ time: evening });
    await stage(page, script.boards, script.boards[0].name);
    await showClock(page, script.locale);
    await expect(page.locator("#__clock")).toBeVisible();

    marks.start();
    const [callBack, postIt, bell, tomorrow, nextMorning, rings, call] = script.lines;
    const card = cardNode(page, script.card);
    const inspector = page.getByTestId("inspector");
    await marks.say(page, callBack);
    await moveTo(page, 700, 300);
    await page.waitForTimeout(900);
    await point(card);
    await marks.say(page, postIt);
    await page.waitForTimeout(1500);
    await marks.say(page, bell);
    // One click selects the card and opens it in the inspector.
    await click(card);
    await expect(inspector).toBeVisible();
    await click(inspector.getByTestId("reminder-button"));
    const preset = page.getByRole("menuitem", { name: "Tomorrow 9:00", exact: true });
    await expect(preset).toBeVisible();
    await point(preset);
    await page.waitForTimeout(600);
    await click(preset);
    await expect(card).toHaveAttribute("data-reminder", "scheduled");
    await marks.say(page, tomorrow);
    await point(inspector.getByTestId("reminder-button"));
    await page.waitForTimeout(1200);
    // A click on the empty board clears the selection and closes the inspector. The card state (scheduled or due)
    // is computed when the card renders (card-reminder.ts), with no timer: the selection by Open below renders it again.
    const pane = page.locator(".react-flow__pane");
    const paneBox = await pane.boundingBox();
    if (paneBox === null) throw new Error("The board is not visible");
    await click(pane, { offset: { x: 120, y: paneBox.height - 100 } });
    await expect(inspector).toHaveCount(0);
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);

    await marks.say(page, nextMorning);
    await point(page.locator("#__clock"));
    await page.waitForTimeout(1500);
    // The night passes in one jump: the timers of the app fire once, and the check of the reminders finds this one.
    const night = await page.evaluate(() => {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 10).getTime() - now.getTime();
    });
    await page.clock.fastForward(night);
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: `Reminder: ${script.card}` });
    await expect(toast).toBeVisible();
    await expect(page.getByTestId("notification-count")).toHaveText("1");
    await marks.say(page, rings);
    await click(toast.getByRole("button", { name: "Open", exact: true }), { pause: 600 });
    await expect(inspector).toBeVisible();
    // The bell of the inspector turns red: the reminder is due.
    await expect(inspector.getByTestId("reminder-button")).toHaveAttribute("data-due", "true");
    await expect(card).toHaveAttribute("data-reminder", "due");
    await point(inspector.getByTestId("reminder-button"));
    await page.waitForTimeout(900);
    await point(card);
    await marks.say(page, call);
    await marks.end(page, 800);
  });
}
