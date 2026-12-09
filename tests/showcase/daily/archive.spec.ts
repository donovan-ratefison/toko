// Daily use video S3.3 "Done, but not lost": the person archives the finished cards of a board, then the search finds an
// archived card again with Show archived. The person talks to a colleague next to them. One test for each language:
// the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The tag of the finished cards. It gets the done preset (a stamp with a check) off camera. */
  done: string;
  query: string;
  found: string;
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

// The finished cards: the top row and the bottom right. The first click opens the inspector: the first two cards
// are in the two left columns, so they stay in view. The next Shift+click closes the inspector.
const FINISHED = [0, 1, 2, 4];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "December newsletter",
      background: "notebook",
      spots: GRID,
      cards: [
        "Topic of the month\nYear-end gifts for the clients.",
        "Subscriber list\nCleaned up: 1,240 addresses.",
        "Year-end logo\nApproved by Hery.",
        "Main text\nFinish it before Wednesday.",
        "Photos\nPicked with Tiana.",
        "Sending\nThursday at 9 am.",
      ],
    },
    done: "done",
    query: "logo",
    found: "Year-end logo",
    lines: [
      "Look at my newsletter board. What a mess.",
      "Half of it is done. I don't need it here anymore.",
      "I pick the finished cards...",
      "...and I archive them. The board can breathe.",
      "But what if Hery asks for the logo again? Hang on.",
      "I tick \"Show archived\", and there it is.",
      "Put away, not lost. Like my keys, only better.",
    ],
  },
  fr: {
    board: {
      name: "Newsletter de décembre",
      background: "notebook",
      spots: GRID,
      cards: [
        "Sujet du mois\nLes cadeaux de fin d'année pour les clients.",
        "Liste des abonnés\nNettoyée : 1 240 adresses.",
        "Logo de fin d'année\nValidé par Hery.",
        "Texte principal\nÀ finir avant mercredi.",
        "Photos\nChoisies avec Tiana.",
        "Envoi\nJeudi à 9 h.",
      ],
    },
    done: "fait",
    query: "logo",
    found: "Logo de fin d'année",
    lines: [
      "Regarde mon board de la newsletter. Quel fouillis.",
      "La moitié est déjà faite. Je n'en ai plus besoin ici.",
      "Je prends les cartes terminées...",
      "...et je les archive. Le board respire.",
      "Mais si Hery me redemande le logo ? Attends.",
      "Je coche « Show archived », et le voilà.",
      "Rangé, mais pas perdu. Comme mes clés, en mieux.",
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

/** Gives the tag a preset and a color in Settings > Tags, then goes back to the board (off camera). */
async function styleTag(page: Page, tag: string, preset: string, color: string): Promise<void> {
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-tags").click();
  await page.getByTestId("tags-row").filter({ has: page.getByText(tag, { exact: true }) }).getByTestId("tags-row-select").click();
  await expect(page.getByTestId("tag-name-input")).toHaveValue(tag);
  await page.getByTestId("tag-style-preset").click();
  await page.getByRole("option", { name: new RegExp(`^${preset}`) }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.getByTestId(`tag-color-${color}`).click();
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`archive-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `archive-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    const titles = script.board.cards.map((card) => card.split("\n")[0]);
    const finished = FINISHED.map((i) => titles[i]);
    for (const title of finished) await tagCard(page, title, script.done);
    await calm(page);
    await styleTag(page, script.done, "done", "emerald");
    await calm(page);

    marks.start();
    const [mess, half, pick, archive, logo, show, keys] = script.lines;
    await marks.say(page, mess);
    await moveTo(page, 640, 420);
    await page.waitForTimeout(800);
    await marks.say(page, half);
    for (const title of [finished[0], finished[2], finished[3]]) {
      await point(cardNode(page, title));
      await page.waitForTimeout(600);
    }

    await marks.say(page, pick);
    await click(cardNode(page, finished[0]));
    await page.keyboard.down("Shift");
    await click(cardNode(page, finished[1]));
    await expect(page.getByTestId("inspector")).toHaveCount(0);
    for (const title of finished.slice(2)) await click(cardNode(page, title));
    await page.keyboard.up("Shift");

    await marks.say(page, archive);
    await click(cardNode(page, finished[3]), { button: "right" });
    await expect(page.getByTestId("card-menu")).toBeVisible();
    await click(page.getByTestId("menu-archive"));
    await expect(page.getByText(`${finished.length} cards archived`)).toBeVisible();
    await expect(page.getByTestId("card-node")).toHaveCount(titles.length - finished.length);
    await moveTo(page, 700, 330);
    await page.waitForTimeout(1500);

    await marks.say(page, logo);
    await click(page.getByTestId("search-trigger"));
    await expect(page.getByTestId("command-palette")).toBeVisible();
    await type(page, script.query, 170);
    const results = page.getByTestId("palette-result");
    // The search leaves the archived cards out at first.
    await page.waitForTimeout(900);
    await expect(results.filter({ hasText: script.found })).toHaveCount(0);

    await marks.say(page, show);
    const archived = page.getByRole("checkbox", { name: "Show archived cards in the results" });
    await click(archived);
    await expect(archived).toBeChecked();
    const found = results.filter({ hasText: script.found });
    await expect(found).toHaveCount(1);
    await point(found);
    await page.waitForTimeout(900);
    await click(found, { pause: 300 });
    await expect(page.getByTestId("inspector")).toContainText(script.found);

    await marks.say(page, keys);
    await point(page.getByTestId("inspector"), { x: 200, y: 260 });
    await marks.end(page, 900);
  });
}
