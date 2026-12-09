// Daily use video S4.1 "Two minutes before the meeting": find a note in all the boards with the search. The person
// talks to a colleague next to them. One test for each language: the cards and the subtitles are in that language,
// the app stays in English.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { boardItem, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  boards: StageBoard[];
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
        background: "blueprint",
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
        background: "notebook",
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
      "Hang on, the trade show meeting starts in two minutes.",
      "They'll ask me for the budget. I wrote it down somewhere...",
      "No idea which project it's in. Never mind, watch.",
      "I just type \"budget\", and Toko looks everywhere.",
      "There it is. The booth, the printing, the travel.",
      "OK, I even have time for a coffee. Coming?",
    ],
  },
  fr: {
    boards: [
      {
        name: "Salon pro mars",
        background: "blueprint",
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
        background: "notebook",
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
      "Attends, la réunion du salon commence dans deux minutes.",
      "Ils vont me demander le budget. Je l'ai noté quelque part...",
      "Je ne sais plus dans quel projet. Pas grave, regarde.",
      "Je tape juste « budget », et Toko cherche partout.",
      "Voilà. Le stand, l'impression, les déplacements.",
      "Bon, j'ai même le temps de prendre un café. Tu viens ?",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`search-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `search-${lang}`);
    await marks.splash(page);

    await stage(page, script.boards, script.start);

    marks.start();
    const [meeting, budget, project, type_, found, coffee] = script.lines;
    await marks.say(page, meeting);
    await moveTo(page, 640, 420);
    await marks.say(page, budget);
    // The person hesitates over the boards of the sidebar.
    for (const board of script.boards) {
      await point(boardItem(page, board.name));
      await page.waitForTimeout(700);
    }
    await marks.say(page, project);
    await moveTo(page, 700, 300);
    await page.waitForTimeout(1200);
    await click(page.getByTestId("search-trigger"));
    await marks.say(page, type_);
    await type(page, script.query, 170);
    await page.waitForTimeout(700);
    // The pointer reads the results, then clicks the good one.
    const results = page.getByTestId("palette-result");
    await point(results.filter({ hasNotText: script.found }).first());
    await page.waitForTimeout(1200);
    await click(results.filter({ hasText: script.found }), { pause: 300 });
    await expect(page.getByTestId("board-switcher")).toContainText(script.boards[0].name);
    await marks.say(page, found);
    await point(cardNode(page, script.found));
    await marks.say(page, coffee);
    await marks.end(page, 800);
  });
}
