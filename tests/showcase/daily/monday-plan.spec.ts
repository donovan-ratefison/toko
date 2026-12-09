// Daily use video S2.5 "Monday morning in 2 minutes": on Monday at 8:30, the person places the five priorities of the
// day on the ruler of the day view. The cards come from two projects: a click on the ruler, "Add an existing
// card...", a few letters, and the card has its time. The browser clock is a Playwright clock set to a Monday at 8:30.
// One test for each language: the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { boardItem, film, prepare, stage, type StageBoard } from "./film";

interface Priority {
  title: string;
  /** A few letters that find only this card in the picker. The search also reads the built-in robot cards
   * (src/features/dock/builtins.ts, English text): "point" finds "Ackshually-guy" too. */
  query: string;
  /** Minutes of the day. */
  at: number;
}

interface Script {
  boards: StageBoard[];
  priorities: Priority[];
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Team",
        background: "blueprint",
        cards: ["Team meeting\nWhat's new, who needs help.", "Approve Hery's leave\nDecember 22 to January 5.", "Clean up the shared drive"],
      },
      {
        name: "Clients",
        background: "notebook",
        cards: ["Prepare the client demo\nThe new dashboard.", "Follow up Rabe & Co\nThe signed quote.", "Quote for Miora Design\nTwo options."],
      },
    ],
    priorities: [
      { title: "Team meeting", query: "team", at: 9 * 60 },
      { title: "Prepare the client demo", query: "demo", at: 10 * 60 },
      { title: "Follow up Rabe & Co", query: "rabe", at: 11 * 60 + 30 },
      { title: "Quote for Miora Design", query: "miora", at: 14 * 60 },
      { title: "Approve Hery's leave", query: "hery", at: 16 * 60 + 30 },
    ],
    lines: [
      "Monday, 8:30. OK, what am I doing today?",
      "My stuff is spread over two projects.",
      "I click the ruler, and I drop the card in.",
      "The demo at 10, Rabe & Co before noon.",
      "Miora's quote after lunch, then Hery's leave.",
      "Five priorities, one day. The rest can wait.",
      "Two minutes, tops. Now I can start.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Équipe",
        background: "blueprint",
        cards: ["Point d'équipe\nLes nouvelles, qui a besoin d'aide.", "Valider les congés de Hery\nDu 22 décembre au 5 janvier.", "Ranger le drive partagé"],
      },
      {
        name: "Clients",
        background: "notebook",
        cards: ["Préparer la démo client\nLe nouveau tableau de bord.", "Relancer Rabe & Cie\nLe devis signé.", "Devis Miora Design\nDeux options."],
      },
    ],
    priorities: [
      { title: "Point d'équipe", query: "équipe", at: 9 * 60 },
      { title: "Préparer la démo client", query: "client", at: 10 * 60 },
      { title: "Relancer Rabe & Cie", query: "rabe", at: 11 * 60 + 30 },
      { title: "Devis Miora Design", query: "miora", at: 14 * 60 },
      { title: "Valider les congés de Hery", query: "hery", at: 16 * 60 + 30 },
    ],
    lines: [
      "Lundi, 8 h 30. Bon, qu'est-ce que je fais aujourd'hui ?",
      "Mes trucs sont éparpillés dans deux projets.",
      "Je clique sur la règle, et je pose la carte.",
      "La démo à 10 h, Rabe & Cie avant midi.",
      "Le devis de Miora l'après-midi, et les congés de Hery.",
      "Cinq priorités, une journée. Le reste attendra.",
      "Deux minutes, montre en main. Je peux commencer.",
    ],
  },
};

/** The next day of the week (0 is Sunday) from today, today included, at the given time. */
function nextWeekday(weekday: number, hours: number, minutes: number): Date {
  const at = new Date();
  at.setDate(at.getDate() + ((weekday - at.getDay() + 7) % 7));
  at.setHours(hours, minutes, 0, 0);
  return at;
}

/** Places a card on the ruler: a click at its time, "Add an existing card...", a few letters, the card. */
async function place(page: Page, priority: Priority): Promise<void> {
  const axis = page.getByTestId("day-axis");
  // The line of the day blocks spans the whole day of the ruler, zoom and scroll included.
  const [line, box] = await Promise.all([page.getByTestId("day-block-line").boundingBox(), axis.boundingBox()]);
  if (line === null || box === null) throw new Error("The day axis is not visible");
  const x = line.x + (line.width * priority.at) / (24 * 60);
  // Short pauses after each click: five cards must fit in a clip of 45 s.
  await click(axis, { offset: { x: x - box.x, y: box.height / 2 }, pause: 250 });
  await click(page.getByTestId("day-create-existing"), { pause: 250 });
  const input = page.getByTestId("day-picker-input");
  await expect(input).toBeVisible();
  // The field has the focus when the dialog opens (autoFocus). A click only when the closing menu took it back.
  if (!(await input.evaluate((element) => element === document.activeElement))) await click(input, { pause: 150 });
  await type(page, priority.query, 80);
  const row = page.getByTestId("day-picker-row").filter({ hasText: priority.title });
  await expect(page.getByTestId("day-picker-row")).toHaveCount(1);
  await click(row, { pause: 250 });
  await expect(input).toHaveCount(0);
  await expect(axis.getByRole("button", { name: priority.title, exact: true })).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`monday-plan-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `monday-plan-${lang}`);
    await marks.splash(page);

    // After the splash (its animations are set by hand), before the app loads: the app timers use this clock.
    await page.clock.install({ time: nextWeekday(1, 8, 30) });
    await stage(page, script.boards, script.boards[1].name);

    marks.start();
    const [monday, spread, ruler, morning, afternoon, five, start] = script.lines;
    const [team, demo, rabe, quote, leave] = script.priorities;
    await marks.say(page, monday);
    await moveTo(page, 700, 320);
    await page.waitForTimeout(1200);
    await marks.say(page, spread);
    for (const board of script.boards) {
      await point(boardItem(page, board.name));
      await page.waitForTimeout(700);
    }
    await click(page.getByTestId("day-button"));
    await expect(page.getByTestId("day-view")).toBeVisible();
    await marks.say(page, ruler);
    await place(page, team);
    await marks.say(page, morning);
    await place(page, demo);
    await place(page, rabe);
    await marks.say(page, afternoon);
    await place(page, quote);
    await place(page, leave);
    await expect(page.getByTestId("day-scheduled-count")).toHaveText("5 scheduled");
    await marks.say(page, five);
    await point(page.getByTestId("day-scheduled-count"));
    // The pointer reads the first priority of the day: the hover card shows its title and its board.
    await point(page.getByTestId("day-axis").getByRole("button", { name: team.title, exact: true }));
    await marks.say(page, start);
    await marks.end(page, 700);
  });
}
