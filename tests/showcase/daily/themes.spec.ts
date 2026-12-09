// Daily use video S3.4 "My Toko, my theme": in Settings > Appearance, the person tries Gruvbox, Ayu, then the dark
// mode with Dracula, and comes back to Bamboo. Then the person gives a board the Blueprint background in its board
// settings, and opens a board with the Notebook background. The person talks to a colleague next to them. One test for
// each language: the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { boardItem, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  /** The first board has no background of its own (Dots, the default): it gets Blueprint during the clip. */
  boards: [StageBoard, StageBoard];
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "March trade show",
        cards: [
          "Booth plan\n3 x 4 m, near the entrance.",
          "Printing\nTwo roll-ups and 500 flyers.",
          "Team on the booth\nAina in the morning, Tiana in the afternoon.",
          "Hotel\nBook before January 15.",
        ],
      },
      {
        name: "Meeting notes",
        background: "notebook",
        cards: [
          "Monday team meeting\nNew client: Miora Design. Kickoff on the 15th.",
          "Call with Rabe & Co\nThey want the delivery before the holidays.",
          "Budget review\nWait for the figures from Hery.",
        ],
      },
    ],
    lines: [
      "You think my Toko looks too plain? Watch.",
      "Gruvbox, warmer. Ayu, cooler.",
      "At night, I go dark. Dracula, for example.",
      "But at the office, I always come back to Bamboo.",
      "And each board has its paper. A plan: squares.",
      "My meeting notes, on lines.",
      "OK, I admit it, I spent an hour choosing.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Salon de mars",
        cards: [
          "Plan du stand\n3 x 4 m, près de l'entrée.",
          "Impression\nDeux kakémonos et 500 flyers.",
          "Équipe sur le stand\nAina le matin, Tiana l'après-midi.",
          "Hôtel\nRéserver avant le 15 janvier.",
        ],
      },
      {
        name: "Notes de réunion",
        background: "notebook",
        cards: [
          "Réunion d'équipe du lundi\nNouveau client : Miora Design. Lancement le 15.",
          "Appel avec Rabe & Cie\nIls veulent la livraison avant les fêtes.",
          "Point budget\nAttendre les chiffres de Hery.",
        ],
      },
    ],
    lines: [
      "Tu trouves mon Toko trop sage ? Regarde.",
      "Gruvbox, plus chaud. Ayu, plus frais.",
      "Le soir, je passe en sombre. Dracula, par exemple.",
      "Mais au bureau, je reviens toujours à Bamboo.",
      "Et chaque board a son papier. Un plan : du quadrillé.",
      "Mes notes de réunion, sur des lignes.",
      "Bon, j'avoue, j'ai passé une heure à choisir.",
    ],
  },
};

const colorTheme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-color-theme"));
const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains("dark"));

// A short pause after each click: the clip has many clicks and must stay under 45 s.
const QUICK = { pause: 250 };

/** Clicks a color theme tile and waits until the page uses it. */
async function pickTheme(page: Page, name: string): Promise<void> {
  await click(page.getByTestId(`setting-color-theme-${name}`), QUICK);
  await expect.poll(() => colorTheme(page)).toBe(name);
  await page.waitForTimeout(500);
}

/** Picks Light or Dark in the Mode select. */
async function pickMode(page: Page, mode: "Light" | "Dark"): Promise<void> {
  await click(page.getByTestId("setting-theme"), QUICK);
  await click(page.getByRole("option", { name: mode, exact: true }), QUICK);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect.poll(() => isDark(page)).toBe(mode === "Dark");
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`themes-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const [plan, notes] = script.boards;
    const marks = film(info, `themes-${lang}`);
    await marks.splash(page);

    await stage(page, script.boards, plan.name);
    // Rule of the videos: never show the default black and white theme, not even its tile.
    await page.addStyleTag({ content: '[data-testid="setting-color-theme-default"] { display: none !important; }' });
    await expect(page.locator("[data-background]")).toHaveAttribute("data-background", "dots");

    marks.start();
    const [plain, warm, dark, bamboo, paper, lines, hour] = script.lines;
    await marks.say(page, plain);
    await moveTo(page, 640, 420);
    await page.waitForTimeout(400);
    await click(page.getByTestId("settings-button"), QUICK);
    await expect(page.getByTestId("settings-page")).toBeVisible();
    await click(page.getByTestId("settings-tab-appearance"), QUICK);
    await expect(page.getByTestId("setting-color-theme-bamboo")).toHaveAttribute("aria-pressed", "true");

    await marks.say(page, warm);
    await pickTheme(page, "gruvbox");
    await pickTheme(page, "ayu");

    await marks.say(page, dark);
    await pickMode(page, "Dark");
    await pickTheme(page, "dracula");

    await marks.say(page, bamboo);
    await pickTheme(page, "bamboo");
    await pickMode(page, "Light");
    await click(page.getByTestId("settings-go-back"), QUICK);
    await expect(page.getByTestId("canvas")).toBeVisible();

    await marks.say(page, paper);
    await click(page.locator(".react-flow__pane"), { button: "right", offset: { x: 40, y: 40 }, ...QUICK });
    await click(page.getByTestId("menu-board-settings"), QUICK);
    await expect(page.getByTestId("board-settings-dialog")).toBeVisible();
    await click(page.getByTestId("board-settings-background"), QUICK);
    await click(page.getByRole("option", { name: "Blueprint", exact: true }), QUICK);
    await click(page.getByTestId("board-settings-save"), QUICK);
    await expect(page.getByTestId("board-settings-dialog")).toBeHidden();
    await expect(page.locator("[data-background]")).toHaveAttribute("data-background", "blueprint");
    await moveTo(page, 700, 420);
    await page.waitForTimeout(600);

    await marks.say(page, lines);
    await click(boardItem(page, notes.name), QUICK);
    await expect(page.getByTestId("board-switcher")).toContainText(notes.name);
    await expect(page.locator("[data-background]")).toHaveAttribute("data-background", "notebook");
    await point(page.getByTestId("card-node").first());
    await page.waitForTimeout(500);

    await marks.say(page, hour);
    await moveTo(page, 760, 460);
    await marks.end(page, 600);
  });
}
