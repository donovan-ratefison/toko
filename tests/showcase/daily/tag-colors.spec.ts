// Daily use video S3.2 "My own color code": in Settings > Tags, the person gives a preset to the tags to do, done and
// note, stars to do, then the board legend shows each kind of card and the tag picker shows the favorite first. The
// person talks to a colleague next to them. One test for each language: the cards and the subtitles are in that
// language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The tags: to do, done, note. */
  tags: [string, string, string];
  /** The tag of each card (null: no tag), in the order of the cards. */
  cardTags: (number | null)[];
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

// The card without a tag is the bottom left one: it stays in view when the inspector opens.
const CARD_TAGS = [0, 0, 1, null, 1, 2];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Online shop",
      background: "dots",
      spots: GRID,
      cards: [
        "Product photos\nRedo the bag photos in daylight.",
        "Product pages\nWrite the texts of the 12 bags.",
        "Domain name\nBought and linked to the site.",
        "Delivery\nAsk two carriers for their prices.",
        "Online payment\nAccount open, test passed.",
        "Miora's idea\nA gift card for the holidays?",
      ],
    },
    tags: ["to do", "done", "note"],
    cardTags: CARD_TAGS,
    lines: [
      "Look: tasks, notes, finished stuff... it all looks the same.",
      "\"To do\" gets a ticket, like at the counter.",
      "Done gets a stamp. Notes get lined paper.",
      "And I star \"to do\" as a favorite.",
      "See? The legend shows each kind of card.",
      "And when I tag a card, my favorite comes first.",
      "My own color code. Hands off, OK?",
    ],
  },
  fr: {
    board: {
      name: "Boutique en ligne",
      background: "dots",
      spots: GRID,
      cards: [
        "Photos des produits\nRefaire les photos des sacs en lumière du jour.",
        "Fiches produits\nÉcrire les textes des 12 sacs.",
        "Nom de domaine\nAcheté et relié au site.",
        "Livraison\nDemander les tarifs à deux transporteurs.",
        "Paiement en ligne\nCompte ouvert, test réussi.",
        "Idée de Miora\nUne carte cadeau pour les fêtes ?",
      ],
    },
    tags: ["à faire", "fait", "note"],
    cardTags: CARD_TAGS,
    lines: [
      "Regarde : tâches, notes, trucs finis... tout se ressemble.",
      "« À faire », je lui donne un ticket, comme au guichet.",
      "Fait : un tampon. Les notes : du papier ligné.",
      "Et « à faire », je le mets en favori.",
      "Tu vois ? La légende montre chaque sorte de carte.",
      "Et quand je tague, mon favori arrive en premier.",
      "Mon code couleur à moi. Pas touche, hein.",
    ],
  },
};

const PRESETS = ["todo", "done", "note"] as const;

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

const tagRow = (page: Page, name: string) => page.getByTestId("tags-row").filter({ has: page.getByText(name, { exact: true }) });

/** The card body: the tag style classes are on the first child of the card node (tests/e2e/tag-styles.spec.ts). */
const cardBody = (page: Page, title: string) => cardNode(page, title).locator(":scope > div:not(.react-flow__handle)");

// A short pause after each click: the clip has many clicks and must stay under 45 s.
const QUICK = { pause: 250 };

/** Selects the tag in Settings > Tags and applies the preset, with the gestures of a person. */
async function applyPreset(page: Page, tag: string, preset: string): Promise<void> {
  await click(tagRow(page, tag).getByTestId("tags-row-select"), QUICK);
  await expect(page.getByTestId("tag-name-input")).toHaveValue(tag);
  await click(page.getByTestId("tag-style-preset"), QUICK);
  const option = page.getByRole("option", { name: new RegExp(`^${preset}`) });
  await option.scrollIntoViewIfNeeded();
  await click(option, QUICK);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(tagRow(page, tag)).not.toContainText("No style");
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`tag-colors-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `tag-colors-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    const titles = script.board.cards.map((card) => card.split("\n")[0]);
    for (const [i, tag] of script.cardTags.entries()) if (tag !== null) await tagCard(page, titles[i], script.tags[tag]);
    await calm(page);
    const [todo, done, note] = script.tags;
    const untagged = titles[script.cardTags.indexOf(null)];

    marks.start();
    const [same, ticket, stamp, star, legend, picker, mine] = script.lines;
    await marks.say(page, same);
    await moveTo(page, 640, 420);
    for (const i of [0, 5]) {
      await point(cardNode(page, titles[i]));
      await page.waitForTimeout(400);
    }
    await click(page.getByTestId("settings-button"), QUICK);
    await expect(page.getByTestId("settings-page")).toBeVisible();
    await click(page.getByTestId("settings-tab-tags"), QUICK);
    await expect(page.getByTestId("settings-tags")).toBeVisible();

    await marks.say(page, ticket);
    await applyPreset(page, todo, PRESETS[0]);
    await page.waitForTimeout(400);
    await marks.say(page, stamp);
    await applyPreset(page, done, PRESETS[1]);
    await applyPreset(page, note, PRESETS[2]);

    await marks.say(page, star);
    const favorite = tagRow(page, todo).getByTestId("tags-row-favorite");
    await click(favorite, QUICK);
    await expect(favorite).toHaveAttribute("aria-pressed", "true");

    await click(page.getByTestId("settings-go-back"), QUICK);
    await expect(page.getByTestId("canvas")).toBeVisible();
    await expect(cardBody(page, titles[0])).toHaveClass(/\bsil-ticket\b/);
    await expect(cardBody(page, titles[5])).toHaveClass(/\bsil-note\b/);
    await marks.say(page, legend);
    const rows = page.getByTestId("board-legend").getByTestId("board-legend-row");
    await expect(rows).toHaveCount(3);
    // Point at a row: the cards of its tag stand out (the first card of each tag is checked).
    for (const [tag, card] of [[done, 2], [todo, 0]] as const) {
      await point(rows.filter({ hasText: tag }));
      await expect(cardNode(page, titles[card])).toHaveAttribute("data-highlight", "match");
      await page.waitForTimeout(800);
    }

    await marks.say(page, picker);
    await click(cardNode(page, untagged), QUICK);
    await expect(page.getByTestId("inspector")).toBeVisible();
    await click(page.getByTestId("add-tag-button"), QUICK);
    const list = page.getByTestId("tag-picker");
    await expect(list.getByTestId("tag-option").first()).toHaveAccessibleName(todo);
    await page.waitForTimeout(500);
    await click(list.getByRole("option", { name: todo, exact: true }), QUICK);
    await expect(page.getByTestId("inspector").getByTestId("card-tag").filter({ hasText: todo })).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await click(page.getByTestId("inspector-close"), QUICK);
    await expect(cardBody(page, untagged)).toHaveClass(/\bsil-ticket\b/);

    await marks.say(page, mine);
    await point(cardNode(page, untagged));
    await marks.end(page, 600);
  });
}
