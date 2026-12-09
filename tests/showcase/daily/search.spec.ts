// Daily use video S4.1 "Monday, 8:58": find a note in all the boards with the search. One test for each language:
// the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, createCard, expect, gotoApp, test } from "../../e2e/fixtures";
import { addPointer, click, moveTo, point, type } from "../human";
import { film } from "./film";

interface Script {
  boards: { name: string; cards: string[] }[];
  start: string;
  query: string;
  found: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Trade show March",
        cards: [
          "Trade show budget\nBooth: 4,200 €\nPrinting: 650 €\nTravel: 1,100 €\nTotal: 5,950 €",
          "Booth design\nTwo roll-ups, one screen, the demo on a loop.",
          "Who comes?\nAina, Tiana and me.",
          "Hotel\nBook before January 15.",
        ],
      },
      {
        name: "Team",
        cards: [
          "Training budget 2027\nTwo courses, 3,000 € in all.",
          "Holidays\nAina is off from December 22 to January 5.",
          "Onboarding of Tiana\nLaptop, accounts, first week plan.",
        ],
      },
      {
        name: "Client follow-up",
        cards: [
          "Call Rabe & Co back\nAsk about the signed quote.",
          "Invoice 2026-118\nSent on December 2. Due on January 2.",
          "Meeting notes, December 3\nThey want the delivery before the holidays.",
          "New quote for Miora Design\nSend it on Thursday.",
        ],
      },
    ],
    start: "Client follow-up",
    query: "budget",
    found: "Trade show budget",
    lines: [
      "Monday, 8:58. The meeting starts at 9.",
      "Where did I write down the trade show budget?",
      "No need to remember. I just type it.",
      "Toko searches all my projects at once.",
      "Found it. In the right project, next to my notes.",
      "8:59. I even have time for a coffee.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Salon pro mars",
        cards: [
          "Budget du salon\nStand : 4 200 €\nImpression : 650 €\nDéplacements : 1 100 €\nTotal : 5 950 €",
          "Design du stand\nDeux kakémonos, un écran, la démo en boucle.",
          "Qui vient ?\nAina, Tiana et moi.",
          "Hôtel\nRéserver avant le 15 janvier.",
        ],
      },
      {
        name: "Équipe",
        cards: [
          "Budget formation 2027\nDeux formations, 3 000 € au total.",
          "Congés\nAina est absente du 22 décembre au 5 janvier.",
          "Arrivée de Tiana\nOrdinateur, comptes, programme de la première semaine.",
        ],
      },
      {
        name: "Suivi clients",
        cards: [
          "Rappeler Rabe & Cie\nDemander le devis signé.",
          "Facture 2026-118\nEnvoyée le 2 décembre. Échéance le 2 janvier.",
          "Notes de réunion, 3 décembre\nIls veulent la livraison avant les fêtes.",
          "Nouveau devis pour Miora Design\nÀ envoyer jeudi.",
        ],
      },
    ],
    start: "Suivi clients",
    query: "budget",
    found: "Budget du salon",
    lines: [
      "Lundi, 8 h 58. Réunion à 9 h.",
      "Où est-ce que j'ai noté le budget du salon ?",
      "Pas besoin de m'en souvenir. Je le tape.",
      "Toko cherche dans tous mes projets à la fois.",
      "Trouvé. Sur le bon projet, avec mes notes autour.",
      "8 h 59. J'ai même le temps pour un café.",
    ],
  },
};

// Points of the double-clicks that create the cards: a 2 x 2 grid near the center of the board.
const SPOTS = [
  { x: 520, y: 220 },
  { x: 880, y: 220 },
  { x: 520, y: 470 },
  { x: 880, y: 470 },
];

const boardItem = (page: Page, name: string) => page.locator("div[data-board-id]").filter({ hasText: name }).getByTestId("board-item");

/** Deletes a board of the starting data and its cards, so the sidebar shows only the boards and tags of the story. */
async function deleteBoard(page: Page, name: string): Promise<void> {
  const wrapper = page.locator("div[data-board-id]").filter({ hasText: name });
  await wrapper.getByTestId("board-item").hover();
  await wrapper.getByTestId("board-actions").click();
  await page.getByTestId("board-delete").click();
  await page.getByTestId("board-delete-with-cards").click();
  await page.getByTestId("board-delete-confirm").click();
  await expect(wrapper).toHaveCount(0);
}

async function deleteTag(page: Page, name: string): Promise<void> {
  const wrapper = page.locator("div[data-tag-id]").filter({ hasText: name });
  await wrapper.hover();
  await wrapper.getByTestId("tag-actions").click();
  await page.getByTestId("tag-delete").click();
  await expect(wrapper).toHaveCount(0);
}

async function calm(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  const close = page.getByTestId("inspector-close");
  if (await close.isVisible()) await close.click();
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 400 } });
  await page.mouse.move(1100, 700);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(600);
}

test.beforeEach(async ({ page }) => {
  await addPointer(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`search-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `search-${lang}`);
    await marks.splash(page);

    await gotoApp(page);
    for (const board of script.boards) {
      await page.getByTestId("new-board-button").click();
      await page.getByTestId("new-board-input").fill(board.name);
      await page.getByTestId("create-board").click();
      await expect(page.getByTestId("board-switcher")).toContainText(board.name);
      for (const [i, text] of board.cards.entries()) await createCard(page, text, SPOTS[i]);
      await calm(page);
    }
    await deleteBoard(page, "Prompt templates");
    for (const tag of ["prompt-footer", "prompt-header"]) await deleteTag(page, tag);
    await boardItem(page, script.start).click();
    await expect(page.getByTestId("board-switcher")).toContainText(script.start);
    await calm(page);

    marks.start();
    const [monday, where, type_, searches, found, coffee] = script.lines;
    await marks.say(page, monday, 1200);
    await moveTo(page, 640, 420);
    await page.waitForTimeout(1300);
    await marks.say(page, where, 300);
    // The person hesitates over the boards of the sidebar.
    for (const board of script.boards) {
      await point(boardItem(page, board.name));
      await page.waitForTimeout(650);
    }
    await page.waitForTimeout(500);
    await marks.say(page, type_, 600);
    await click(page.getByTestId("search-trigger"));
    await type(page, script.query, 160);
    await page.waitForTimeout(500);
    await marks.say(page, searches, 1800);
    // The pointer reads the results, then clicks the good one.
    const results = page.getByTestId("palette-result");
    await point(results.filter({ hasNotText: script.found }).first());
    await page.waitForTimeout(1000);
    await click(results.filter({ hasText: script.found }), { pause: 300 });
    await expect(page.getByTestId("board-switcher")).toContainText(script.boards[0].name);
    await marks.say(page, found, 600);
    await point(cardNode(page, script.found));
    await page.waitForTimeout(2200);
    await marks.say(page, coffee, 3000);
    marks.end();
  });
}
