// Daily use video S6.2 "My data stays with me": an HR manager at the office, during an internet cut, writes the notes of an
// annual review, saves them and finds last year's review. The browser is really offline during the clip. The person
// talks to a colleague next to them. One test for each language: the cards and the subtitles are in that language.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, doubleClick, moveTo, point, type } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Script {
  boards: StageBoard[];
  offline: string;
  note: string;
  query: string;
  found: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    boards: [
      {
        name: "Annual reviews 2026",
        background: "notebook",
        cards: [
          "Review Soa\nStrengths: careful work, happy clients.\n2027 goal: train a junior.",
          "Review Hery\nGoals reached at 90 %.\nWants to go part time.",
          "Pay rise budget\n3 % of the payroll.",
        ],
      },
      {
        name: "HR archive",
        cards: [
          "Review Fanja 2025\nGoal: run the March trade show.\nPay rise: 2 %",
          "Sick leave Tiana\nBack on January 12.",
          "Year-end bonus dispute\nLetter received on November 4. Answer before the 30th.",
        ],
      },
    ],
    offline: "Offline",
    note: "Review Fanja 2026\nMarch trade show: a success.\nAsks for a project management course.\nProposed pay rise: 4 %",
    query: "Fanja",
    found: "Review Fanja 2025",
    lines: [
      "The internet is down again.",
      "Never mind, I'll prepare Fanja's review anyway.",
      "I take my notes, same as always.",
      "And it's saved. No internet needed.",
      "What about last year's review? Hang on.",
      "There it is. Everything's here, even offline.",
      "And nothing goes to a server: it all stays on my laptop.",
      "For HR notes, honestly, that's a relief.",
    ],
  },
  fr: {
    boards: [
      {
        name: "Entretiens annuels 2026",
        background: "notebook",
        cards: [
          "Entretien Soa\nPoints forts : rigueur, clients contents.\nObjectif 2027 : former un junior.",
          "Entretien Hery\nObjectifs atteints à 90 %.\nSouhaite passer à temps partiel.",
          "Enveloppe des augmentations\n3 % de la masse salariale.",
        ],
      },
      {
        name: "Archives RH",
        cards: [
          "Entretien Fanja 2025\nObjectif : gérer le salon de mars.\nAugmentation : 2 %",
          "Arrêt maladie Tiana\nRetour prévu le 12 janvier.",
          "Litige prime de fin d'année\nCourrier reçu le 4 novembre. Réponse avant le 30.",
        ],
      },
    ],
    offline: "Hors ligne",
    note: "Entretien Fanja 2026\nSalon de mars : réussi.\nDemande une formation en gestion de projet.\nAugmentation proposée : 4 %",
    query: "Fanja",
    found: "Entretien Fanja 2025",
    lines: [
      "Encore une coupure d'internet.",
      "Pas grave, je prépare quand même l'entretien de Fanja.",
      "Je prends mes notes, comme d'habitude.",
      "Et c'est enregistré. Sans internet.",
      "Et son entretien de l'an dernier ? Attends.",
      "Le voilà. Tout est là, même hors ligne.",
      "Et rien ne part sur un serveur : tout reste sur mon ordi.",
      "Pour des notes RH, franchement, ça me rassure.",
    ],
  },
};

/** A badge of the video at the top of the board: the network state of the browser (navigator.onLine), with its icon. */
async function showNetworkBadge(page: Page, offline: string): Promise<void> {
  await page.evaluate((label) => {
    const badge = document.createElement("div");
    badge.id = "__network";
    Object.assign(badge.style, {
      position: "fixed", left: "50%", top: "52px", transform: "translateX(-50%)", zIndex: "2147483000",
      display: "flex", alignItems: "center", gap: "8px", padding: "7px 14px", borderRadius: "999px",
      background: "#3a3d37", color: "#fffcf5", font: "500 14px system-ui, sans-serif", pointerEvents: "none",
    });
    // The wifi-off icon of lucide.
    badge.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/></svg><span></span>';
    const update = () => {
      badge.style.display = navigator.onLine ? "none" : "flex";
      badge.querySelector("span")!.textContent = label;
    };
    addEventListener("online", update);
    addEventListener("offline", update);
    update();
    document.body.append(badge);
  }, offline);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`offline-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `offline-${lang}`);
    await marks.splash(page);

    await stage(page, script.boards, script.boards[0].name);
    await page.context().setOffline(true);
    await showNetworkBadge(page, script.offline);
    await expect(page.locator("#__network")).toBeVisible();
    await page.waitForTimeout(500);

    marks.start();
    const [cut, prepareReview, notes, saved, lastYear, found, server, relief] = script.lines;
    await marks.say(page, cut);
    await moveTo(page, 760, 80);
    await page.waitForTimeout(1200);
    await marks.say(page, prepareReview);
    // The free place of the 2 x 2 grid: right of the third card, under the second one (the board centers its cards).
    const [second, third] = await Promise.all([1, 2].map((i) => cardNode(page, script.boards[0].cards[i].split("\n")[0]).boundingBox()));
    if (second === null || third === null) throw new Error("The cards of the start board are not visible");
    const free = { x: second.x + 40, y: third.y + 30 };
    await moveTo(page, free.x - 60, free.y + 40);
    await page.waitForTimeout(900);
    await doubleClick(page, free.x, free.y);
    await marks.say(page, notes);
    await type(page, script.note, 55);
    await page.waitForTimeout(900);
    await page.keyboard.press("Escape");
    await click(page.getByTestId("inspector-close"));
    await marks.say(page, saved);
    await point(page.getByTestId("save-state"));
    await page.waitForTimeout(1500);
    await marks.say(page, lastYear);
    await click(page.getByTestId("search-trigger"));
    await type(page, script.query, 170);
    await page.waitForTimeout(800);
    // The pointer reads this year's review, then clicks last year's.
    const results = page.getByTestId("palette-result");
    await point(results.filter({ hasNotText: script.found }).first());
    await page.waitForTimeout(1200);
    await click(results.filter({ hasText: script.found }), { pause: 300 });
    await expect(page.getByTestId("board-switcher")).toContainText(script.boards[1].name);
    await marks.say(page, found);
    await point(cardNode(page, script.found));
    await marks.say(page, server);
    await moveTo(page, 760, 80);
    await marks.say(page, relief);
    await marks.end(page, 800);
  });
}
