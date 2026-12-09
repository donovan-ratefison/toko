// Daily use video S4.5 "The library of my templates": a sales person keeps email templates, answers to objections and
// checklists in Toko. A prospect finds the quote too expensive: the person opens the Library (Ctrl+L), searches
// "objection" and copies the answer about the price, for an email. The person talks to a colleague next to them. One
// test for each language: the cards and the subtitles are in that language, the app stays in English.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Script {
  boards: StageBoard[];
  /** The start board: the prospects of the month. */
  start: string;
  /** The card of the prospect who finds the quote too expensive. */
  prospect: string;
  query: string;
  found: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "My templates",
        background: "notebook",
        cards: [
          "Follow-up after a quote\nHello [Name],\nDid you have time to look at our quote? I'm happy to talk about it.\nHave a good day,",
          "Objection: it's too expensive\nI understand. Let's look at what you pay today: lost time counts too.\nWe can also start with one team only.",
          "Objection: no time right now\nNo problem. Shall I call you back in January? Tell me the date that suits you.",
          "New client checklist\n- Contract signed\n- Deposit received\n- Kickoff meeting\n- Shared access",
        ],
      },
      {
        name: "Prospects December",
        background: "blueprint",
        cards: [
          "Aina, Miora Design\nDemo on Thursday at 2 pm.",
          "Tiana\nCall back in January.",
          "Hery, Rabe & Co\nQuote sent on December 2. Finds it too expensive.",
        ],
      },
    ],
    start: "Prospects December",
    prospect: "Hery, Rabe & Co",
    query: "objection",
    found: "Objection: it's too expensive",
    lines: [
      "Hery, from Rabe & Co, thinks our quote is too expensive.",
      "No problem, I have an answer ready. Watch.",
      "All my templates are here: emails, objections, checklists.",
      "I search for \"objection\"...",
      "That one. The one about the price.",
      "I copy it, paste it in the email, change the name.",
      "Thirty seconds. I used to rewrite it every single time.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Mes modèles",
        background: "notebook",
        cards: [
          "Relance après devis\nBonjour [Prénom],\nAvez-vous pu regarder notre devis ? Je reste disponible pour en parler.\nBonne journée,",
          "Objection : c'est trop cher\nJe comprends. Regardons ce que vous payez aujourd'hui : le temps perdu compte aussi.\nNous pouvons aussi commencer par une seule équipe.",
          "Objection : pas le temps maintenant\nAucun souci. Je vous rappelle en janvier ? Dites-moi la date qui vous arrange.",
          "Checklist nouveau client\n- Contrat signé\n- Acompte reçu\n- Réunion de lancement\n- Accès partagés",
        ],
      },
      {
        name: "Prospection décembre",
        background: "blueprint",
        cards: [
          "Aina, Miora Design\nDémo jeudi à 14 h.",
          "Tiana\nRappeler en janvier.",
          "Hery, Rabe & Cie\nDevis envoyé le 2 décembre. Le trouve trop cher.",
        ],
      },
    ],
    start: "Prospection décembre",
    prospect: "Hery, Rabe & Cie",
    query: "objection",
    found: "Objection : c'est trop cher",
    lines: [
      "Hery, de Rabe & Cie, trouve notre devis trop cher.",
      "Pas grave, j'ai une réponse toute prête. Regarde.",
      "Tous mes modèles sont là : mails, objections, checklists.",
      "Je cherche « objection »...",
      "Celle-là. Celle sur le prix.",
      "Je copie, je colle dans le mail, je change le prénom.",
      "Trente secondes. Avant, je la réécrivais à chaque fois.",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`templates-library-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `templates-library-${lang}`);
    await marks.splash(page);

    await stage(page, script.boards, script.start);

    marks.start();
    const [prospect, ready, all, search, found, copy, thirty] = script.lines;
    await marks.say(page, prospect);
    await moveTo(page, 640, 420);
    await point(cardNode(page, script.prospect));
    await page.waitForTimeout(900);
    await marks.say(page, ready);
    await page.waitForTimeout(1200);
    await page.keyboard.press("ControlOrMeta+l");
    await expect(page.getByTestId("library-view")).toBeVisible();

    await marks.say(page, all);
    // The pointer reads two rows of the templates. The newest cards come first: the prospects, then the checklist
    // and the objection about time, near the top of the list.
    const rows = page.getByTestId("library-row");
    for (const card of [script.boards[0].cards[3], script.boards[0].cards[2]]) {
      await point(rows.filter({ hasText: card.split("\n")[0] }), { x: 260, y: 24 });
      await page.waitForTimeout(700);
    }
    await marks.say(page, search);
    await click(page.getByTestId("library-search"));
    await type(page, script.query, 170);
    const row = rows.filter({ hasText: script.found });
    await expect(row).toHaveCount(1);
    await page.waitForTimeout(900);

    await marks.say(page, found);
    await click(row, { offset: { x: 260, y: 24 } });
    const preview = page.getByTestId("library-preview");
    await expect(preview).toContainText(script.found);
    await point(preview.getByTestId("card-editor"));
    await page.waitForTimeout(1500);
    await marks.say(page, copy);
    await click(preview.getByTestId("copy-button"));
    await expect(page.getByText("Copied as Markdown")).toBeVisible();
    await page.waitForTimeout(900);
    await marks.say(page, thirty);
    await moveTo(page, 700, 520);
    await marks.end(page, 900);
  });
}
