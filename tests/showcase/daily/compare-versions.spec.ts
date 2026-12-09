// Daily use video S4.3 "What did I write before the client?": on Friday, the person compares the Monday version of a
// sales proposal with the current version (edited on Thursday, after a call with the client), in the History tab of
// the card, and restores nothing. The page clock gives the two edits their days. The person talks to a colleague next to
// them. One test for each language: the cards and the subtitles are in that language, the app stays in English.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The text of the proposal after the call of Thursday. The Monday text is the first card of the board. */
  thursday: string;
  /** A line of the Monday price and a line of the Monday delay, as the diff shows them. */
  mondayPrice: string;
  mondayDelay: string;
  lines: string[];
}

// The edits happen on Monday December 7 and Thursday December 10, 2026. The clip is on Friday December 11.
const MONDAY = new Date(2026, 11, 7, 10, 12);
const THURSDAY = new Date(2026, 11, 10, 16, 40);
const FRIDAY = new Date(2026, 11, 11, 9, 5);

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Sales proposals",
      background: "notebook",
      cards: [
        "Proposal Rabe & Co\nRedesign of the company website, 6 pages.\nPrice: 3,600 €.\nDelay: 4 weeks.\nTwo rounds of changes included.",
        "Proposal Miora Design\nBrand guide, sent on December 2.",
        "Quote template\nUpdate it for 2027.",
        "Follow-up Fanja\nNo answer since December 1.",
      ],
    },
    thursday:
      "Proposal Rabe & Co\nRedesign of the company website, 6 pages.\nPrice: 3,200 €.\nDelay: 6 weeks.\nOne round of changes included.\nPayment: 50 % with the order.",
    mondayPrice: "Price: 3,600 €.",
    mondayDelay: "Delay: 4 weeks.",
    lines: [
      "Rabe & Co are calling back this afternoon to negotiate.",
      "But what did I write on Monday, before their call?",
      "The history: Monday, then Thursday, after their call.",
      "I click Monday, and Toko compares it with today.",
      "In red, Monday. In green, the current version.",
      "I cut the price AND gave more time. So generous.",
      "I don't restore anything. I just wanted to know.",
      "This afternoon, I stand firm. Well, I'll try.",
    ],
  },
  fr: {
    board: {
      name: "Propositions commerciales",
      background: "notebook",
      cards: [
        "Proposition Rabe & Cie\nRefonte du site vitrine, 6 pages.\nPrix : 3 600 €.\nDélai : 4 semaines.\nDeux allers-retours de corrections inclus.",
        "Proposition Miora Design\nCharte graphique, envoyée le 2 décembre.",
        "Modèle de devis\nÀ mettre à jour pour 2027.",
        "Relance Fanja\nPas de réponse depuis le 1er décembre.",
      ],
    },
    thursday:
      "Proposition Rabe & Cie\nRefonte du site vitrine, 6 pages.\nPrix : 3 200 €.\nDélai : 6 semaines.\nUn aller-retour de corrections inclus.\nPaiement : 50 % à la commande.",
    mondayPrice: "Prix : 3 600 €.",
    mondayDelay: "Délai : 4 semaines.",
    lines: [
      "Rabe & Cie rappelle cet après-midi pour négocier.",
      "Mais qu'est-ce que j'avais écrit lundi, avant leur appel ?",
      "L'historique : lundi, puis jeudi, après leur appel.",
      "Je clique sur lundi, et Toko compare avec aujourd'hui.",
      "En rouge, lundi. En vert, la version actuelle.",
      "J'ai baissé le prix ET allongé le délai. Généreux, moi.",
      "Je ne restaure rien. Je voulais juste savoir.",
      "Cet après-midi, je tiens bon. Enfin, j'essaie.",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`compare-versions-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `compare-versions-${lang}`);
    await marks.splash(page);

    const title = script.board.cards[0].split("\n")[0];
    const card = cardNode(page, title);
    const inspector = page.getByTestId("inspector");
    const editor = inspector.getByTestId("card-editor");

    // Monday: the creation of the card is the first edit. Its revision comes 2 s after the last change.
    await page.clock.setSystemTime(MONDAY);
    await stage(page, [script.board], script.board.name);
    await page.waitForTimeout(2500);
    // Thursday: one edit, from the open of the editor to its close, gives one more revision.
    await page.clock.setSystemTime(THURSDAY);
    await card.click();
    await editor.click();
    await page.keyboard.press("ControlOrMeta+a");
    await type(page, script.thursday, 0);
    await expect(editor).toContainText(script.thursday.split("\n")[2]);
    await page.waitForTimeout(2500);
    await calm(page);
    await page.clock.setSystemTime(FRIDAY);

    marks.start();
    const [call, monday, history, compare, colors, generous, nothing, firm] = script.lines;
    await marks.say(page, call);
    await moveTo(page, 640, 420);
    await point(card);
    await page.waitForTimeout(1200);

    await marks.say(page, monday);
    await click(card);
    await expect(editor).toBeVisible();
    // The tab row scrolls sideways: History can be out of view, and the mouse of the clip does not scroll.
    const historyTab = page.getByTestId("tab-history");
    await historyTab.scrollIntoViewIfNeeded();
    await click(historyTab);
    await expect(historyTab).toHaveAttribute("data-state", "active");
    const nodes = page.getByTestId("revision-node");
    await expect(nodes).toHaveCount(2);

    await marks.say(page, history);
    // The newest revision comes first: Thursday, then Monday. The person reads them from the oldest.
    const [thursday, mondayNode] = [nodes.first(), nodes.last()];
    await expect(mondayNode).toContainText(new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(MONDAY));
    await point(mondayNode);
    await page.waitForTimeout(1100);
    await point(thursday);
    await page.waitForTimeout(1100);

    await marks.say(page, compare);
    await click(mondayNode);
    const diff = page.getByTestId("revision-diff");
    await expect(diff).toContainText(`- ${script.mondayPrice}`);

    await marks.say(page, colors);
    await point(diff.locator("p").filter({ hasText: script.mondayPrice }));
    await page.waitForTimeout(1300);

    await marks.say(page, generous);
    await point(diff.locator("p").filter({ hasText: script.mondayDelay }));
    await page.waitForTimeout(1300);

    // No second click: the card keeps the Thursday text.
    await marks.say(page, nothing);
    await moveTo(page, 760, 300);
    await page.waitForTimeout(800);
    await expect(page.getByText("Revision restored")).toHaveCount(0);

    await marks.say(page, firm);
    await marks.end(page, 900);
  });
}
