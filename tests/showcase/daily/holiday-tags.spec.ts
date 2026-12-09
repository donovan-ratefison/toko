// Daily use video S3.5 "The holiday board": before a holiday, the person tags the cards to hand over and the cards that
// can wait, with the card menu, then points at the rows of the board legend to see each group. The person talks to a
// colleague next to them. One test for each language: the cards and the subtitles are in that language, the app stays
// in English.
import type { Locator, Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The tag of the cards to hand over (mail preset) and the tag of the cards that wait (waiting preset). */
  delegate: string;
  later: string;
  lines: string[];
}

// A 3 x 2 grid. The last card (bottom middle) is the one the board centers on, so the grid shows in the middle.
// All x values stay left of the inspector (it opens on each new card).
const GRID = [
  { x: 280, y: 200 },
  { x: 560, y: 200 },
  { x: 840, y: 200 },
  { x: 280, y: 460 },
  { x: 840, y: 460 },
  { x: 560, y: 460 },
];

// The cards of the clip. The first click opens the inspector: the first two cards to hand over are in the two left
// columns, so they stay in view. The cards of the right column have their tag before the clip.
const DELEGATE = [0, 1, 5];
const LATER = 3;
const TAGGED_BEFORE: [card: number, tag: "delegate" | "later"][] = [
  [2, "delegate"],
  [4, "later"],
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "My December files",
      background: "blueprint",
      spots: GRID,
      cards: [
        "Office supplies order\nPaper, ink cartridges, binders.",
        "Answer to Miora Design\nSend the delivery schedule.",
        "Reminder to Rabe & Co\nInvoice 2026-118, remind them on the 20th.",
        "Tiana's annual review\nSet a date in January.",
        "Budget 2027\nFirst draft for the management.",
        "Stock count\nCount the boxes in the storeroom.",
      ],
    },
    delegate: "to delegate",
    later: "after holidays",
    lines: [
      "OK, I'm off on holiday on Friday. Two weeks.",
      "First I sort: what I hand over, what can wait.",
      "These three, Hery can take care of.",
      "And this one can wait until I'm back.",
      "Look: everything I hand over stands out at once.",
      "And here, what can wait. Nothing urgent.",
      "Hery doesn't know yet. Shh.",
    ],
  },
  fr: {
    board: {
      name: "Mes dossiers de décembre",
      background: "blueprint",
      spots: GRID,
      cards: [
        "Commande de fournitures\nPapier, cartouches, classeurs.",
        "Réponse à Miora Design\nEnvoyer le planning des livraisons.",
        "Relance Rabe & Cie\nFacture 2026-118, relancer le 20.",
        "Entretien annuel de Tiana\nTrouver une date en janvier.",
        "Budget 2027\nPremière version pour la direction.",
        "Inventaire du stock\nCompter les cartons de la réserve.",
      ],
    },
    delegate: "à déléguer",
    later: "après les congés",
    lines: [
      "Bon, je pars en congés vendredi. Deux semaines.",
      "Avant, je trie : ce que je confie, ce qui attend.",
      "Ces trois-là, Hery peut s'en occuper.",
      "Et celle-ci attendra mon retour.",
      "Regarde : tout ce que je confie ressort d'un coup.",
      "Et là, ce qui attend. Rien d'urgent.",
      "Hery ne le sait pas encore. Chut.",
    ],
  },
};

/** Adds the tag to the card with the tag picker of the inspector (off camera). The first call creates the tag. */
async function tagCard(page: Page, title: string, tag: string): Promise<void> {
  await cardNode(page, title).click();
  await page.getByTestId("add-tag-button").click();
  const picker = page.getByTestId("tag-picker");
  await picker.getByPlaceholder("Search or create tag...").fill(tag);
  await picker.getByRole("option", { name: new RegExp(`^(${tag}|Create tag "${tag}")$`) }).click();
  await expect(page.getByTestId("inspector").getByTestId("card-tag").filter({ hasText: tag })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
}

/** Gives the tags a preset and a color in Settings > Tags, then goes back to the board (off camera). */
async function styleTags(page: Page, styles: [tag: string, preset: string, color: string][]): Promise<void> {
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-tags").click();
  for (const [tag, preset, color] of styles) {
    await page.getByTestId("tags-row").filter({ has: page.getByText(tag, { exact: true }) }).getByTestId("tags-row-select").click();
    await expect(page.getByTestId("tag-name-input")).toHaveValue(tag);
    await page.getByTestId("tag-style-preset").click();
    await page.getByRole("option", { name: new RegExp(`^${preset}`) }).click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await page.getByTestId(`tag-color-${color}`).click();
  }
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
}

/** Card menu > Tags > the tag, with the gestures of a person. A right-click on a card out of the selection selects it. */
async function tagWithMenu(card: Locator, tag: string): Promise<void> {
  const page = card.page();
  await click(card, { button: "right" });
  await expect(page.getByTestId("card-menu")).toBeVisible();
  const tags = page.getByTestId("menu-tag");
  await click(tags);
  const item = page.getByTestId("menu-tag-item").filter({ hasText: tag });
  await expect(item).toBeVisible();
  // A straight move into the submenu first, at the height of its trigger, so the submenu stays open.
  const [trigger, box] = await Promise.all([tags.boundingBox(), item.boundingBox()]);
  if (trigger === null || box === null) throw new Error("The Tags submenu is not visible");
  await moveTo(page, box.x + 30, trigger.y + trigger.height / 2);
  await click(item);
  await expect(page.getByTestId("card-menu")).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`holiday-tags-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `holiday-tags-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    const titles = script.board.cards.map((card) => card.split("\n")[0]);
    for (const [card, tag] of TAGGED_BEFORE) await tagCard(page, titles[card], script[tag]);
    await calm(page);
    await styleTags(page, [
      [script.delegate, "mail", "blue"],
      [script.later, "waiting", "amber"],
    ]);
    await calm(page);
    const legend = page.getByTestId("board-legend").getByTestId("board-legend-row");
    await expect(legend).toHaveCount(2);

    marks.start();
    const [holiday, sort, three, wait, handOver, later, shh] = script.lines;
    await marks.say(page, holiday);
    await moveTo(page, 640, 420);
    await page.waitForTimeout(900);
    await marks.say(page, sort);
    for (const i of [0, 3, 5]) {
      await point(cardNode(page, titles[i]));
      await page.waitForTimeout(600);
    }

    await marks.say(page, three);
    const [first, second, third] = DELEGATE.map((i) => cardNode(page, titles[i]));
    await click(first);
    await page.keyboard.down("Shift");
    await click(second);
    await expect(page.getByTestId("inspector")).toHaveCount(0);
    await click(third);
    await page.keyboard.up("Shift");
    await tagWithMenu(third, script.delegate);
    await expect(legend.filter({ hasText: script.delegate })).toHaveAccessibleName(`${script.delegate}: 4 cards`);

    await marks.say(page, wait);
    await tagWithMenu(cardNode(page, titles[LATER]), script.later);
    await expect(legend.filter({ hasText: script.later })).toHaveAccessibleName(`${script.later}: 2 cards`);
    // The right-click selected the card and opened the inspector: close it, so the whole board shows.
    await click(page.getByTestId("inspector-close"));
    await expect(page.getByTestId("inspector")).toHaveCount(0);

    await marks.say(page, handOver);
    await point(legend.filter({ hasText: script.delegate }));
    await expect(cardNode(page, titles[0])).toHaveAttribute("data-highlight", "match");
    await expect(cardNode(page, titles[LATER])).toHaveAttribute("data-highlight", "dim");
    await page.waitForTimeout(2000);

    await marks.say(page, later);
    await point(legend.filter({ hasText: script.later }));
    await expect(cardNode(page, titles[LATER])).toHaveAttribute("data-highlight", "match");
    await page.waitForTimeout(2000);

    await marks.say(page, shh);
    await moveTo(page, 760, 420);
    await marks.end(page, 900);
  });
}
