// Daily use video S1.1 "My project fits on one screen": a trade show board with three frames side by side (to do,
// doing, done), at 100 %. The person drags two cards from one frame to another, then shows the three frames. The person
// talks to a colleague next to them. One test for each language: the cards and the subtitles are in that language.
import type { Locator, Page } from "@playwright/test";
import { cardNode, createCard, expect, openCardMenuGroup, test } from "../../e2e/fixtures";
import { calm, film, prepare, stage } from "./film";

interface Script {
  board: string;
  /** The frame titles, from left to right. */
  frames: [string, string, string];
  /** The cards of each frame, from top to bottom. The first line of a card is its title. */
  todo: [string, string, string];
  doing: string;
  done: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    board: "Trade show March",
    frames: ["To do", "Doing", "Done"],
    todo: ["Book the hotel\nBefore January 15.", "Print the flyers\n500 copies.", "Prepare the demo\nShort version, 5 minutes."],
    doing: "Booth design\nTwo roll-ups, one screen.",
    done: "Registration paid\nInvoice received on December 2.",
    lines: [
      "OK, the March trade show. The whole project fits here.",
      "On the left, what's left. In the middle, what's moving.",
      "The hotel's booked since this morning. There, done.",
      "The flyers go to the printer today.",
      "Look: where we are, at a glance.",
      "Just one card left on the left. This show will be fine.",
    ],
  },
  fr: {
    board: "Salon pro mars",
    frames: ["À faire", "En cours", "Fait"],
    todo: ["Réserver l'hôtel\nAvant le 15 janvier.", "Imprimer les flyers\n500 exemplaires.", "Préparer la démo\nVersion courte, 5 minutes."],
    doing: "Design du stand\nDeux kakémonos, un écran.",
    done: "Inscription payée\nFacture reçue le 2 décembre.",
    lines: [
      "Bon, le salon de mars. Tout le projet tient ici.",
      "À gauche ce qui reste, au milieu ce qui avance.",
      "L'hôtel, c'est réservé depuis ce matin. Hop, fait.",
      "Les flyers partent chez l'imprimeur aujourd'hui.",
      "Regarde : où on en est, d'un coup d'œil.",
      "Plus qu'une carte à gauche. Ce salon va bien se passer.",
    ],
  },
};

const title = (text: string) => text.split("\n")[0];

const frameNode = (page: Page, name: string) =>
  page.getByTestId("frame-node").filter({ has: page.getByTestId("frame-title").getByText(name, { exact: true }) });

/** Groups one card in a new frame (one column wide) and names the frame. */
async function frameFrom(page: Page, text: string, name: string): Promise<void> {
  await cardNode(page, title(text)).click();
  await page.keyboard.press("g");
  const input = page.getByTestId("frame-title-input");
  await input.fill(name);
  await input.press("Enter");
  await expect(frameNode(page, name)).toBeVisible();
}

/** Moves a free card into a frame with Move or copy of the card menu. */
async function moveIntoFrame(page: Page, text: string, name: string): Promise<void> {
  await openCardMenuGroup(page, title(text), "menu-move");
  await page.getByTestId("menu-move-frame-item").filter({ hasText: new RegExp(`^${name}$`) }).click();
  await page.getByTestId("move-copy-move").click();
  await expect(page.getByTestId("move-copy-dialog")).toBeHidden();
}

/**
 * The pointer of this video: the eased curve of human.ts, with the drop on a point inside a frame. It keeps its own
 * position: do not mix it with the moves of human.ts in the same test.
 */
function hand(page: Page) {
  let at = { x: 1100, y: 650 };
  async function glide(x: number, y: number, steps?: number): Promise<void> {
    const from = at;
    const distance = Math.hypot(x - from.x, y - from.y);
    at = { x, y };
    if (distance < 2) return;
    const count = steps ?? Math.max(12, Math.round(Math.min(1000, 300 + distance * 0.7) / 16));
    const bend = 0.1 * distance;
    const cx = (from.x + x) / 2 - ((y - from.y) / distance) * bend;
    const cy = (from.y + y) / 2 + ((x - from.x) / distance) * bend;
    for (let i = 1; i <= count; i++) {
      const s = i / count;
      const t = s < 0.5 ? 2 * s * s : 1 - (-2 * s + 2) ** 2 / 2;
      await page.mouse.move((1 - t) ** 2 * from.x + 2 * (1 - t) * t * cx + t * t * x, (1 - t) ** 2 * from.y + 2 * (1 - t) * t * cy + t * t * y);
      if (steps === undefined) await page.waitForTimeout(16);
    }
  }
  async function point(target: Locator, offset?: { x: number; y: number }): Promise<void> {
    const box = await target.boundingBox();
    if (box === null) throw new Error("The element is not visible");
    await glide(box.x + (offset?.x ?? box.width / 2), box.y + (offset?.y ?? box.height / 2));
  }
  /**
   * Drags a card to the top of a frame: the center of the card goes on the left half of the first card of the frame,
   * so the frame grid inserts it first and the frame keeps one column.
   */
  async function dragInto(text: string, name: string, first: string): Promise<void> {
    const [frame, top] = await Promise.all([frameNode(page, name).boundingBox(), cardNode(page, title(first)).boundingBox()]);
    if (frame === null || top === null) throw new Error(`The frame ${name} is not visible`);
    await point(cardNode(page, title(text)));
    await page.waitForTimeout(200);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await glide(top.x + top.width * 0.3, top.y + top.height / 2);
    // The card can trail the pointer: let it catch up before the drop.
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(400);
  }
  return { glide, point, dragInto };
}

/**
 * Out of the clip: the board stays at 100 % (Fit view zooms out to fit the tall frame), and a drag of the empty board
 * moves the three frames to the center of the board.
 */
async function centerFrames(page: Page, names: string[]): Promise<void> {
  await expect(page.getByTestId("zoom-level")).toHaveText("100%");
  const [canvas, ...frames] = await Promise.all(
    [page.getByTestId("canvas"), ...names.map((name) => frameNode(page, name))].map((item) => item.boundingBox()),
  );
  const boxes = frames.filter((box) => box !== null);
  if (canvas === null || boxes.length !== names.length) throw new Error("The frames are not all visible");
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const top = Math.min(...boxes.map((box) => box.y));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const dx = canvas.x + canvas.width / 2 - (left + right) / 2;
  const dy = canvas.y + canvas.height / 2 - (top + bottom) / 2;
  if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
  // The top center of the board is empty: the frames start lower.
  const from = { x: canvas.x + canvas.width / 2, y: canvas.y + 14 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 10 });
  await page.mouse.up();
  await calm(page);
  await expect(page.getByTestId("zoom-level")).toHaveText("100%");
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`kanban-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const [todo, doing, done] = script.frames;
    const [hotel, flyers, demo] = script.todo;
    const marks = film(info, `kanban-${lang}`);
    await marks.splash(page);

    await stage(page, [{ name: script.board, cards: [], background: "blueprint" }], script.board);
    // The first card of each frame on one row, 400 px apart (a frame of one column is 360 px wide): the three frames
    // fill the width of the board at 100 %, 40 px apart. y 350: the To do frame (3 cards) is near the vertical center.
    // calm closes the inspector after each card: the inspector covers the right part of the board.
    const cards: [string, { x: number; y: number }][] = [
      [hotel, { x: 280, y: 350 }],
      [script.doing, { x: 680, y: 350 }],
      [script.done, { x: 1080, y: 350 }],
      [flyers, { x: 280, y: 700 }],
      [demo, { x: 680, y: 700 }],
    ];
    for (const [text, at] of cards) {
      await createCard(page, text, at);
      await calm(page);
    }
    await frameFrom(page, hotel, todo);
    await frameFrom(page, script.doing, doing);
    await frameFrom(page, script.done, done);
    await moveIntoFrame(page, flyers, todo);
    await moveIntoFrame(page, demo, todo);
    await expect(frameNode(page, todo).getByText("3 cards", { exact: true })).toBeVisible();
    await calm(page);
    await centerFrames(page, script.frames);

    marks.start();
    const [fits, sides, hotelDone, flyersDoing, glance, fine] = script.lines;
    const pointer = hand(page);
    await marks.say(page, fits);
    await pointer.point(frameNode(page, doing), { x: 180, y: 20 });
    await page.waitForTimeout(500);
    await marks.say(page, sides);
    await pointer.point(frameNode(page, todo), { x: 120, y: 20 });
    await page.waitForTimeout(600);
    await pointer.point(frameNode(page, doing), { x: 120, y: 20 });

    await marks.say(page, hotelDone);
    await pointer.dragInto(hotel, done, script.done);
    await expect(frameNode(page, done).getByText("2 cards", { exact: true })).toBeVisible();

    await marks.say(page, flyersDoing);
    await pointer.dragInto(flyers, doing, script.doing);
    await expect(frameNode(page, doing).getByText("2 cards", { exact: true })).toBeVisible();
    await expect(frameNode(page, todo).getByText("1 card", { exact: true })).toBeVisible();

    // The pointer passes over the three frames, from left to right, then stops on the last card to do.
    await marks.say(page, glance);
    for (const name of script.frames) {
      await pointer.point(frameNode(page, name), { x: 120, y: 20 });
      await page.waitForTimeout(500);
    }
    await marks.say(page, fine);
    await pointer.point(cardNode(page, title(demo)));
    await marks.end(page, 1000);
  });
}
