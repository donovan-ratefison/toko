// Daily use video S4.2 "Undo the disaster": the person deletes the wrong paragraph of a tender text and closes the card,
// then the History tab of the card shows the deleted paragraph, and a second click restores the revision. The person
// talks to a colleague next to them. One test for each language: the cards and the subtitles are in that language, the
// app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The paragraph that the person wants to remove (they leave it for tomorrow). */
  hours: string;
  /** The paragraph that the person deletes by mistake, then restores. */
  warranty: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "School tender",
      background: "blueprint",
      cards: [
        "Technical proposal\nWe renovate the three classrooms during the February holidays.\nOur teams work after 5 pm, with no noise during lessons.\nWarranty: two years on all the work, parts and labor.\nTotal price: 48,000 € excl. VAT.",
        "Site visit\nTuesday at 10 am with the town hall.",
        "Documents to attach\nInsurance certificate, references of past works.",
        "Deadline\nSubmit the file on December 18.",
      ],
    },
    hours: "Our teams work after 5 pm",
    warranty: "Warranty: two years on all the work",
    lines: [
      "OK, I'll remove the line about the hours. Not needed.",
      "There, it's shorter.",
      "Wait... I deleted the warranty, not the hours!",
      "And I already closed the card. Don't panic.",
      "The history keeps every version. Look.",
      "In red, the paragraph I deleted.",
      "One more click, and it's back.",
      "Right. The hours, I'll remove tomorrow. Carefully.",
    ],
  },
  fr: {
    board: {
      name: "Appel d'offres école",
      background: "blueprint",
      cards: [
        "Mémoire technique\nNous rénovons les trois salles de classe pendant les vacances de février.\nNos équipes travaillent après 17 h, sans bruit pendant les cours.\nGarantie : deux ans sur tous les travaux, pièces et main-d'œuvre.\nPrix total : 48 000 € HT.",
        "Visite du site\nMardi à 10 h avec la mairie.",
        "Pièces à joindre\nAttestation d'assurance, références de chantiers.",
        "Date limite\nDéposer le dossier le 18 décembre.",
      ],
    },
    hours: "Nos équipes travaillent après 17 h",
    warranty: "Garantie : deux ans sur tous les travaux",
    lines: [
      "Bon, j'enlève la phrase sur les horaires. Inutile.",
      "Voilà, c'est plus court.",
      "Attends... j'ai effacé la garantie, pas les horaires !",
      "Et j'ai déjà fermé la carte. Pas de panique.",
      "L'historique garde chaque version. Regarde.",
      "En rouge, le paragraphe que j'ai effacé.",
      "Un clic de plus, et il revient.",
      "Bon. Les horaires, je les enlève demain. Prudemment.",
    ],
  },
};

/**
 * Opens a tab of the inspector. The tab row scrolls sideways: History can be out of view, so scroll it in first
 * (the mouse of the clip clicks at a point, it does not scroll).
 */
async function openTab(page: Page, testId: "tab-history" | "tab-editor"): Promise<void> {
  const tab = page.getByTestId(testId);
  await tab.scrollIntoViewIfNeeded();
  await click(tab);
  await expect(tab).toHaveAttribute("data-state", "active");
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`restore-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `restore-${lang}`);
    await marks.splash(page);

    // The creation of the card is the first edit: its revision has the full text (2 s after the last change).
    await stage(page, [script.board], script.board.name);
    await page.waitForTimeout(2500);
    const title = script.board.cards[0].split("\n")[0];
    const card = cardNode(page, title);
    const inspector = page.getByTestId("inspector");
    const editor = inspector.getByTestId("card-editor");
    const paragraph = (text: string) => editor.locator("p").filter({ hasText: text });

    marks.start();
    const [hours, shorter, wait, closed, history, red, back, tomorrow] = script.lines;
    await marks.say(page, hours);
    await click(card);
    await expect(editor).toBeVisible();
    await point(paragraph(script.hours));
    await page.waitForTimeout(1200);
    // The slip: the person selects the next paragraph (a triple-click selects a paragraph) and deletes it.
    const slip = await point(paragraph(script.warranty), { x: 40, y: 8 });
    await page.waitForTimeout(250);
    await page.mouse.click(slip.x, slip.y, { clickCount: 3 });
    await page.waitForTimeout(500);
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(150);
    await page.keyboard.press("Backspace");
    await expect(editor).not.toContainText(script.warranty);
    await marks.say(page, shorter);
    await page.keyboard.press("Escape");
    // A click on the empty board clears the selection and closes the inspector. A click on a card that stays
    // selected (Close inspector keeps the selection) gives no selection change, so the inspector would not open again.
    await click(page.locator(".react-flow__pane"), { offset: { x: 40, y: 40 } });
    await expect(inspector).toHaveCount(0);
    await moveTo(page, 760, 120);
    await page.waitForTimeout(600);

    await marks.say(page, wait);
    await point(card);
    await page.waitForTimeout(1800);
    await marks.say(page, closed);
    await click(card);
    await expect(editor).toBeVisible();

    await marks.say(page, history);
    await openTab(page, "tab-history");
    // The first edit (the full text) and the edit of the clip (the slip).
    const nodes = page.getByTestId("revision-node");
    await expect(nodes).toHaveCount(2);
    await point(nodes.first());
    await page.waitForTimeout(700);
    const before = nodes.last();
    await click(before);
    const diff = page.getByTestId("revision-diff");
    await expect(diff).toContainText(`- ${script.warranty}`);
    await expect(before.getByTestId("revision-confirm")).toBeVisible();

    await marks.say(page, red);
    await point(diff.locator("p").filter({ hasText: script.warranty }));
    await page.waitForTimeout(1500);

    await marks.say(page, back);
    await click(before);
    await expect(page.getByText("Revision restored")).toBeVisible();
    await openTab(page, "tab-editor");
    await expect(paragraph(script.warranty)).toBeVisible();
    await point(paragraph(script.warranty));
    await page.waitForTimeout(1200);

    await marks.say(page, tomorrow);
    await point(paragraph(script.hours));
    await marks.end(page, 900);
  });
}
