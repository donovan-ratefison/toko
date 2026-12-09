// Daily use video S5.1 "Capture without leaving what I do": the person writes the annual report. A phone call comes:
// the Quick note button opens an empty note of the Inbox (the board "Default") in a floating editor. The person types
// it, closes it, goes on with the report, then shows the note in the Inbox. One test for each language: the cards
// and the subtitles are in that language, the app stays in English.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, doubleClick, moveTo, point, type } from "../human";
import { boardItem, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  boards: StageBoard[];
  section: string;
  more: string;
  note: string;
  noteTitle: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Annual report 2026",
        background: "notebook",
        cards: [
          "Introduction\nA year of growth, and a new office.",
          "Key figures\nSales: +12 %\nNew clients: 9",
          "Team\nThree people joined us.",
        ],
      },
    ],
    section: "Outlook 2027\nWe aim for two new markets",
    more: ", and a training offer.",
    note: "Quote for Fanja\nBefore Friday. Add the training.",
    noteTitle: "Quote for Fanja",
    lines: [
      "I'm writing the annual report. Finally in the flow.",
      "And now Fanja calls: the quote by Friday.",
      "One click, I jot it down, I close it. Ten seconds.",
      "And I pick up my sentence right where I left it.",
      "The note waits for me in the Inbox, right here.",
      "Tonight I'll sort it. Not during the call.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Rapport annuel 2026",
        background: "notebook",
        cards: [
          "Introduction\nUne année de croissance, et un nouveau bureau.",
          "Chiffres clés\nChiffre d'affaires : +12 %\nNouveaux clients : 9",
          "Équipe\nTrois personnes nous ont rejoints.",
        ],
      },
    ],
    section: "Perspectives 2027\nNous visons deux nouveaux marchés",
    more: ", et une offre de formation.",
    note: "Devis pour Fanja\nAvant vendredi. Ajouter la formation.",
    noteTitle: "Devis pour Fanja",
    lines: [
      "Je rédige le rapport annuel, j'ai enfin le rythme.",
      "Et là, Fanja appelle : le devis avant vendredi.",
      "Un clic, je note, je ferme. Dix secondes.",
      "Et je reprends ma phrase là où je l'avais laissée.",
      "La note m'attend dans l'Inbox, juste là.",
      "Ce soir, je trie. Pas pendant l'appel.",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`quick-note-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `quick-note-${lang}`);
    await marks.splash(page);

    await stage(page, script.boards, script.boards[0].name);

    marks.start();
    const [report, call, jot, resume, inbox, tonight] = script.lines;
    const inspector = page.getByTestId("inspector");
    const floating = page.getByTestId("floating-editor");
    await marks.say(page, report);
    // The free place of the 2 x 2 grid: right of the third card, under the second one (the board centers its cards).
    const [second, third] = await Promise.all([1, 2].map((i) => cardNode(page, script.boards[0].cards[i].split("\n")[0]).boundingBox()));
    if (second === null || third === null) throw new Error("The cards of the report are not visible");
    const free = { x: second.x + 40, y: third.y + 30 };
    await moveTo(page, free.x - 60, free.y + 40);
    await page.waitForTimeout(600);
    await doubleClick(page, free.x, free.y);
    await expect(inspector.getByTestId("card-editor")).toBeFocused();
    await type(page, script.section, 55);
    await page.waitForTimeout(500);

    await marks.say(page, call);
    await page.waitForTimeout(1200);
    await click(page.getByTestId("quick-note"));
    await expect(floating).toHaveCount(1);
    await expect(floating.getByTestId("card-editor")).toBeFocused();
    await marks.say(page, jot);
    await type(page, script.note, 55);
    // Business wait: the editor debounce is 400 ms.
    await page.waitForTimeout(700);
    await click(floating.getByTestId("floating-close"));
    await expect(floating).toHaveCount(0);

    await marks.say(page, resume);
    const editor = inspector.getByTestId("card-editor");
    await click(editor);
    await page.keyboard.press("ControlOrMeta+End");
    await type(page, script.more, 55);
    await expect(editor).toContainText(script.more.trim());
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await click(page.getByTestId("inspector-close"));

    await marks.say(page, inbox);
    await click(boardItem(page, "Default"));
    await expect(page.getByTestId("board-switcher")).toContainText("Default");
    const note = cardNode(page, script.noteTitle);
    await expect(note).toBeVisible();
    await point(note);
    await marks.say(page, tonight);
    await marks.end(page, 900);
  });
}
