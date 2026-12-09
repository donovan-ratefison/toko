// Daily use video S2.4 "How much time did I really spend?": a freelance designer who bills by the hour starts the timer
// of a card, works two hours, stops it, then adds the time of a call with Adjust. The browser clock is a Playwright
// clock: it runs at the normal speed, and one jump skips the two hours of work. A badge shows the time of the
// browser clock. One test for each language: the cards and the subtitles are in that language.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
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
        name: "Studio",
        background: "dots",
        cards: [
          "Logo Rabe & Co\nThree tracks, warm colors, due on Friday.",
          "Fanja's website\nMockup of the home page.",
          "March trade show ideas\nA bamboo booth?",
          "Rates 2027\nHourly rate: 45 €",
        ],
      },
    ],
    card: "Logo Rabe & Co",
    lines: [
      "Look, I bill Rabe & Co by the hour.",
      "I used to log my hours at night. Pure guesswork.",
      "Now I just start the timer on the logo card.",
      "I work on it for two hours, nice and calm...",
      "There, I stop it. Two hours on the clock.",
      "And this morning's call? 30 minutes, I add it.",
      "Two and a half hours. Hery doesn't argue anymore.",
    ],
  },
  fr: {
    locale: "fr-FR",
    boards: [
      {
        name: "Studio",
        background: "dots",
        cards: [
          "Logo Rabe & Cie\nTrois pistes, couleurs chaudes, rendu vendredi.",
          "Site de Fanja\nMaquette de la page d'accueil.",
          "Idées salon de mars\nUn stand en bambou ?",
          "Tarifs 2027\nTarif horaire : 45 €",
        ],
      },
    ],
    card: "Logo Rabe & Cie",
    lines: [
      "Regarde, je facture Rabe & Cie à l'heure.",
      "Avant, je notais mes heures le soir. Au pif.",
      "Là, je lance le chrono sur la carte du logo.",
      "Je bosse deux heures dessus, tranquille...",
      "Voilà, j'arrête. Deux heures pile au compteur.",
      "Et l'appel de ce matin ? 30 minutes, je l'ajoute.",
      "Deux heures et demie. Hery ne discute plus mes factures.",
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
  test(`time-spent-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `time-spent-${lang}`);
    await marks.splash(page);

    // After the splash (its animations are set by hand), before the app loads: the app timers use this clock.
    const morning = new Date();
    morning.setHours(10, 0, 0, 0);
    await page.clock.install({ time: morning });
    await stage(page, script.boards, script.boards[0].name);
    await showClock(page, script.locale);
    await expect(page.locator("#__clock")).toBeVisible();

    marks.start();
    const [bill, guess, start, work, stop, call, total] = script.lines;
    const card = cardNode(page, script.card);
    const inspector = page.getByTestId("inspector");
    await marks.say(page, bill);
    await moveTo(page, 700, 300);
    await page.waitForTimeout(800);
    await point(card);
    await marks.say(page, guess);
    await page.waitForTimeout(1200);
    await marks.say(page, start);
    // One click selects the card and opens it in the inspector, with the time of the card under the title.
    await click(card);
    await expect(inspector.getByTestId("card-time")).toBeVisible();
    await click(inspector.getByTestId("card-time-start"));
    await expect(page.getByTestId("timer-indicator")).toBeVisible();
    await point(page.getByTestId("timer-indicator"));
    await marks.say(page, work);
    await page.waitForTimeout(2500);
    // Two hours of work in one jump: the timers of the app fire once, the clocks show the new time.
    await page.clock.fastForward("02:00:00");
    await expect(page.getByTestId("timer-indicator")).toContainText("2:00:");
    await page.waitForTimeout(1200);
    await marks.say(page, stop);
    await click(inspector.getByTestId("card-time-stop"));
    await expect(page.getByTestId("timer-indicator")).toHaveCount(0);
    await expect(inspector.getByTestId("card-time-total")).toHaveText("2 h 00 min");
    await point(inspector.getByTestId("card-time-total"));
    await page.waitForTimeout(1000);
    await marks.say(page, call);
    await click(inspector.getByTestId("card-time-adjust"));
    const minutes = page.getByTestId("card-time-adjust-minutes");
    await expect(minutes).toBeVisible();
    await click(minutes);
    await type(page, "30", 160);
    await page.waitForTimeout(400);
    await click(page.getByTestId("card-time-adjust-add"));
    await expect(inspector.getByTestId("card-time-total")).toHaveText("2 h 30 min");
    await marks.say(page, total);
    await point(inspector.getByTestId("card-time-total"));
    await marks.end(page, 800);
  });
}
