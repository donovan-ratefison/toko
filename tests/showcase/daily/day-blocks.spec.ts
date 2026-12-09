// Daily use video S2.2 "My day on a ruler": in the morning, the person opens the day view and lays out the day with
// block types: deep work, meetings, a break and admin. The browser clock is a Playwright clock set to 8:15, so the
// needle of the day view shows the morning. One test for each language: the cards, the block types and the
// subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/fixtures";
import { click, drag, moveTo, point } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface BlockType {
  label: string;
  color: string;
}

interface Script {
  boards: StageBoard[];
  deep: BlockType;
  meetings: BlockType;
  pause: BlockType;
  admin: BlockType;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Website redesign",
        background: "dots",
        cards: [
          "Home page\nOne sentence, one photo, one button.",
          "Client stories\nAsk Rabe & Co for a quote.",
          "Blog?\nOne post a month, no more.",
        ],
      },
    ],
    deep: { label: "Deep work", color: "#3b82f6" },
    meetings: { label: "Meetings", color: "#8b5cf6" },
    pause: { label: "Coffee break", color: "#f59e0b" },
    admin: { label: "Admin", color: "#06b6d4" },
    lines: [
      "OK, before I open my email, I lay out my day.",
      "Mornings are deep work. Zero meetings.",
      "Meetings, I group them at 11.",
      "In the afternoon, a real break at 3:30.",
      "And admin at the end of the day, when I'm tired.",
      "Look: my whole day fits on one ruler.",
      "And if someone books me at 9, I say no.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Refonte du site",
        background: "dots",
        cards: [
          "Page d'accueil\nUne phrase, une photo, un bouton.",
          "Témoignages clients\nDemander un mot à Rabe & Cie.",
          "Un blog ?\nUn article par mois, pas plus.",
        ],
      },
    ],
    deep: { label: "Travail profond", color: "#3b82f6" },
    meetings: { label: "Réunions", color: "#8b5cf6" },
    pause: { label: "Pause café", color: "#f59e0b" },
    admin: { label: "Admin", color: "#06b6d4" },
    lines: [
      "Bon, avant d'ouvrir mes mails, je pose ma journée.",
      "Le matin, c'est travail profond. Zéro réunion.",
      "Les réunions, je les regroupe à 11 h.",
      "L'après-midi, une vraie pause à 15 h 30.",
      "Et l'admin en fin de journée, quand je suis cuit.",
      "Regarde : toute ma journée tient sur une règle.",
      "Et si on me cale une réunion à 9 h, je dis non.",
    ],
  },
};

/** The point of a minute of the day on the line of the day blocks (it spans the whole day, zoom and scroll included). */
async function linePoint(page: Page, minutes: number): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId("day-block-line").boundingBox();
  if (box === null) throw new Error("The line of the day blocks is not visible");
  return { x: box.x + (box.width * minutes) / (24 * 60), y: box.y + box.height / 2 };
}

/** The segment of one block on the line, found by its tooltip: "label · from to to · duration". */
const segment = (page: Page, title: string) => page.getByTestId("day-block-line").locator(`[title="${title}"]`);

/** Drags a row of the palette onto the line: the block that holds the minute splits there, the end takes the type. */
async function dropType(page: Page, label: string, minutes: number): Promise<void> {
  const row = page.getByTestId("day-block-type-row").filter({ hasText: label });
  await row.scrollIntoViewIfNeeded();
  await drag(row, await linePoint(page, minutes));
  await page.waitForTimeout(500);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`day-blocks-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `day-blocks-${lang}`);
    await marks.splash(page);

    // After the splash (its animations are set by hand), before the app loads: the app timers use this clock.
    const morning = new Date();
    morning.setHours(8, 15, 0, 0);
    await page.clock.install({ time: morning });
    await stage(page, script.boards, script.boards[0].name);
    // The block types of the person, added in the palette of the day view.
    await page.keyboard.press("ControlOrMeta+j");
    await expect(page.getByTestId("day-view")).toBeVisible();
    for (const type of [script.deep, script.meetings, script.pause, script.admin]) {
      await page.getByTestId("day-block-type-name").fill(type.label);
      await page.getByRole("button", { name: `Color ${type.color}`, exact: true }).click();
      await page.getByTestId("day-block-type-add").click();
      await expect(page.getByTestId("day-block-type-row").filter({ hasText: type.label })).toHaveCount(1);
    }
    await page.keyboard.press("ControlOrMeta+j");
    await expect(page.getByTestId("canvas")).toBeVisible();
    await page.mouse.move(1100, 700);
    await page.waitForTimeout(600);

    marks.start();
    const [layOut, deep, meetings, pause, admin, ruler, no] = script.lines;
    await marks.say(page, layOut);
    await moveTo(page, 640, 380);
    await page.waitForTimeout(900);
    await click(page.getByTestId("day-button"));
    await expect(page.getByTestId("day-view")).toBeVisible();
    // The wheel zooms on the working day: the names of the blocks then fit in their segments.
    const two = await linePoint(page, 14 * 60);
    await moveTo(page, two.x, two.y - 120);
    for (let step = 0; step < 3; step++) {
      await page.mouse.wheel(0, -155);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(500);

    await marks.say(page, deep);
    // Right-click on the morning working time, then Replace with > deep work.
    const ten = await linePoint(page, 10 * 60);
    const line = page.getByTestId("day-block-line");
    const lineBox = await line.boundingBox();
    if (lineBox === null) throw new Error("The line of the day blocks is not visible");
    await click(line, { button: "right", offset: { x: ten.x - lineBox.x, y: lineBox.height / 2 } });
    // No mouse press inside this menu: the menu lives in the React tree of the ruler (DayBlockLine.tsx), so a press
    // and release on an item reach the click handlers of the ruler (DayAxis.tsx) and open its "New reminder" menu.
    // The pointer hovers: the submenu opens, the item under the pointer takes the focus, and Enter picks it.
    await point(page.getByTestId("day-block-replace-trigger"));
    const replaceMenu = page.getByTestId("day-block-replace-menu");
    await expect(replaceMenu).toBeVisible();
    // First into the submenu next to the trigger, then down to the item: the submenu stays open.
    await point(replaceMenu.getByRole("menuitem").first());
    const replace = replaceMenu.getByRole("menuitem", { name: script.deep.label, exact: true });
    await point(replace);
    await expect(replace).toBeFocused();
    await page.waitForTimeout(400);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("day-block-menu")).toHaveCount(0);
    await expect(page.getByTestId("day-create-menu")).toHaveCount(0);
    await expect(segment(page, `${script.deep.label} · 09:00 to 12:30 · 3h30`)).toHaveCount(1);

    await marks.say(page, meetings);
    await dropType(page, script.meetings.label, 11 * 60);
    await expect(segment(page, `${script.deep.label} · 09:00 to 11:00 · 2h`)).toHaveCount(1);
    await expect(segment(page, `${script.meetings.label} · 11:00 to 12:30 · 1h30`)).toHaveCount(1);

    await marks.say(page, pause);
    await dropType(page, script.pause.label, 15 * 60 + 30);
    await expect(segment(page, `${script.pause.label} · 15:30 to 18:00 · 2h30`)).toHaveCount(1);

    await marks.say(page, admin);
    await dropType(page, script.admin.label, 16 * 60);
    await expect(segment(page, `${script.pause.label} · 15:30 to 16:00 · 30m`)).toHaveCount(1);
    await expect(segment(page, `${script.admin.label} · 16:00 to 18:00 · 2h`)).toHaveCount(1);

    await marks.say(page, ruler);
    // The pointer runs along the line: the block under it lights up and shows its name.
    for (const minutes of [10 * 60, 11 * 60 + 45, 14 * 60 + 30, 17 * 60]) {
      const at = await linePoint(page, minutes);
      await moveTo(page, at.x, at.y);
      await page.waitForTimeout(1000);
    }
    await marks.say(page, no);
    await point(segment(page, `${script.deep.label} · 09:00 to 11:00 · 2h`));
    await marks.end(page, 900);
  });
}
