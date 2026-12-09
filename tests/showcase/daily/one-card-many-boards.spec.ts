// Daily use video S1.3 "One card, three projects": the card of a caterer is on the trade show board and on the team
// seminar board. The person brings the same card to the year-end party board (search, Bring here), fixes the phone
// number once, and the trade show board shows the fix. One test for each language: the cards and the subtitles are in
// that language.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { boardItem, calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  /** The trade show, the seminar and the party. */
  boards: [StageBoard, StageBoard, StageBoard];
  /** Title of the shared card, and the word to search it. */
  caterer: string;
  query: string;
  /** The last line of the card, before and after the fix. */
  oldPhone: string;
  newPhone: string;
  lines: string[];
}

// Four cards at the corners: after Fit view, the center of the board is free for the card that comes in.
const CORNERS = [
  { x: 300, y: 200 },
  { x: 1000, y: 200 },
  { x: 300, y: 560 },
  { x: 1000, y: 560 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Trade show March",
        background: "blueprint",
        cards: [
          "Caterer: Hery\nOrder 10 days before.\nPhone: 034 11 222 33",
          "Booth design\nTwo roll-ups, one screen.",
          "Hotel\nBook before January 15.",
        ],
      },
      {
        name: "Team seminar",
        background: "notebook",
        spots: CORNERS,
        cards: [
          "Program\nMorning: review. Afternoon: workshops.",
          "Room\nBooked for February 6.",
          "Transport\nOne minibus for twelve.",
          "Lunch\nTo order.",
        ],
      },
      {
        name: "Year-end party",
        background: "dots",
        spots: CORNERS,
        cards: [
          "Date\nFriday, December 19.",
          "Music\nTiana takes care of it.",
          "Budget\n30 people.",
          "Gifts\nOne basket for each team.",
        ],
      },
    ],
    caterer: "Caterer: Hery",
    query: "caterer",
    oldPhone: "Phone: 034 11 222 33",
    newPhone: "Phone: 034 20 456 78",
    lines: [
      "For the party, I'll use the caterer from the trade show.",
      "No need to copy their number again. Watch.",
      "I bring it here. Same card, not a copy.",
      "The little 3 shows how many projects it's on.",
      "Oh, Hery has a new number. I fix it here.",
      "And on the trade show board? Already fixed.",
      "At least nobody will call the old number.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Salon pro mars",
        background: "blueprint",
        cards: [
          "Traiteur : Hery\nCommander 10 jours avant.\nTél. 034 11 222 33",
          "Design du stand\nDeux kakémonos, un écran.",
          "Hôtel\nRéserver avant le 15 janvier.",
        ],
      },
      {
        name: "Séminaire d'équipe",
        background: "notebook",
        spots: CORNERS,
        cards: [
          "Programme\nMatin : bilan. Après-midi : ateliers.",
          "Salle\nRéservée pour le 6 février.",
          "Transport\nUn minibus pour douze.",
          "Repas du midi\nÀ commander.",
        ],
      },
      {
        name: "Fête de fin d'année",
        background: "dots",
        spots: CORNERS,
        cards: [
          "Date\nVendredi 19 décembre.",
          "Musique\nTiana s'en occupe.",
          "Budget\n30 personnes.",
          "Cadeaux\nUn panier pour chaque équipe.",
        ],
      },
    ],
    caterer: "Traiteur : Hery",
    query: "traiteur",
    oldPhone: "Tél. 034 11 222 33",
    newPhone: "Tél. 034 20 456 78",
    lines: [
      "Pour la fête, je reprends le traiteur du salon.",
      "Pas besoin de recopier son numéro. Regarde.",
      "Je l'amène ici. C'est la même carte, pas une copie.",
      "Le petit 3, c'est le nombre de projets où elle est.",
      "Tiens, Hery a changé de numéro. Je corrige ici.",
      "Et sur le salon ? Déjà corrigé.",
      "Au moins, personne n'appellera l'ancien numéro.",
    ],
  },
};

/** Opens a board and fits the view: the four corner cards leave the center free. */
async function openFitted(page: Page, name: string): Promise<void> {
  await boardItem(page, name).click();
  await expect(page.getByTestId("board-switcher")).toContainText(name);
  await calm(page);
  await page.getByRole("button", { name: "Fit view" }).click();
  await calm(page);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`one-card-many-boards-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const [show, seminar, party] = script.boards;
    const marks = film(info, `one-card-many-boards-${lang}`);
    await marks.splash(page);

    // The caterer is already on the seminar board: the search, then Ctrl+Enter (Bring here).
    await stage(page, script.boards, seminar.name);
    await openFitted(page, seminar.name);
    await page.getByTestId("search-trigger").click();
    await page.keyboard.type(script.query);
    await expect(page.getByTestId("palette-result").filter({ hasText: script.caterer }).first()).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(page.getByTestId("command-palette")).toBeHidden();
    await expect(cardNode(page, script.caterer).getByTestId("card-shared")).toHaveText("2");
    await openFitted(page, party.name);

    marks.start();
    const [forParty, number, bring, badge, fix, onShow, old] = script.lines;
    const caterer = cardNode(page, script.caterer);
    await marks.say(page, forParty);
    await moveTo(page, 820, 420);
    await page.waitForTimeout(1000);
    await marks.say(page, number);
    await click(page.getByTestId("search-trigger"));
    await type(page, script.query, 150);
    await page.waitForTimeout(800);
    await marks.say(page, bring);
    await point(page.getByTestId("palette-preview"), { x: 120, y: 60 });
    await page.waitForTimeout(900);
    await click(page.getByTestId("palette-bring-here"));
    await expect(page.getByTestId("command-palette")).toBeHidden();
    await expect(caterer.getByTestId("card-shared")).toHaveText("3");
    await page.waitForTimeout(500);

    await marks.say(page, badge);
    await point(caterer.getByTestId("card-shared"));
    await page.waitForTimeout(1600);

    // The fix: the last line of the card, in the editor of the inspector.
    await marks.say(page, fix);
    await click(caterer);
    const editor = page.getByTestId("inspector").getByTestId("card-editor");
    await expect(editor).toContainText(script.oldPhone);
    await click(editor);
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Shift+Home");
    await page.waitForTimeout(300);
    await type(page, script.newPhone, 80);
    // Business wait: the editor debounce is 400 ms.
    await page.waitForTimeout(900);
    await expect(caterer).toContainText(script.newPhone);
    // Close the inspector first: a card typed in just before a board change opens in a floating editor.
    await page.keyboard.press("Escape");
    await click(page.getByTestId("inspector-close"));

    await marks.say(page, onShow);
    await click(boardItem(page, show.name));
    await expect(page.getByTestId("board-switcher")).toContainText(show.name);
    await expect(caterer).toContainText(script.newPhone);
    await expect(caterer).not.toContainText(script.oldPhone);
    await point(caterer);
    await page.waitForTimeout(1200);
    await marks.say(page, old);
    await moveTo(page, 1250, 760);
    await marks.end(page, 1000);
  });
}
