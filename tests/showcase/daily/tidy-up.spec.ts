// Daily use video S1.4 "Tidy up in one click": an office move board in a mess. The person selects the IT cards, presses
// G to group them in a frame, then tidies up the free cards with Tidy up > Quick. Before and after. One test for each
// language: the cards and the subtitles are in that language.
import { cardNode, expect, test } from "../../e2e/fixtures";
import { click, moveTo, type } from "../human";
import { calm, film, prepare, stage, type StageBoard } from "./film";

interface Script {
  board: StageBoard;
  /** Titles of the IT cards, and the title of their frame. */
  group: string[];
  frame: string;
  lines: string[];
}

// A mess: the three IT cards on the left (the inspector covers the right part while one card is selected).
const SPOTS = [
  { x: 300, y: 170 },
  { x: 690, y: 140 },
  { x: 380, y: 420 },
  { x: 980, y: 250 },
  { x: 290, y: 650 },
  { x: 720, y: 400 },
  { x: 650, y: 640 },
  { x: 960, y: 560 },
];

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: {
      name: "Office move",
      background: "blueprint",
      spots: SPOTS,
      cards: [
        "Unplug the servers\nFriday evening, after 6 pm.",
        "Book the van\nSaturday, February 7, 8 am.",
        "Label the cables\nOne color for each office.",
        "Boxes\n40 large, 20 small.",
        "New internet router\nInstalled on February 3.",
        "Tell the clients\nEmail the week before.",
        "New address\nOn the invoices and the website.",
        "Keys of the old office\nGive them back on February 10.",
      ],
    },
    group: ["Unplug the servers", "Label the cables", "New internet router"],
    frame: "IT",
    lines: [
      "Look at my office move board. A real mess.",
      "OK, first, everything to do with IT.",
      "I select them, press G, and name the group.",
      "The rest, I tidy up in one click.",
      "Before: a mess. After: this.",
      "If only it worked for the real boxes too.",
    ],
  },
  fr: {
    board: {
      name: "Déménagement du bureau",
      background: "blueprint",
      spots: SPOTS,
      cards: [
        "Débrancher les serveurs\nVendredi soir, après 18 h.",
        "Réserver le camion\nSamedi 7 février, 8 h.",
        "Étiqueter les câbles\nUne couleur par bureau.",
        "Cartons\n40 grands, 20 petits.",
        "Nouvelle box internet\nInstallée le 3 février.",
        "Prévenir les clients\nMail la semaine d'avant.",
        "Nouvelle adresse\nSur les factures et le site.",
        "Clés de l'ancien bureau\nÀ rendre le 10 février.",
      ],
    },
    group: ["Débrancher les serveurs", "Étiqueter les câbles", "Nouvelle box internet"],
    frame: "Informatique",
    lines: [
      "Regarde mon board du déménagement. Un vrai bazar.",
      "Bon, d'abord tout ce qui touche à l'informatique.",
      "Je les prends, j'appuie sur G, et je nomme le groupe.",
      "Le reste, je le range d'un clic.",
      "Avant, le bazar. Après, ça.",
      "Si seulement ça marchait aussi pour les vrais cartons.",
    ],
  },
};

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`tidy-up-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `tidy-up-${lang}`);
    await marks.splash(page);

    await stage(page, [script.board], script.board.name);
    await page.getByRole("button", { name: "Fit view" }).click();
    await calm(page);
    // The last IT card leaves its place for the frame: this place is then empty, for the right-click of Tidy up.
    const freed = await cardNode(page, script.group[2]).boundingBox();
    if (freed === null) throw new Error("The IT cards are not visible");

    marks.start();
    const [mess, it, group, rest, after, boxes] = script.lines;
    await marks.say(page, mess);
    await moveTo(page, 760, 470);
    await page.waitForTimeout(700);
    await moveTo(page, 560, 360);
    await page.waitForTimeout(900);

    await marks.say(page, it);
    // A plain click on the first card, then Shift+click: the selection holds only these cards.
    const [first, ...others] = script.group;
    await click(cardNode(page, first), { pause: 350 });
    await page.keyboard.down("Shift");
    for (const title of others) await click(cardNode(page, title), { pause: 350 });
    await page.keyboard.up("Shift");
    await expect(page.getByTestId("selection-toolbar")).toContainText("3 selected");

    // The title field of the new frame does not take the focus: a click, then Ctrl+A replaces "Untitled frame".
    await marks.say(page, group);
    await page.waitForTimeout(500);
    await page.keyboard.press("g");
    const input = page.getByTestId("frame-title-input");
    await expect(input).toBeVisible();
    await page.waitForTimeout(400);
    await click(input, { pause: 250 });
    await expect(input).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await type(page, script.frame, 110);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("frame-title")).toHaveText(script.frame);
    await page.waitForTimeout(800);

    // Tidy up from the menu of the empty board.
    await marks.say(page, rest);
    await moveTo(page, freed.x + freed.width / 2, freed.y + freed.height / 2);
    await page.waitForTimeout(250);
    await page.mouse.down({ button: "right" });
    await page.waitForTimeout(70);
    await page.mouse.up({ button: "right" });
    await page.waitForTimeout(450);
    await click(page.getByTestId("menu-tidy-up"));
    await expect(page.getByTestId("tidy-dialog")).toBeVisible();
    await page.waitForTimeout(500);
    await click(page.getByTestId("tidy-mode-quick"));
    await expect(page.getByText("Cards tidied up")).toBeVisible();
    await page.waitForTimeout(600);

    // The grid moves to the right of the frame: Fit view shows the whole board.
    await marks.say(page, after);
    await click(page.getByRole("button", { name: "Fit view" }), { pause: 1600 });
    await moveTo(page, 1250, 780);
    await marks.say(page, boxes);
    await marks.end(page, 1000);
  });
}
