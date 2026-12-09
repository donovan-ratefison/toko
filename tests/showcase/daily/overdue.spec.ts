// Daily use video S2.3 "The delay you cannot miss": on Tuesday morning, the day view shows the reminders of Monday
// that were not done on the red overdue rail. The person drags them to the afternoon. The browser clock is a
// Playwright clock set to a Tuesday at 8:40. The reminders of Monday are set before the clip, in the day view of
// Monday. One test for each language: the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/fixtures";
import { click, drag, moveTo, point } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Late {
  title: string;
  /** Time of the reminder yesterday, and its new time this afternoon, in minutes of the day. */
  was: number;
  now: number;
}

interface Script {
  boards: StageBoard[];
  late: Late[];
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Office renovation",
        background: "blueprint",
        cards: [
          "Call the plumber back\nLeak on the second floor.",
          "Approve the paint quote\nThree offices, off-white.",
          "Keys for Tiana\nA copy of the office keys.",
          "Order the chairs\n12 chairs, delivery on Monday.",
        ],
      },
    ],
    late: [
      { title: "Call the plumber back", was: 9 * 60 + 30, now: 14 * 60 },
      { title: "Approve the paint quote", was: 11 * 60, now: 15 * 60 },
      { title: "Keys for Tiana", was: 16 * 60, now: 17 * 60 + 30 },
    ],
    lines: [
      "OK, yesterday I ran all over. Look at my day.",
      "The red rail at the top: what I let slip yesterday.",
      "The plumber, the paint, Tiana's keys. Oops.",
      "No panic, I drag them to this afternoon.",
      "Plumber at 2, paint at 3...",
      "And the keys right before I leave.",
      "Nothing red anymore. Yesterday is forgiven.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Rénovation des bureaux",
        background: "blueprint",
        cards: [
          "Rappeler le plombier\nFuite au deuxième étage.",
          "Valider le devis peinture\nTrois bureaux, blanc cassé.",
          "Clés pour Tiana\nUn double des clés du local.",
          "Commander les chaises\n12 chaises, livraison lundi.",
        ],
      },
    ],
    late: [
      { title: "Rappeler le plombier", was: 9 * 60 + 30, now: 14 * 60 },
      { title: "Valider le devis peinture", was: 11 * 60, now: 15 * 60 },
      { title: "Clés pour Tiana", was: 16 * 60, now: 17 * 60 + 30 },
    ],
    lines: [
      "Bon, hier j'ai couru partout. Regarde ma journée.",
      "Le rail rouge, en haut : ce que j'ai laissé filer hier.",
      "Le plombier, la peinture, les clés de Tiana. Oups.",
      "Pas de panique, je les glisse sur cet après-midi.",
      "Le plombier à 14 h, la peinture à 15 h...",
      "Et les clés juste avant de partir.",
      "Plus rien en rouge. Hier, c'est oublié.",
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

/** The point of a minute of the shown day on the day axis: x on the ruler, y on the main rail. */
async function axisPoint(page: Page, minutes: number): Promise<{ x: number; y: number }> {
  // The line of the day blocks spans the whole day of the ruler, zoom and scroll included.
  const [line, axis] = await Promise.all([page.getByTestId("day-block-line").boundingBox(), page.getByTestId("day-axis").boundingBox()]);
  if (line === null || axis === null) throw new Error("The day axis is not visible");
  return { x: line.x + (line.width * minutes) / (24 * 60), y: axis.y + axis.height / 2 };
}

const diamond = (page: Page, title: string) => page.getByTestId("day-axis").getByRole("button", { name: title, exact: true });
const overdue = (page: Page) => page.locator('[data-testid="day-diamond"][data-overdue]');

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`overdue-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `overdue-${lang}`);
    await marks.splash(page);

    // After the splash (its animations are set by hand), before the app loads: the app timers use this clock.
    await page.clock.install({ time: nextWeekday(2, 8, 40) });
    await stage(page, script.boards, script.boards[0].name);
    // The reminders of yesterday: a click on the ruler of Monday, then "Add an existing card...".
    await page.keyboard.press("ControlOrMeta+j");
    await expect(page.getByTestId("day-view")).toBeVisible();
    await page.getByTestId("day-prev").click();
    await expect(page.getByTestId("day-title")).toHaveText("Yesterday");
    for (const late of script.late) {
      const at = await axisPoint(page, late.was);
      await page.mouse.click(at.x, at.y);
      await page.getByTestId("day-create-existing").click();
      await page.getByTestId("day-picker-input").fill(late.title);
      await page.getByTestId("day-picker-row").filter({ hasText: late.title }).click();
      await expect(diamond(page, late.title)).toHaveCount(1);
    }
    await page.keyboard.press("ControlOrMeta+j");
    await expect(page.getByTestId("canvas")).toBeVisible();
    // The past reminders ring once: their toasts go before the clip.
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
    await page.mouse.move(1100, 700);
    await page.waitForTimeout(600);

    marks.start();
    const [ranAll, rail, oops, noPanic, plumber, keys, forgiven] = script.lines;
    await marks.say(page, ranAll);
    await moveTo(page, 640, 380);
    await page.waitForTimeout(900);
    await click(page.getByTestId("day-button"));
    await expect(page.getByTestId("day-view")).toBeVisible();
    await expect(overdue(page)).toHaveCount(3);
    await expect(page.getByTestId("day-overdue-count")).toHaveText("3 overdue");
    await marks.say(page, rail);
    await point(page.getByTestId("day-overdue-count"));
    await page.waitForTimeout(800);
    // The pointer goes to the start of the red rail (OVERDUE_TOP of TimelineDiamond.tsx: 72 px under the top).
    const axis = await page.getByTestId("day-axis").boundingBox();
    if (axis === null) throw new Error("The day axis is not visible");
    await moveTo(page, axis.x + 60, axis.y + 72);
    await marks.say(page, oops);
    // The pointer reads each late card: the hover card shows its title and its board.
    for (const late of script.late) {
      await point(diamond(page, late.title));
      await page.waitForTimeout(1100);
    }

    await marks.say(page, noPanic);
    await drag(diamond(page, script.late[0].title), await axisPoint(page, script.late[0].now));
    await expect(overdue(page)).toHaveCount(2);
    await marks.say(page, plumber);
    await drag(diamond(page, script.late[1].title), await axisPoint(page, script.late[1].now));
    await expect(overdue(page)).toHaveCount(1);
    await marks.say(page, keys);
    await drag(diamond(page, script.late[2].title), await axisPoint(page, script.late[2].now));
    await expect(overdue(page)).toHaveCount(0);
    await expect(page.getByTestId("day-overdue-count")).toHaveText("0 overdue");
    await expect(page.getByTestId("day-scheduled-count")).toHaveText("3 scheduled");

    await marks.say(page, forgiven);
    await point(page.getByTestId("day-overdue-count"));
    await marks.end(page, 900);
  });
}
