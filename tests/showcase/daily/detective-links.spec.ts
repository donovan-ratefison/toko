// Daily use video S1.2 "The detective's red string": a colleague asks why the price went down. The person links the
// first quote, the client email and the decision with the red string with pins, and writes the reason on the string.
// One test for each language: the cards and the subtitles are in that language.
import type { Locator, Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, drag, moveTo, point, type } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** Titles of the quote, the email and the decision. */
  quote: string;
  email: string;
  decision: string;
  label: string;
  lines: string[];
}

// A zigzag: the quote and the email on top, the decision below, an invoice on the side.
const SPOTS = [
  { x: 300, y: 200 },
  { x: 720, y: 200 },
  { x: 520, y: 560 },
  { x: 900, y: 560 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Client Rabe & Co",
      background: "notebook",
      spots: SPOTS,
      cards: [
        "Quote 2026-031\nFull website: 4,800 €",
        "Email from Hery, Rabe & Co\nNovember 12: our budget is 4,000 € max.",
        "Decision, November 14\nNo blog. Final price: 4,000 €.",
        "Down payment invoice\nPaid on November 20.",
      ],
    },
    quote: "Quote 2026-031",
    email: "Email from Hery, Rabe & Co",
    decision: "Decision, November 14",
    label: "too expensive for them",
    lines: [
      "You asked why we lowered the price? Look.",
      "Here's the first quote. And here's Hery's email.",
      "I pull a string from one to the other.",
      "And I write why, right on the string.",
      "The email led to our decision. A second string.",
      "In six months, I'll still know why.",
      "OK, all I need now is a magnifying glass.",
    ],
  },
  fr: {
    board: {
      name: "Client Rabe & Cie",
      background: "notebook",
      spots: SPOTS,
      cards: [
        "Devis 2026-031\nSite web complet : 4 800 €",
        "Mail de Hery, Rabe & Cie\n12 novembre : budget max 4 000 €.",
        "Décision du 14 novembre\nSans le blog. Prix final : 4 000 €.",
        "Facture d'acompte\nPayée le 20 novembre.",
      ],
    },
    quote: "Devis 2026-031",
    email: "Mail de Hery, Rabe & Cie",
    decision: "Décision du 14 novembre",
    label: "trop cher pour eux",
    lines: [
      "Tu me demandais pourquoi on a baissé le prix ? Regarde.",
      "Là, le devis de départ. Et là, le mail de Hery.",
      "Je tire un fil de l'un à l'autre.",
      "Et j'écris pourquoi, sur le fil.",
      "Le mail mène à notre décision. Un deuxième fil.",
      "Dans six mois, je saurai encore pourquoi.",
      "Bon, il ne me manque plus que la loupe.",
    ],
  },
};

/** Drags the link handle of a card (it shows on hover) to the center of the other card: a detective string. */
async function pullString(page: Page, from: string, to: string): Promise<void> {
  await point(cardNode(page, from));
  await page.waitForTimeout(400);
  const target = await cardNode(page, to).boundingBox();
  if (target === null) throw new Error(`The card ${to} is not visible`);
  await drag(cardNode(page, from).getByTestId("card-link-handle"), { x: target.x + target.width / 2, y: target.y + target.height / 2 });
}

/** The middle of the link path on the screen: a detective string sags, so the center of its box is not on it. */
async function middleOf(edge: Locator): Promise<{ x: number; y: number }> {
  return edge.locator("path.react-flow__edge-path").evaluate((element) => {
    const path = element as SVGPathElement;
    const at = path.getPointAtLength(path.getTotalLength() / 2);
    const matrix = path.getScreenCTM();
    if (matrix === null) throw new Error("The link path is not drawn");
    return { x: at.x * matrix.a + at.y * matrix.c + matrix.e, y: at.x * matrix.b + at.y * matrix.d + matrix.f };
  });
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`detective-links-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `detective-links-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    await page.getByRole("button", { name: "Fit view" }).click();
    await calm(page);

    marks.start();
    const [why, cards, pull, reason, second, months, glass] = script.lines;
    const strings = page.getByTestId("link-edge");
    await marks.say(page, why);
    await moveTo(page, 760, 480);
    await page.waitForTimeout(900);
    await marks.say(page, cards);
    await point(cardNode(page, script.quote));
    await page.waitForTimeout(1100);
    await point(cardNode(page, script.email));
    await page.waitForTimeout(1100);

    await marks.say(page, pull);
    await pullString(page, script.quote, script.email);
    await expect(strings).toHaveCount(1);
    await expect(strings).toHaveAttribute("data-style", "detective");
    await page.waitForTimeout(700);

    // A right-click on the string opens the link menu: Add label...
    await marks.say(page, reason);
    const middle = await middleOf(strings);
    await moveTo(page, middle.x, middle.y);
    await page.waitForTimeout(250);
    await page.mouse.down({ button: "right" });
    await page.waitForTimeout(70);
    await page.mouse.up({ button: "right" });
    await page.waitForTimeout(450);
    await click(page.getByTestId("link-edit-label"));
    // The field of the dialog does not take the focus when it opens (the menu that closes keeps it): click it.
    const input = page.getByTestId("link-label-input");
    await expect(input).toBeVisible();
    await page.waitForTimeout(300);
    await click(input, { pause: 250 });
    await expect(input).toBeFocused();
    await type(page, script.label, 70);
    await page.waitForTimeout(400);
    await click(page.getByTestId("link-label-save"));
    await expect(page.getByTestId("link-label-dialog")).toBeHidden();
    await expect(page.getByTestId("link-label")).toHaveText(script.label);
    await page.waitForTimeout(600);

    await marks.say(page, second);
    await pullString(page, script.email, script.decision);
    await expect(strings).toHaveCount(2);
    await page.waitForTimeout(700);

    await marks.say(page, months);
    await point(page.getByTestId("link-label"));
    await page.waitForTimeout(1200);
    await point(cardNode(page, script.decision));
    await marks.say(page, glass);
    await moveTo(page, 1250, 760);
    await marks.end(page, 1000);
  });
}
