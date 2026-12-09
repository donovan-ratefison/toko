// Daily use video S6.5 "My thinking, not a list": a free board to think about a second shop. Cards, arrows and a red
// string are already there. The person pastes a sketch of the shop in a card, adds a card with a double-click and links
// it with an arrow. One test for each language: the cards and the subtitles are in that language.
import type { Locator, Page } from "@playwright/test";
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, doubleClick, drag, moveTo, point, type } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** Titles of the center card, the shop place, the budget and the risk. */
  titles: [string, string, string, string];
  /** The card typed during the clip. Its first line is its title. */
  note: string;
  stringLabel: string;
  /** The words of the sketch: the window, the counter, the shelves and the door. */
  sketch: [string, string, string, string];
  lines: string[];
}

// The center card, the place (top left), the budget (top right) and the risk (bottom right). The bottom left stays free
// for the card of the clip.
const SPOTS = [
  { x: 650, y: 380 },
  { x: 300, y: 170 },
  { x: 1000, y: 170 },
  { x: 1000, y: 600 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Second shop",
      background: "dots",
      spots: SPOTS,
      cards: [
        "A second shop?\nWe decide before March.",
        "The place we saw Saturday\n60 m², near the market.",
        "Budget\nWorks, stock, three months of rent.",
        "Risk\nWe spread ourselves too thin.",
      ],
    },
    titles: ["A second shop?", "The place we saw Saturday", "Budget", "Risk"],
    note: "Hire someone\nAt the counter, part time.",
    stringLabel: "if it goes wrong",
    sketch: ["Window", "Counter", "Shelves", "Door"],
    lines: [
      "When I'm thinking, a list just doesn't work for me.",
      "Here, the second shop. And everything that comes from it.",
      "The place we saw Saturday. I made a sketch, I'll paste it.",
      "If we take it, we need someone at the counter.",
      "One arrow, and I see what depends on what.",
      "That's what my head looks like. A bit tidier, though.",
    ],
  },
  fr: {
    board: {
      name: "Deuxième boutique",
      background: "dots",
      spots: SPOTS,
      cards: [
        "Deuxième boutique ?\nOn se décide avant mars.",
        "Le local vu samedi\n60 m², près du marché.",
        "Budget\nTravaux, stock, trois mois de loyer.",
        "Risque\nOn s'éparpille entre deux boutiques.",
      ],
    },
    titles: ["Deuxième boutique ?", "Le local vu samedi", "Budget", "Risque"],
    note: "Recruter quelqu'un\nAu comptoir, à mi-temps.",
    stringLabel: "si ça dérape",
    sketch: ["Vitrine", "Comptoir", "Rayons", "Entrée"],
    lines: [
      "Quand je réfléchis, une liste, ça ne marche pas.",
      "Là, la deuxième boutique. Et tout ce qui en découle.",
      "Le local vu samedi. J'ai fait un croquis, je le colle.",
      "Si on le prend, il faut quelqu'un au comptoir.",
      "Une flèche, et je vois ce qui dépend de quoi.",
      "Ma tête ressemble à ça. En plus rangé, quand même.",
    ],
  },
};

/** The link between two cards: React Flow names the edge by the ids of its two nodes. */
async function edgeOf(page: Page, from: string, to: string): Promise<Locator> {
  const id = (text: string) => cardNode(page, text).evaluate((element) => element.closest(".react-flow__node")?.getAttribute("data-id"));
  return page.locator(`.react-flow__edge[aria-label="Edge from ${await id(from)} to ${await id(to)}"]`);
}

/** The middle of the link path on the screen: a detective string sags, so the center of its box is not on it. */
async function middleOf(edge: Locator): Promise<{ x: number; y: number }> {
  return edge.locator("path.react-flow__edge-path").evaluate((element) => {
    const path = element as SVGPathElement;
    const at = path.getPointAtLength(path.getTotalLength() / 2);
    const matrix = path.getScreenCTM();
    if (matrix === null) throw new Error("The link path is not drawn");
    return { x: at.x * matrix.a + at.y * matrix.c + matrix.e, y: at.x * matrix.b + at.y * matrix.d + matrix.f };
  });
}

/** Out of the clip: a detective string from the link handle of a card to the other card. */
async function link(page: Page, from: string, to: string): Promise<Locator> {
  await cardNode(page, from).hover();
  const [handle, target] = await Promise.all([
    cardNode(page, from).getByTestId("card-link-handle").boundingBox(),
    cardNode(page, to).boundingBox(),
  ]);
  if (handle === null || target === null) throw new Error("The handle or the target card is not visible");
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
  await page.mouse.up();
  const edge = await edgeOf(page, from, to);
  await expect(edge).toHaveCount(1);
  return edge;
}

/** Out of the clip: the link menu (right-click on the middle of the link) makes the link an arrow. */
async function makeArrow(page: Page, edge: Locator): Promise<void> {
  const middle = await middleOf(edge);
  await page.mouse.click(middle.x, middle.y, { button: "right" });
  await page.getByTestId("link-style-arrow").click();
  await expect(edge.getByTestId("link-edge")).toHaveAttribute("data-style", "arrow");
}

/**
 * Pastes a sketch of the shop on the board, as a screenshot tool puts it on the clipboard: a PNG file, no text. A paste
 * with one selected card adds the image to this card. The sketch is wide: the thumbnail of a card is wide too.
 */
async function pasteSketch(page: Page, words: [string, string, string, string]): Promise<void> {
  await page.evaluate(async ([window_, counter, shelves, door]) => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 220;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#fffdf6";
    pen.fillRect(0, 0, 720, 220);
    pen.strokeStyle = "#3a3d37";
    pen.lineCap = "round";
    pen.lineWidth = 5;
    // The walls, with the door gap at the bottom.
    pen.beginPath();
    pen.moveTo(300, 200);
    pen.lineTo(20, 200);
    pen.lineTo(20, 20);
    pen.lineTo(700, 20);
    pen.lineTo(700, 200);
    pen.lineTo(420, 200);
    pen.stroke();
    // The shop window on the left wall, the counter on the right, three shelves in the middle.
    pen.lineWidth = 3;
    pen.strokeRect(34, 40, 18, 140);
    pen.strokeRect(540, 50, 130, 60);
    for (const x of [200, 290, 380]) pen.strokeRect(x, 50, 40, 100);
    pen.fillStyle = "#3a3d37";
    pen.font = "bold 30px sans-serif";
    pen.fillText(window_, 64, 120);
    pen.fillText(counter, 545, 145);
    pen.fillText(shelves, 225, 185);
    pen.font = "bold 24px sans-serif";
    pen.fillText(door, 315, 212);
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
  test(`free-board-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const [center, place, budget, risk] = script.titles;
    const note = script.note.split("\n")[0];
    const marks = film(info, `free-board-${lang}`);
    await marks.splash(page);

    // Two arrows from the center card, and a red string with a label between the budget and the risk.
    await stage(page, [script.board], script.board.name);
    await page.getByRole("button", { name: "Fit view" }).click();
    await calm(page);
    await makeArrow(page, await link(page, center, place));
    await makeArrow(page, await link(page, center, budget));
    const string = await link(page, budget, risk);
    const middle = await middleOf(string);
    await page.mouse.click(middle.x, middle.y, { button: "right" });
    await page.getByTestId("link-edit-label").click();
    await page.getByTestId("link-label-input").fill(script.stringLabel);
    await page.getByTestId("link-label-save").click();
    await expect(page.getByTestId("link-label")).toHaveText(script.stringLabel);
    await calm(page);

    marks.start();
    const [list, shop, sketch, someone, arrow, head] = script.lines;
    await marks.say(page, list);
    await moveTo(page, 760, 470);
    await page.waitForTimeout(1200);
    await marks.say(page, shop);
    await point(cardNode(page, center));
    await page.waitForTimeout(1000);
    await point(cardNode(page, place));
    await page.waitForTimeout(600);
    await point(cardNode(page, budget));
    await page.waitForTimeout(600);
    await point(cardNode(page, risk));
    await page.waitForTimeout(600);

    // A click selects the card, then the paste adds the sketch to it.
    await marks.say(page, sketch);
    await click(cardNode(page, place));
    await expect(page.getByTestId("inspector")).toBeVisible();
    await page.waitForTimeout(700);
    await pasteSketch(page, script.sketch);
    await expect(cardNode(page, place).getByTestId("card-image-thumb")).toBeVisible();
    await page.waitForTimeout(1500);
    await click(page.getByTestId("inspector-close"));

    // The new card goes under the place card, on the row of the risk card.
    await marks.say(page, someone);
    const [above, row] = await Promise.all([cardNode(page, place).boundingBox(), cardNode(page, risk).boundingBox()]);
    if (above === null || row === null) throw new Error("The cards of the board are not visible");
    await doubleClick(page, above.x, row.y);
    await expect(page.getByTestId("inspector").getByTestId("card-editor")).toBeFocused();
    await type(page, script.note, 55);
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await click(page.getByTestId("inspector-close"));

    // The handle shows on hover: a drag to the new card makes a red string, and the link menu makes it an arrow.
    await marks.say(page, arrow);
    await point(cardNode(page, place));
    await page.waitForTimeout(400);
    const target = await cardNode(page, note).boundingBox();
    if (target === null) throw new Error("The new card is not visible");
    await drag(cardNode(page, place).getByTestId("card-link-handle"), { x: target.x + target.width / 2, y: target.y + target.height / 2 });
    const edge = await edgeOf(page, place, note);
    await expect(edge).toHaveCount(1);
    await page.waitForTimeout(500);
    const bend = await middleOf(edge);
    await moveTo(page, bend.x, bend.y);
    await page.waitForTimeout(250);
    await page.mouse.down({ button: "right" });
    await page.waitForTimeout(70);
    await page.mouse.up({ button: "right" });
    await page.waitForTimeout(450);
    await click(page.getByTestId("link-style-arrow"));
    await expect(edge.getByTestId("link-edge")).toHaveAttribute("data-style", "arrow");
    await page.waitForTimeout(800);

    await marks.say(page, head);
    await moveTo(page, 1250, 780);
    await marks.end(page, 1200);
  });
}
