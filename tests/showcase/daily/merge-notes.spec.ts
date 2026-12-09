// Daily use video S5.5 "Merge my meeting notes": three people took notes in the same meeting. The person selects the
// three cards, presses M and merges them by concatenation (a horizontal rule between the cards, the source cards to
// the archive). One card stays: the meeting report. The person talks to a colleague next to them. One test for each
// language: the cards and the subtitles are in that language, the app stays in English.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  lines: string[];
}

// One row of three cards. The last card (the middle one) is the one the board centers on, so the row shows in the
// middle. The first card stays left of the inspector (it opens on the first click of the selection).
const ROW = [
  { x: 300, y: 260 },
  { x: 900, y: 260 },
  { x: 600, y: 260 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Miora Design website",
      background: "notebook",
      spots: ROW,
      cards: [
        "Kickoff meeting, December 9\nWith Soa, Hery and Fanja.\nBudget approved: 3,500 €.",
        "Fanja's notes\nThe client wants a blog.\nPhotos: Fanja asks for them on Monday.",
        "Hery's notes\nMockup on December 20.\nGo live in mid-February.",
      ],
    },
    lines: [
      "End of the meeting. The three of us took notes.",
      "My notes, Hery's notes, Fanja's notes.",
      "Three cards for one meeting. That's too many.",
      "I select them all, and I press M.",
      "A line between the notes, and the originals to the archive.",
      "There. One single meeting report.",
      "Maybe Hery will actually read this one.",
    ],
  },
  fr: {
    board: {
      name: "Site Miora Design",
      background: "notebook",
      spots: ROW,
      cards: [
        "Réunion de lancement, 9 décembre\nAvec Soa, Hery et Fanja.\nBudget validé : 3 500 €.",
        "Notes de Fanja\nLe client veut un blog.\nPhotos : Fanja les demande lundi.",
        "Notes de Hery\nMaquette le 20 décembre.\nMise en ligne mi-février.",
      ],
    },
    lines: [
      "Fin de réunion. On a pris des notes à trois.",
      "Mes notes, celles de Hery, celles de Fanja.",
      "Trois cartes pour une seule réunion, c'est trop.",
      "Je les sélectionne, et j'appuie sur M.",
      "Un trait entre les notes, et les originaux à l'archive.",
      "Et voilà, un seul compte rendu.",
      "Hery va peut-être enfin le lire, celui-là.",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`merge-notes-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `merge-notes-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    // Reading order on the board: left (my notes), middle (Hery), right (Fanja).
    const [mine, fanja, hery] = script.board.cards.map((text) => cardNode(page, text.split("\n")[0]));

    marks.start();
    const [end, notes, many, select, options, report, read] = script.lines;
    await marks.say(page, end);
    await moveTo(page, 640, 520);
    await page.waitForTimeout(900);
    await marks.say(page, notes);
    for (const card of [mine, hery, fanja]) {
      await point(card);
      await page.waitForTimeout(700);
    }
    await marks.say(page, many);
    await moveTo(page, 700, 600);
    await page.waitForTimeout(1200);

    await marks.say(page, select);
    // The first click opens the inspector, the next Shift+click closes it.
    await click(mine);
    await page.keyboard.down("Shift");
    await click(hery);
    await expect(page.getByTestId("inspector")).toHaveCount(0);
    await click(fanja);
    await page.keyboard.up("Shift");
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(3);
    await page.waitForTimeout(400);
    await page.keyboard.press("m");
    const dialog = page.getByTestId("merge-dialog");
    await expect(dialog).toContainText("Merge 3 cards");
    await point(dialog.getByTestId("merge-preview"));
    await page.waitForTimeout(1200);

    await marks.say(page, options);
    await click(dialog.getByTestId("merge-separator"));
    await click(page.getByRole("option", { name: "Horizontal rule", exact: true }));
    await expect(dialog.getByTestId("merge-preview")).toContainText("---");
    await click(dialog.getByTestId("merge-source-archive"));
    await expect(dialog.getByTestId("merge-source-archive")).toHaveAttribute("aria-checked", "true");
    await page.waitForTimeout(600);
    await click(dialog.getByTestId("merge-submit"));
    await expect(page.getByText(/3 cards merged into/)).toBeVisible();
    await expect(dialog).toBeHidden();
    // The merge selects the merged card: the inspector shows it, the first line of the first source is its title.
    const inspector = page.getByTestId("inspector");
    await expect(inspector.getByRole("textbox", { name: "Card title" })).toHaveValue(script.board.cards[0].split("\n")[0]);
    await expect(inspector.getByTestId("card-editor").getByRole("separator")).toHaveCount(2);

    await marks.say(page, report);
    // The merged card comes right of the sources, out of view: the canvas renders only the visible cards
    // (onlyRenderVisibleElements). Fit view brings it to the middle. The sources go to the archive: one card stays.
    await click(page.getByRole("button", { name: "Fit view", exact: true }));
    const merged = page.getByTestId("card-node");
    await expect(merged).toHaveCount(1);
    await page.waitForTimeout(500);
    await point(merged);
    await page.waitForTimeout(1000);
    await point(inspector.getByTestId("card-editor"));
    await page.waitForTimeout(1200);
    await marks.say(page, read);
    await moveTo(page, 640, 560);
    await marks.end(page, 900);
  });
}
