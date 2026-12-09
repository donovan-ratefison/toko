// Daily use video S6.1 "All in one place": one board holds what usually sits in five apps. A note, a checklist, a link
// with a clear name, a pasted sketch and a reminder. The person ticks a task, pastes the sketch and sets the reminder.
// The person talks to a colleague next to them. One test for each language: the cards and the subtitles are in that
// language, the app stays in English.
import type { Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, point } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  note: string;
  checklist: string;
  task: string;
  link: { title: string; label: string };
  sketch: string;
  call: string;
  /** The words of the sketch: logo, menu, welcome text, button. */
  words: [string, string, string, string];
  lines: string[];
}

// Three cards on the top row, two below. The last card is the board center when the board opens.
const SPOTS = [
  { x: 340, y: 180 },
  { x: 660, y: 180 },
  { x: 980, y: 180 },
  { x: 340, y: 460 },
  { x: 660, y: 460 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "New agency website",
      background: "dots",
      spots: SPOTS,
      cards: [
        "Meeting with Hery\nA simple site. Three pages. Online before March.",
        "Before the launch\n[ ] Home page texts\nTeam photos\nLegal notice",
        "Model site\nThe site that Hery likes",
        "Home page sketch\nSent by Hery.",
        "Call the designer\nAbout the logo and the colors.",
      ],
    },
    note: "Meeting with Hery",
    checklist: "Before the launch",
    task: "Home page texts",
    link: { title: "Model site", label: "The site that Hery likes" },
    sketch: "Home page sketch",
    call: "Call the designer",
    words: ["Logo", "Menu", "Welcome", "Contact us"],
    lines: [
      "Look, the whole new website project is right here.",
      "My meeting notes. And the checklist: I tick this one.",
      "The link to the model site, with a clear name.",
      "Hery's sketch? I paste it into its card.",
      "And a reminder to call the designer tomorrow.",
      "It used to be five apps. Now it's one board.",
      "The only thing I still lose is my glasses.",
    ],
  },
  fr: {
    board: {
      name: "Nouveau site de l'agence",
      background: "dots",
      spots: SPOTS,
      cards: [
        "Réunion avec Hery\nUn site simple. Trois pages. En ligne avant mars.",
        "Avant le lancement\n[ ] Textes de l'accueil\nPhotos de l'équipe\nMentions légales",
        "Site modèle\nLe site que Hery aime bien",
        "Croquis de l'accueil\nEnvoyé par Hery.",
        "Appeler le graphiste\nPour le logo et les couleurs.",
      ],
    },
    note: "Réunion avec Hery",
    checklist: "Avant le lancement",
    task: "Textes de l'accueil",
    link: { title: "Site modèle", label: "Le site que Hery aime bien" },
    sketch: "Croquis de l'accueil",
    call: "Appeler le graphiste",
    words: ["Logo", "Menu", "Bienvenue", "Nous écrire"],
    lines: [
      "Regarde, tout le projet du nouveau site est là.",
      "Mes notes de réunion. Et la checklist : je coche.",
      "Le lien du site modèle, avec un nom clair.",
      "Le croquis de Hery ? Je le colle dans sa carte.",
      "Et un rappel pour appeler le graphiste demain.",
      "Avant, c'était cinq outils. Maintenant, un seul board.",
      "Le seul truc que je perds encore, c'est mes lunettes.",
    ],
  },
};

/** Off camera: links the second line of the card to a web page with the Link button, then expands the card so the
 * board shows the link under its name (the preview of a card shows the Markdown, not the link). */
async function makeLinkCard(page: Page, link: Script["link"]): Promise<void> {
  await cardNode(page, link.title).click();
  const editor = page.getByTestId("inspector").getByTestId("card-editor");
  await editor.getByText(link.label, { exact: true }).click({ clickCount: 3 });
  await page.getByTestId("format-link").click();
  await page.getByLabel("Paste a link").fill("https://www.example.com");
  await page.keyboard.press("Enter");
  await expect(editor.getByRole("link", { name: link.label })).toHaveAttribute("href", "https://www.example.com");
  await page.waitForTimeout(700);
  await calm(page);
  const card = cardNode(page, link.title);
  await card.hover();
  await card.getByTestId("card-expand").click();
  await expect(card.getByTestId("card-expanded-body").getByRole("link", { name: link.label })).toBeVisible();
  await calm(page);
}

/**
 * Pastes a wireframe of the home page, as a screenshot tool puts it on the clipboard: a PNG file, no text. A paste with
 * one selected card adds the image to this card (src/features/canvas/use-canvas-events.ts).
 */
async function pasteSketch(page: Page, words: Script["words"]): Promise<void> {
  await page.evaluate(async ([logo, menu, welcome, button]) => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 300;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#fffdf6";
    pen.fillRect(0, 0, 720, 300);
    pen.strokeStyle = "#3a3d37";
    pen.fillStyle = "#3a3d37";
    pen.lineWidth = 4;
    // The page, the top bar, the welcome block with its button, and three columns.
    pen.strokeRect(10, 10, 700, 280);
    pen.strokeRect(10, 10, 700, 50);
    pen.strokeRect(40, 80, 640, 110);
    pen.strokeRect(470, 140, 180, 36);
    for (const x of [40, 260, 480]) pen.strokeRect(x, 210, 200, 60);
    pen.font = "bold 26px sans-serif";
    pen.fillText(logo, 30, 45);
    pen.fillText(menu, 600, 45);
    pen.font = "bold 34px sans-serif";
    pen.fillText(welcome, 70, 130);
    pen.font = "bold 20px sans-serif";
    pen.fillText(button, 490, 165);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((png) => resolve(png!), "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "sketch.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, words);
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`one-place-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `one-place-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    await makeLinkCard(page, script.link);
    // "[ ] " typed at the start of a line makes a task list: the board shows the tasks with a box.
    await expect(cardNode(page, script.checklist)).toContainText(`☐ ${script.task}`);

    marks.start();
    const [project, checklist, link, sketch, reminder, fiveApps, glasses] = script.lines;
    const inspector = page.getByTestId("inspector");
    await marks.say(page, project);
    await moveTo(page, 760, 470);
    await page.waitForTimeout(1500);

    await marks.say(page, checklist);
    await point(cardNode(page, script.note));
    await page.waitForTimeout(1000);
    // One click opens the card in the inspector, where the boxes can be ticked.
    await click(cardNode(page, script.checklist));
    const task = inspector.getByTestId("card-editor").locator('ul[data-type="taskList"] li').filter({ hasText: script.task });
    await expect(task).toHaveAttribute("data-checked", "false");
    await click(task.locator('input[type="checkbox"]'));
    await expect(task).toHaveAttribute("data-checked", "true");
    await page.waitForTimeout(700);
    await click(page.getByTestId("inspector-close"));
    await expect(cardNode(page, script.checklist)).toContainText(`☑ ${script.task}`);

    await marks.say(page, link);
    await point(cardNode(page, script.link.title).getByRole("link", { name: script.link.label }));
    await page.waitForTimeout(1500);

    // A click selects the card, then the paste adds the sketch to it.
    await marks.say(page, sketch);
    await click(cardNode(page, script.sketch));
    await expect(inspector).toBeVisible();
    await page.waitForTimeout(600);
    await pasteSketch(page, script.words);
    await expect(cardNode(page, script.sketch).getByTestId("card-image-thumb")).toBeVisible();
    await page.waitForTimeout(1200);
    await click(page.getByTestId("inspector-close"));

    await marks.say(page, reminder);
    const call = cardNode(page, script.call);
    await click(call);
    await expect(inspector).toBeVisible();
    await click(inspector.getByTestId("reminder-button"));
    const preset = page.getByRole("menuitem", { name: "Tomorrow 9:00", exact: true });
    await expect(preset).toBeVisible();
    await point(preset);
    await page.waitForTimeout(500);
    await click(preset);
    await expect(call).toHaveAttribute("data-reminder", "scheduled");
    await point(inspector.getByTestId("reminder-button"));
    await page.waitForTimeout(900);
    await click(page.getByTestId("inspector-close"));

    await marks.say(page, fiveApps);
    await moveTo(page, 760, 470);
    await page.waitForTimeout(1200);
    await point(cardNode(page, script.sketch));
    await marks.say(page, glasses);
    await marks.end(page, 1000);
  });
}
