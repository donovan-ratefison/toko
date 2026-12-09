// Daily use video S3.1 "Urgent shows from 3 meters away": the person gives the urgent preset and a red color to the tag
// urgent in Settings > Tags, and the urgent cards stand out on the board. The person talks to a colleague next to them.
// One test for each language: the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The titles of the cards with the tag urgent. */
  urgent: string[];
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

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Office move",
      background: "blueprint",
      spots: GRID,
      cards: [
        "Moving company contract\nSign before Friday.",
        "Office plan\nWho sits where? Check with Tiana.",
        "Boxes\n40 boxes delivered on Monday.",
        "Internet in the new office\nNothing is set up. Call the provider.",
        "Keys\nGet three copies made.",
        "Welcome drinks\nCakes from Fanja, Thursday 4 pm.",
      ],
    },
    urgent: ["Moving company contract", "Internet in the new office"],
    lines: [
      "Look at my board. What's urgent here?",
      "There's a tiny \"urgent\" tag, but you have to look for it.",
      "OK, I'll give it a style. Settings, then Tags.",
      "I pick the \"urgent\" style, and some red.",
      "A red bar, a glow, an exclamation mark.",
      "And now, on the board...",
      "You can see it from the coffee machine.",
    ],
  },
  fr: {
    board: {
      name: "Déménagement des bureaux",
      background: "blueprint",
      spots: GRID,
      cards: [
        "Contrat du déménageur\nÀ signer avant vendredi.",
        "Plan des bureaux\nQui s'assoit où ? Voir avec Tiana.",
        "Cartons\n40 cartons livrés lundi.",
        "Internet des nouveaux locaux\nRien n'est installé. Appeler le fournisseur.",
        "Clés\nFaire trois doubles.",
        "Pot d'arrivée\nGâteaux chez Fanja, jeudi 16 h.",
      ],
    },
    urgent: ["Contrat du déménageur", "Internet des nouveaux locaux"],
    lines: [
      "Regarde mon board. Qu'est-ce qui est urgent, là ?",
      "Il y a un petit tag « urgent », mais il faut le chercher.",
      "Bon, je lui donne un style. Settings, puis Tags.",
      "Je prends le style « urgent », et du rouge.",
      "Une barre rouge, un halo, un point d'exclamation.",
      "Et maintenant, sur le board...",
      "Ça se voit depuis la machine à café.",
    ],
  },
};

const TAG = "urgent";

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

/** The card body: the tag style classes are on the first child of the card node (tests/e2e/tag-styles.spec.ts). */
const cardBody = (page: Page, title: string) => cardNode(page, title).locator(":scope > div:not(.react-flow__handle)");

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`urgent-tag-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `urgent-tag-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    for (const title of script.urgent) await tagCard(page, title, TAG);
    await calm(page);

    marks.start();
    const [look, tiny, style, pick, preview, board, coffee] = script.lines;
    const titles = script.board.cards.map((card) => card.split("\n")[0]);
    await marks.say(page, look);
    await moveTo(page, 640, 420);
    // The person reads the board and hesitates.
    for (const title of [titles[1], titles[4], titles[2]]) {
      await point(cardNode(page, title));
      await page.waitForTimeout(600);
    }
    await marks.say(page, tiny);
    await point(cardNode(page, script.urgent[0]).getByTestId("tag-chip"));
    await page.waitForTimeout(1500);

    await marks.say(page, style);
    await click(page.getByTestId("settings-button"));
    await expect(page.getByTestId("settings-page")).toBeVisible();
    await click(page.getByTestId("settings-tab-tags"));
    await expect(page.getByTestId("settings-tags")).toBeVisible();
    await click(page.getByTestId("tags-row").filter({ has: page.getByText(TAG, { exact: true }) }).getByTestId("tags-row-select"));
    await expect(page.getByTestId("tag-name-input")).toHaveValue(TAG);

    await marks.say(page, pick);
    await click(page.getByTestId("tag-style-preset"));
    const option = page.getByRole("option", { name: /^urgent/ });
    await option.scrollIntoViewIfNeeded();
    await click(option);
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await click(page.getByTestId("tag-color-rose"));
    await expect(page.getByTestId("tag-color-rose")).toHaveAttribute("aria-pressed", "true");

    await marks.say(page, preview);
    const near = await point(page.getByTestId("tag-style-editor").getByText("Near zoom", { exact: true }));
    await moveTo(page, near.x + 40, near.y + 70);
    await page.waitForTimeout(1500);

    await marks.say(page, board);
    await click(page.getByTestId("settings-go-back"));
    await expect(page.getByTestId("canvas")).toBeVisible();
    for (const title of script.urgent) {
      await expect(cardBody(page, title)).toHaveClass(/\bctr-rail\b/);
      await expect(cardBody(page, title)).toHaveClass(/\bmark-sticker\b/);
    }
    await page.waitForTimeout(800);
    await point(cardNode(page, script.urgent[1]));
    await page.waitForTimeout(900);
    await point(cardNode(page, script.urgent[0]));
    await marks.say(page, coffee);
    await moveTo(page, 1100, 700);
    await marks.end(page, 800);
  });
}
