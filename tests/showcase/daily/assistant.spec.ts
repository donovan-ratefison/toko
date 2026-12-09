// Daily use video S6.3 "The assistant that works while I do something else": a salesperson sends a card to an AI
// assistant (a direct agent), writes another card while it works, and the reply comes back as a linked card with its
// statistics. Browser build: the direct agent is the fake claude program of src/herdr/fake-direct.ts, with the reply of
// the story (setReply, as tests/showcase/showcase.spec.ts). The person talks to a colleague next to them. One test for
// each language: the cards and the subtitles are in that language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { herdrFake, hostGroup, openHerdrMode, stackNode } from "../../e2e/herdr-helpers";
import { click, doubleClick, moveTo, point, type } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

const DIRECT = "direct:@local";
const AGENT = "AI assistant";
/** The run takes this time: the person writes another card meanwhile. */
const REPLY_DELAY_MS = 12_000;

interface Script {
  board: StageBoard;
  request: string;
  note: string;
  reply: string;
  replyTitle: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "December sales",
      background: "notebook",
      // The request card is the last one: the board opens centered on it, with free room at its right for the reply.
      spots: [{ x: 480, y: 200 }, { x: 480, y: 480 }, { x: 840, y: 200 }],
      cards: [
        "March trade show\nBook the booth before January 15.",
        "Invoice 2026-118\nSent on December 2. Due on January 2.",
        "Follow up Rabe & Co\nWrite a polite follow-up email. Quote sent on November 18, no answer. We can deliver in January if needed.",
      ],
    },
    request: "Follow up Rabe & Co",
    note: "Call from Hery\n20 more business cards for Friday.",
    reply: [
      "# Email to Rabe & Co",
      "",
      "Subject: our quote of November 18",
      "",
      "Hello,",
      "",
      "I am getting back to you about our quote of November 18. Did you have time to look at it?",
      "",
      "If the delivery date is a problem, we can deliver in January.",
      "",
      "I am free this week to talk about it.",
      "",
      "Best regards,",
      "Soa",
    ].join("\n"),
    replyTitle: "Email to Rabe & Co",
    lines: [
      "OK, I need to chase Rabe & Co about their quote.",
      "No time to write that email. Watch.",
      "I send the card to my AI assistant, and I move on.",
      "Meanwhile, I note Hery's call.",
      "Oh, the email's back. Linked to my request.",
      "It took 38 seconds. It says so right there.",
      "I read it, and I send it. My coffee's still hot.",
    ],
  },
  fr: {
    board: {
      name: "Ventes décembre",
      background: "notebook",
      spots: [{ x: 480, y: 200 }, { x: 480, y: 480 }, { x: 840, y: 200 }],
      cards: [
        "Salon de mars\nRéserver le stand avant le 15 janvier.",
        "Facture 2026-118\nEnvoyée le 2 décembre. Échéance le 2 janvier.",
        "Relance Rabe & Cie\nPrépare un mail de relance poli. Devis envoyé le 18 novembre, pas de réponse. On peut livrer en janvier si besoin.",
      ],
    },
    request: "Relance Rabe & Cie",
    note: "Appel de Hery\n20 cartes de visite en plus pour vendredi.",
    reply: [
      "# Mail pour Rabe & Cie",
      "",
      "Objet : notre devis du 18 novembre",
      "",
      "Bonjour,",
      "",
      "Je reviens vers vous au sujet de notre devis du 18 novembre. Avez-vous eu le temps de le regarder ?",
      "",
      "Si la date de livraison vous gêne, nous pouvons livrer en janvier.",
      "",
      "Je reste disponible cette semaine pour en parler.",
      "",
      "Bien cordialement,",
      "Soa",
    ].join("\n"),
    replyTitle: "Mail pour Rabe & Cie",
    lines: [
      "Bon, il faut relancer Rabe & Cie pour leur devis.",
      "Pas le temps d'écrire le mail. Regarde.",
      "J'envoie la carte à mon assistant IA, et je continue.",
      "Pendant ce temps, je note l'appel de Hery.",
      "Tiens, le mail est déjà là. Relié à ma demande.",
      "Ça a pris 38 secondes. C'est écrit juste là.",
      "Je relis, et j'envoie. Mon café est encore chaud.",
    ],
  },
};

/** Adds the direct claude agent of the story in the Agents tab, then shows the boards again. */
async function addAssistant(page: Page): Promise<void> {
  await openHerdrMode(page);
  await page.getByTestId(`herdr-host-toggle-${DIRECT}`).hover();
  await hostGroup(page, DIRECT).getByTestId("herdr-add").click();
  await page.getByTestId("new-agent-command").fill("claude");
  await page.getByTestId("new-agent-folder").fill("/home/soa/Documents");
  await page.getByTestId("new-agent-name").fill(AGENT);
  await page.getByTestId("new-agent-start").click();
  await expect(hostGroup(page, DIRECT).getByTestId("herdr-pane-row")).toHaveCount(1);
  await page.getByTestId("sidebar-mode-boards").click();
}

/** The next runs of the fake claude program give this reply after delayMs. An empty model: the statistics show no
 * model name. No tool use: an office task. */
async function setReply(page: Page, text: string, delayMs: number): Promise<void> {
  await herdrFake(page, "setReplyDelay", delayMs);
  await page.evaluate((script) => {
    (window as unknown as { __tokoHerdrFake: { direct: { setReply(script: unknown): void } } }).__tokoHerdrFake.direct.setReply(script);
  }, { text, model: "", tools: [] });
}

test.beforeEach(async ({ page }) => {
  await prepare(page, { herdr: { enabled: false, direct: { enabled: true }, hc: { enabled: false } } });
});

for (const lang of ["en", "fr"] as const) {
  test(`assistant-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `assistant-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    await addAssistant(page);
    await setReply(page, script.reply, REPLY_DELAY_MS);
    await calm(page);

    marks.start();
    const [chase, noTime, send, meanwhile, back, took, coffee] = script.lines;
    const request = cardNode(page, script.request);
    await marks.say(page, chase);
    await moveTo(page, 700, 320);
    await page.waitForTimeout(800);
    await point(request);
    await page.waitForTimeout(1000);

    // The card menu opens the send dialog on the only agent.
    await marks.say(page, noTime);
    await click(request, { button: "right" });
    await click(page.getByTestId("menu-send-to-agent"));
    const dialog = page.getByTestId("herdr-send-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("herdr-send-target")).toContainText(AGENT);
    await point(page.getByTestId("herdr-send-target"));
    await marks.say(page, send);
    await page.waitForTimeout(600);
    await click(page.getByTestId("herdr-send-confirm"));
    await expect(dialog).toBeHidden();
    const sendStrip = request.getByTestId("card-send-strip");
    await expect(sendStrip).toBeVisible();
    await point(sendStrip);
    await page.waitForTimeout(900);

    // The free place under the request card, on the row of the invoice card.
    await marks.say(page, meanwhile);
    const [requestBox, invoiceBox] = await Promise.all([request.boundingBox(), cardNode(page, script.board.cards[1].split("\n")[0]).boundingBox()]);
    if (requestBox === null || invoiceBox === null) throw new Error("The cards of the board are not visible");
    await doubleClick(page, requestBox.x + requestBox.width / 2, invoiceBox.y + 20);
    await expect(page.getByTestId("inspector").getByTestId("card-editor")).toBeFocused();
    await type(page, script.note, 55);
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await click(page.getByTestId("inspector-close"));

    // The reply card folds the request and its reply into a stack. Expand shows the arrow between them.
    const stack = stackNode(page, script.request);
    const reply = cardNode(page, script.replyTitle);
    await expect(stack).toBeVisible({ timeout: 30_000 });
    await expect(reply).toBeVisible();
    await marks.say(page, back);
    await point(reply);
    await page.waitForTimeout(800);
    await click(stack);
    await click(page.getByTestId("stack-expand"));
    await expect(stack).toHaveCount(0);
    await expect(page.getByTestId("link-label")).toHaveText("reply");
    await point(page.getByTestId("link-label"));
    await page.waitForTimeout(600);

    await marks.say(page, took);
    const stats = reply.getByTestId("card-reply-stats");
    await expect(stats).toContainText("38 s");
    await point(stats);
    await page.waitForTimeout(1200);

    // One click opens the reply in the inspector: the whole email shows.
    await marks.say(page, coffee);
    await click(reply);
    const inspector = page.getByTestId("inspector");
    await expect(inspector).toBeVisible();
    await expect(inspector.getByTestId("card-editor")).toContainText(script.reply.split("\n")[2]);
    await point(inspector.getByTestId("card-editor"));
    await marks.end(page, 1500);
  });
}
