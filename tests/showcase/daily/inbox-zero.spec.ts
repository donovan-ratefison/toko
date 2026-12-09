// Daily use video S5.4 "Inbox zero, the Toko way": the evening ritual. The Inbox (the board Default) holds the notes of
// the day. The person sends each card to its project (card menu, Move or copy, a board, Move) or archives it, until
// the Inbox is empty. The person talks to a colleague next to them. One test for each language: the cards and the
// subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, createCard, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { calm, film, prepare, setBoardBackground, stage, type StageBoard } from "./film";

interface Script {
  /** The projects. Their cards only show that the boards are real: the clip stays on the Inbox. */
  projects: StageBoard[];
  /** The notes of the day, in the Inbox. */
  inbox: string[];
  lines: string[];
}

const INBOX = "Default";

// A 2 x 2 grid of the Inbox notes, left of the inspector (it opens on each new card).
const GRID = [
  { x: 520, y: 220 },
  { x: 860, y: 220 },
  { x: 520, y: 480 },
  { x: 860, y: 480 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    projects: [
      { name: "Miora Design website", cards: ["Pages\nHome, offer, contact."] },
      { name: "Trade show March", cards: ["Hotel\nBook before January 15."] },
      { name: "Newsletter", cards: ["January issue\nSend on January 8."] },
    ],
    inbox: [
      "Miora Design quote\nAdd the mobile version: + 800 €.",
      "Trade show booth\nAsk for two printing quotes.",
      "Call the bank back\nDone, meeting on the 12th.",
      "Newsletter idea\nBehind the scenes of the trade show, in photos.",
    ],
    lines: [
      "OK, 6 pm. Before I leave, I empty my Inbox.",
      "All the stuff I jotted down today.",
      "The Miora Design quote goes straight to its project.",
      "The booth goes to the trade show project.",
      "The bank? Done. Archived.",
      "And the newsletter idea, where it belongs.",
      "Empty Inbox. I can go home with a clear head.",
    ],
  },
  fr: {
    projects: [
      { name: "Site Miora Design", cards: ["Pages\nAccueil, offre, contact."] },
      { name: "Salon pro mars", cards: ["Hôtel\nRéserver avant le 15 janvier."] },
      { name: "Newsletter", cards: ["Numéro de janvier\nEnvoi le 8 janvier."] },
    ],
    inbox: [
      "Devis Miora Design\nAjouter la version mobile : + 800 €.",
      "Stand du salon\nDemander deux devis d'impression.",
      "Rappeler la banque\nFait, rendez-vous le 12.",
      "Idée newsletter\nLes coulisses du salon, en photos.",
    ],
    lines: [
      "Bon, 18 h. Avant de partir, je vide mon Inbox.",
      "Tout ce que j'ai noté en vrac dans la journée.",
      "Le devis de Miora Design, direct dans son projet.",
      "Le stand, dans le projet du salon.",
      "La banque, c'est réglé. Archivé.",
      "Et l'idée de newsletter, à sa place.",
      "Inbox vide. Je rentre l'esprit tranquille.",
    ],
  },
};

const title = (text: string) => text.split("\n")[0];

/** Opens the card menu with a right-click on the card. */
async function openMenu(page: Page, text: string): Promise<void> {
  await click(cardNode(page, title(text)), { button: "right" });
  await expect(page.getByTestId("card-menu")).toBeVisible();
}

/** Card menu, Move or copy, the board, then Move in the Move or copy? dialog. */
async function moveToBoard(page: Page, text: string, board: string): Promise<void> {
  await openMenu(page, text);
  const trigger = page.getByTestId("menu-move");
  await click(trigger);
  const item = page.getByTestId("menu-move-board-item").filter({ hasText: board });
  await expect(item).toBeVisible();
  // First a straight move into the submenu, on the line of its trigger: a curved move could open another item.
  const [from, to] = await Promise.all([trigger.boundingBox(), item.boundingBox()]);
  if (from === null || to === null) throw new Error("The Move or copy submenu is not visible");
  await moveTo(page, to.x + 30, from.y + from.height / 2);
  await click(item);
  const dialog = page.getByTestId("move-copy-dialog");
  await expect(dialog).toContainText(`${title(text)} to ${board}.`);
  await click(dialog.getByTestId("move-copy-move"));
  await expect(dialog).toBeHidden();
  await expect(cardNode(page, title(text))).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`inbox-zero-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `inbox-zero-${lang}`);
    await marks.splash(page);

    await stage(page, script.projects, INBOX);
    // Notes of the day, in no order: a board for ideas.
    await setBoardBackground(page, "dots");
    for (const [i, text] of script.inbox.entries()) await createCard(page, text, GRID[i]);
    await calm(page);
    await expect(page.getByTestId("card-node")).toHaveCount(script.inbox.length);

    marks.start();
    const [evening, jotted, quote, booth, bank, idea, empty] = script.lines;
    const [miora, show, news] = script.projects.map((project) => project.name);
    const [quoteCard, boothCard, bankCard, ideaCard] = script.inbox;
    await marks.say(page, evening);
    await moveTo(page, 700, 120);
    await page.waitForTimeout(900);
    await marks.say(page, jotted);
    for (const text of script.inbox) {
      await point(cardNode(page, title(text)));
      await page.waitForTimeout(500);
    }

    await marks.say(page, quote);
    await moveToBoard(page, quoteCard, miora);
    await marks.say(page, booth);
    await moveToBoard(page, boothCard, show);

    await marks.say(page, bank);
    await openMenu(page, bankCard);
    await click(page.getByTestId("menu-archive"));
    await expect(page.getByText("Card archived")).toBeVisible();
    await expect(cardNode(page, title(bankCard))).toHaveCount(0);

    await marks.say(page, idea);
    await moveToBoard(page, ideaCard, news);
    await expect(page.getByTestId("card-node")).toHaveCount(0);

    await marks.say(page, empty);
    await moveTo(page, 760, 400);
    await page.waitForTimeout(800);
    await point(page.getByTestId("board-switcher"));
    await marks.end(page, 1000);
  });
}
