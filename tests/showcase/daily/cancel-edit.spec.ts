// Daily use video S4.4 "Cancel really cancels": the person opens a client reply in the floating editor, adds an angry
// sentence, changes their mind, and Cancel with Undo changes puts back the text from the open of the editor. The
// person talks to a colleague next to them. One test for each language: the cards and the subtitles are in that
// language, the app stays in English.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, doubleClick, moveTo, point, type } from "../human";
import { film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** The title of the card that the person edits. */
  reply: string;
  /** The text that the person adds, then cancels. A new paragraph at the end of the card. */
  angry: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Clients",
      background: "notebook",
      cards: [
        "Invoice 2026-121\nSent on December 1.",
        "Call Fanja\nTalk about the mockup, Thursday 10 am.",
        // The last card: the board centers on it.
        "Reply to Rabe & Co\nHello,\nThank you for your message. The delivery is still planned for January 15.",
      ],
    },
    reply: "Reply to Rabe & Co",
    angry: "\nIf you had approved the mockup on time, we wouldn't be here!",
    lines: [
      "Look, Rabe & Co want to push the delivery back again.",
      "I'll answer them right now.",
      "Honestly, this gets on my nerves.",
      "Wait... No. I can't send that.",
      "I click Cancel, and I confirm.",
      "It's all back. My text from before, word for word.",
      "OK. I'll answer tomorrow morning, with a cool head.",
    ],
  },
  fr: {
    board: {
      name: "Clients",
      background: "notebook",
      cards: [
        "Facture 2026-121\nEnvoyée le 1er décembre.",
        "Appeler Fanja\nPoint sur la maquette, jeudi 10 h.",
        // The last card: the board centers on it.
        "Réponse à Rabe & Cie\nBonjour,\nMerci pour votre message. La livraison reste prévue le 15 janvier.",
      ],
    },
    reply: "Réponse à Rabe & Cie",
    angry: "\nSi vous aviez validé la maquette à temps, on n'en serait pas là !",
    lines: [
      "Regarde, Rabe & Cie veut encore décaler la livraison.",
      "Je leur réponds tout de suite.",
      "Franchement, ça m'énerve un peu.",
      "Attends... Non. Je ne peux pas envoyer ça.",
      "Je clique sur Cancel, et je confirme.",
      "Tout est revenu. Mon texte d'avant, mot pour mot.",
      "Bon. Je réponds demain matin, à tête reposée.",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`cancel-edit-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `cancel-edit-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    const reply = cardNode(page, script.reply);
    const angry = script.angry.trim();

    marks.start();
    const [look, answer, nerves, wait, cancel, back, tomorrow] = script.lines;
    await marks.say(page, look);
    await moveTo(page, 640, 420);
    await page.waitForTimeout(600);
    const at = await point(reply);
    await page.waitForTimeout(900);
    await marks.say(page, answer);
    // A double-click opens the card in the inspector, Pop out moves it to a floating editor (Cancel is there).
    await doubleClick(page, at.x, at.y);
    await expect(page.getByTestId("inspector").getByTestId("card-editor")).toBeVisible();
    await click(page.getByTestId("inspector-popout"));
    const floating = page.getByTestId("floating-editor");
    await expect(floating).toBeVisible();
    await expect(floating.getByTestId("floating-cancel")).toHaveCount(0);

    await click(floating.getByTestId("card-editor"));
    await page.keyboard.press("ControlOrMeta+End");
    await marks.say(page, nerves);
    await type(page, script.angry, 55);
    // Cancel shows once the save of the change is done (editor debounce: 400 ms).
    const cancelButton = floating.getByTestId("floating-cancel");
    await expect(cancelButton).toBeVisible();
    await expect(reply).toContainText(angry);
    await page.waitForTimeout(800);

    await marks.say(page, wait);
    await moveTo(page, at.x - 80, at.y + 120);
    await page.waitForTimeout(1400);
    await marks.say(page, cancel);
    await click(cancelButton);
    const dialog = page.getByTestId("floating-cancel-dialog");
    await expect(dialog).toContainText("Undo the changes of this edit?");
    await point(dialog.getByText("The card gets back the title and the text it had when this editor opened."));
    await page.waitForTimeout(1200);
    await click(dialog.getByTestId("floating-cancel-confirm"));
    await expect(floating).toBeHidden();
    await expect(reply).toBeVisible();
    await expect(reply).not.toContainText(angry);

    await marks.say(page, back);
    await point(reply);
    await page.waitForTimeout(1200);
    await marks.say(page, tomorrow);
    await moveTo(page, at.x + 200, at.y + 180);
    await marks.end(page, 900);
  });
}
