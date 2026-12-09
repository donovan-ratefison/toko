// Daily use video S6.4 "The weekly review made by a robot": on Friday, a freelancer runs the Weekly review robot of the
// dock. It reads the cards of the week and writes the review in a new card, with links to the cards it cites. The
// person talks to a colleague next to them. One test for each language: the cards and the subtitles are in that
// language, the app stays in English.
// Without a key, the robots answer with the mock of src/ai/mock.ts ("[mock] Weekly review answers..."), which means
// nothing to this audience. The video stores a key and answers the OpenRouter call of src/ai/openrouter.ts with
// page.route: the run, the request, the stream and the answer card are the real ones, only the model text is written
// here.
import type { Page } from "@playwright/test";
import { createCard, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { DAILY_FEATURES, calm, film, prepare, stage } from "./film";

const ROBOT = "Weekly review";
/** The robot "thinks" this time before the answer comes. */
const ANSWER_DELAY_MS = 2500;
/** Screen points of the cards: two rows, with free room between them at the center of the board, where the answer
 * card goes (findAnswerPosition in src/app/actions/robots.ts). */
const SPOTS = [
  { x: 300, y: 120 },
  { x: 620, y: 120 },
  { x: 940, y: 120 },
  { x: 300, y: 650 },
  { x: 620, y: 650 },
  { x: 940, y: 650 },
];

interface Script {
  board: string;
  cards: string[];
  /** Markdown of the model. @@Title@@ becomes a citation of the card with this title. */
  review: string;
  next: string;
  first: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: "Week 50",
    cards: [
      "Trade show budget\nTotal: 5,950 €. Approved on Tuesday.",
      "Trade show booth\nTwo roll-ups and a screen.",
      "Trade show hotel\nBook before January 15.",
      "Quote Miora Design\nSend it on Thursday.",
      "Follow up Rabe & Co\nNo answer to the quote of November 18.",
      "Invoice 2026-118\nPaid on December 8.",
    ],
    review: [
      "## This week",
      "A week around the March trade show. Two clients wait for an answer.",
      "",
      "## What you worked on",
      "- **Trade show** (3 cards): budget approved, booth and hotel in progress. See: @@Trade show budget@@, @@Trade show hotel@@.",
      "- **Clients** (3 cards): a quote to send, a follow-up, an invoice paid. See: @@Quote Miora Design@@, @@Invoice 2026-118@@.",
      "",
      "## Next",
      "1. **Send** @@Quote Miora Design@@: promised for Thursday.",
      "2. **Send** @@Follow up Rabe & Co@@: no answer for three weeks.",
      "3. **Decide** @@Trade show hotel@@: book before January 15.",
      "",
      "## One suggestion",
      "Keep one hour on Friday for the client follow-ups.",
    ].join("\n"),
    next: "Next",
    first: "Quote Miora Design",
    lines: [
      "OK, it's Friday. Time for the weekly review.",
      "This used to take me an hour. Look, down here.",
      "This robot reads all my cards from this week.",
      "I run it, and it writes the review in a card.",
      "What moved, what's stuck. It's all there.",
      "And for Monday: the Miora quote first.",
      "Right, I send it to Hery and I'm off for the weekend.",
    ],
  },
  fr: {
    board: "Semaine 50",
    cards: [
      "Budget du salon\nTotal : 5 950 €. Validé mardi.",
      "Stand du salon\nDeux kakémonos et un écran.",
      "Hôtel du salon\nRéserver avant le 15 janvier.",
      "Devis Miora Design\nÀ envoyer jeudi.",
      "Relance Rabe & Cie\nPas de réponse au devis du 18 novembre.",
      "Facture 2026-118\nPayée le 8 décembre.",
    ],
    review: [
      "## Cette semaine",
      "Une semaine autour du salon de mars. Deux clients attendent une réponse.",
      "",
      "## Sur quoi tu as travaillé",
      "- **Salon** (3 cartes) : budget validé, stand et hôtel en cours. Voir : @@Budget du salon@@, @@Hôtel du salon@@.",
      "- **Clients** (3 cartes) : un devis à envoyer, une relance, une facture payée. Voir : @@Devis Miora Design@@, @@Facture 2026-118@@.",
      "",
      "## Ensuite",
      "1. **Envoyer** @@Devis Miora Design@@ : promis pour jeudi.",
      "2. **Envoyer** @@Relance Rabe & Cie@@ : pas de réponse depuis trois semaines.",
      "3. **Décider** @@Hôtel du salon@@ : réserver avant le 15 janvier.",
      "",
      "## Une suggestion",
      "Garde une heure le vendredi pour les relances clients.",
    ].join("\n"),
    next: "Ensuite",
    first: "Devis Miora Design",
    lines: [
      "Bon, on est vendredi. Il faut faire le bilan de la semaine.",
      "Avant, ça me prenait une heure. Regarde, en bas.",
      "Ce robot lit toutes mes cartes de la semaine.",
      "Je le lance, et il écrit le bilan dans une carte.",
      "Ce qui a avancé, ce qui traîne. Tout est là.",
      "Et pour lundi : le devis de Miora d'abord.",
      "Bon, je l'envoie à Hery et je file en week-end.",
    ],
  },
};

/**
 * Answers the OpenRouter API as src/ai/openrouter.ts reads it: the chat completion streams as server-sent events, the
 * last chunk has the usage. The citations use the card ids of the library export in the prompt ("### [#id] Title").
 * The other calls (the model list of the AI tab) get an empty list.
 */
async function answerOpenRouter(page: Page, review: string): Promise<void> {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Title", "Access-Control-Allow-Methods": "GET, POST" };
  await page.route("https://openrouter.ai/api/v1/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (!request.url().endsWith("/chat/completions")) return route.fulfill({ headers: cors, json: { data: [] } });
    const { messages } = request.postDataJSON() as { messages: { role: string; content: string }[] };
    const prompt = messages.find((message) => message.role === "user")?.content ?? "";
    const ids = new Map([...prompt.matchAll(/^#{3,4} \[#([0-9a-f]+)\] (.*)$/gm)].map((found) => [found[2].trim(), found[1]]));
    const text = review.replace(/@@(.+?)@@/g, (_, title: string) => (ids.has(title) ? `[#${ids.get(title)}|${title}]` : title));
    await new Promise((resolve) => setTimeout(resolve, ANSWER_DELAY_MS));
    const chunks = [
      ...text.split(/(?<=\n)/).map((content) => ({ choices: [{ delta: { content } }] })),
      { choices: [], usage: { prompt_tokens: 2100, completion_tokens: 260, cost: 0.004 } },
    ];
    const body = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
    await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body });
  });
}

/** Stores an OpenRouter key in Settings > AI integration: the robots then call OpenRouter, not the mock. */
async function storeKey(page: Page): Promise<void> {
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-ai").click();
  await page.getByTestId("setting-ai-key").fill("sk-or-video");
  await page.getByTestId("setting-ai-key-save").click();
  await expect(page.getByText("Stored. The robots call OpenRouter.")).toBeVisible();
  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("canvas")).toBeVisible();
}

const dockButton = (page: Page) => page.getByTestId("robot-dock").getByRole("button", { name: new RegExp(`^Run ${ROBOT}(, library robot)?$`) });

test.beforeEach(async ({ page }) => {
  await prepare(page, { features: { ...DAILY_FEATURES, robots: true } });
});

for (const lang of ["en", "fr"] as const) {
  test(`weekly-robot-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `weekly-robot-${lang}`);
    await marks.splash(page);

    await answerOpenRouter(page, script.review);
    await stage(page, [{ name: script.board, background: "blueprint", cards: [] }], script.board);
    // The settings page first: back on the board, the view centers the last edited card.
    await storeKey(page);
    await page.getByTestId("dock-add").click();
    await page.locator("[data-testid^='shelf-item-']").filter({ hasText: ROBOT }).click();
    await page.keyboard.press("Escape");
    await expect(dockButton(page)).toBeVisible();
    // The cards last, with the editor closed each time: the inspector would cover the right column.
    for (const [i, text] of script.cards.entries()) {
      await createCard(page, text, SPOTS[i]);
      await calm(page);
    }

    marks.start();
    const [friday, hour, reads, run, moved, monday, weekend] = script.lines;
    await marks.say(page, friday);
    await moveTo(page, 760, 420);
    await page.waitForTimeout(700);
    for (const text of [script.cards[0], script.cards[3]]) {
      await point(page.getByTestId("card-node").filter({ hasText: text.split("\n")[0] }));
      await page.waitForTimeout(600);
    }
    await marks.say(page, hour);
    await point(dockButton(page));
    await page.waitForTimeout(900);

    // The run dialog shows the scope of the robot: the cards of the last 7 days.
    await marks.say(page, reads);
    await click(dockButton(page));
    await expect(page.getByTestId("robot-run-dialog")).toBeVisible();
    await expect(page.getByTestId("run-library-summary")).toBeVisible();
    await point(page.getByTestId("run-library-summary"));
    await page.waitForTimeout(1200);
    await marks.say(page, run);
    await expect(page.getByTestId("robot-run-run")).toBeEnabled();
    await click(page.getByTestId("robot-run-run"));
    await expect(page.getByTestId("robot-run-dialog")).toHaveCount(0);

    // The answer card opens expanded. A click on its top left corner opens it in the inspector.
    const answer = page.locator(".react-flow__node-card").filter({ hasText: /Weekly review: \d{4}-\d{2}-\d{2}/ });
    await expect(answer.getByTestId("card-expanded-body")).toContainText(script.first, { timeout: 15_000 });
    await click(answer.getByTestId("card-node"), { offset: { x: 10, y: 10 } });
    const editor = page.getByTestId("inspector").getByTestId("card-editor");
    await expect(editor.getByRole("heading", { name: script.next, exact: true })).toBeVisible();
    await marks.say(page, moved);
    await point(editor.getByRole("heading").first());
    await page.waitForTimeout(1500);

    // The citations are links to the cards.
    await marks.say(page, monday);
    const link = editor.getByRole("link", { name: script.first }).last();
    await expect(link).toBeVisible();
    await link.scrollIntoViewIfNeeded();
    await point(link);
    await page.waitForTimeout(1200);
    await marks.say(page, weekend);
    await moveTo(page, 760, 450);
    await marks.end(page, 1200);
  });
}
