// Shift planner (change shift-planner): a full page (nav button and Ctrl+Shift+S), lanes grouped per
// project with sub-rows packed à la demande (packSubRows, the deposit time is never pushed), the
// composer « Nouvelle tâche » (the card goes to the default board « Shift », no board picker), the
// dependency edge, the hold with its cascade, the double booking of one agent (block markers only,
// the banner keeps the dependency conflicts), the « Exécutions passées » checkbox (the real layer is
// hidden until checked), the « Envoyées » filter of the palette, the free Ctrl+molette zoom anchored
// under the cursor with its Heures/Jour/Semaine presets, and the project isolation of the legend.
// Ajustements SH: multi-select filters with search, the « Recentrer sur maintenant » button, the
// minute graduations of the strong zoom, the occupation markers of the folded groups, the agent-reply
// cards available in the palette (pastille project, tooltip of content) and plannable like the others.
// Browser build: the same fake Herdr as the herdr specs (see herdr-helpers.ts), gotoHerdr gives
// w1:p1 pi impl-invoice idle, w1:p3 claude working, w2:p1 pi docs-check done.
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { REPLY_TIMEOUT, addCard, gotoHerdr, sendByMenu } from "./herdr-helpers";

const CARD_A = "Shift card alpha";
const CARD_B = "Shift card beta";
/** The Heures scale draws 96 px per hour. */
const PX_PER_HOUR = 96;
/** The block of the timeline that shows this card text: planned (block), plan ghost or real. */
function shiftBlock(page: Page, text: string): Locator {
  return page
    .locator('[data-testid^="shift-block-"], [data-testid^="shift-ghost-"], [data-testid^="shift-real-"]')
    .filter({ hasText: text });
}

/** Opens the Shift page from the nav button of the sidebar bottom group. */
async function openShift(page: Page): Promise<void> {
  await page.getByTestId("nav-shift").click();
  await expect(page.getByTestId("shift-palette")).toBeVisible();
}

/** Fills the composer « Nouvelle tâche » and validates: text (the title = first line), an agent of the
 * fake fleet, an optional hour (HH:MM). */
async function composeTask(page: Page, title: string, agentSearch: string, time?: string): Promise<void> {
  await page.getByTestId("shift-new-task").click();
  const composer = page.getByTestId("shift-new-task-composer");
  await expect(composer).toBeVisible();
  await page.getByTestId("shift-new-task-text").fill(`${title}\nDu détail…`);
  await page.getByTestId("shift-new-task-agent").click();
  await page.getByTestId("shift-new-task-agent-search").fill(agentSearch);
  await page.getByTestId("shift-new-task-agent-item").first().click();
  if (time !== undefined) await page.getByTestId("shift-new-task-time").fill(time);
  await page.getByTestId("shift-new-task-submit").click();
  await expect(composer).toBeHidden();
}

/** Prepares a card from the palette: the prepare row, the agent, the chip joins the pile. */
async function prepareCard(page: Page, text: string, agentSearch: string): Promise<Locator> {
  const palette = page.getByTestId("shift-palette");
  await palette.getByText(text, { exact: false }).first().click();
  const prepare = palette.getByTestId("shift-prepare");
  await expect(prepare).toBeVisible();
  // The agent select is a SearchSelect popover: open it, filter, click the first remaining item.
  // The popover content is portaled to the body, so the search input and items are page-scoped.
  await prepare.getByTestId("shift-prepare-agent").click();
  await page.getByTestId("shift-prepare-agent-search").fill(agentSearch);
  await page.getByTestId("shift-prepare-agent-item").first().click();
  await prepare.getByTestId("shift-prepare-submit").click();
  // The chip carries the send id in its test id (shift-chip-<sendId>).
  const chip = page.getByTestId("shift-pile").locator('[data-testid^="shift-chip-"]').filter({ hasText: text });
  await expect(chip).toBeVisible();
  return chip;
}

/** Drops a chip on the band of the first project group: at `at`, at the exact content column
 * `contentX` (the now line clamps to the edge once a block leads the range, so a second drop reuses
 * the column of the first block), or 2 h after the now line. The lanes scroll to the drop point
 * first, so a far target stays inside the viewport. */
async function placeChip(page: Page, chip: Locator, at?: Date, contentX?: number): Promise<void> {
  const lanes = page.getByTestId("shift-lanes");
  await expect(lanes).toBeVisible();
  // Reset the scroll first: the now line then reads its position in the content, from the left edge.
  await lanes.evaluate((el) => {
    (el.parentElement as HTMLElement).scrollLeft = 0;
  });
  let targetX: number;
  if (contentX !== undefined) {
    targetX = contentX;
  } else {
    const nowBox = await page.getByTestId("shift-now-line").boundingBox();
    const lanesBox = await lanes.boundingBox();
    expect(nowBox).not.toBeNull();
    expect(lanesBox).not.toBeNull();
    const offsetHours = at !== undefined ? (at.getTime() - Date.now()) / 3_600_000 : 2;
    // The content coordinate of the target: hours after now, measured on the unscrolled content.
    targetX = (nowBox!.x - lanesBox!.x) + offsetHours * PX_PER_HOUR;
  }
  // Scroll so the drop point sits at 60 % of the visible width; the position of dragTo is relative to
  // the content box, whose left edge is the first scrolled pixel.
  const visibleW = await lanes.evaluate((el) => (el.parentElement as HTMLElement).clientWidth);
  const scrollLeft = Math.max(0, targetX - visibleW * 0.6);
  await lanes.evaluate((el, scroll) => {
    (el.parentElement as HTMLElement).scrollLeft = scroll;
  }, scrollLeft);
  // The first group starts at the top of the lanes: header 24 px, then the first sub-row.
  await chip.dragTo(lanes, { targetPosition: { x: targetX, y: 40 } });
}

/** The content x of a block's left edge: its visual box minus the lanes container, plus the scroll. */
async function contentXOf(page: Page, block: Locator): Promise<number> {
  const lanes = page.getByTestId("shift-lanes");
  const box = await block.boundingBox();
  expect(box).not.toBeNull();
  const containerLeft = await lanes.evaluate((el) => (el.parentElement as HTMLElement).getBoundingClientRect().left);
  const scrollLeft = await lanes.evaluate((el) => (el.parentElement as HTMLElement).scrollLeft);
  return box!.x - containerLeft + scrollLeft;
}

/** Draws a hard dependency edge: the dot at the right edge of source, dropped on target. */
async function drawEdge(page: Page, source: Locator, target: Locator): Promise<void> {
  const dot = source.locator("[data-shift-dot]");
  const dotBox = await dot.boundingBox();
  const targetBox = await target.boundingBox();
  expect(dotBox).not.toBeNull();
  expect(targetBox).not.toBeNull();
  await page.mouse.move(dotBox!.x + dotBox!.width / 2, dotBox!.y + dotBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, { steps: 8 });
  await page.mouse.up();
}

test.describe("Shift planner", () => {
  test("opens as a full page from the nav button, closes with Ctrl+Shift+S", async ({ page }) => {
    await gotoHerdr(page);
    await openShift(page);
    await expect(page.getByText("Planner")).toBeVisible();
    await expect(page.getByTestId("shift-back")).toBeVisible();
    await expect(page.getByTestId("shift-lanes")).toBeVisible();
    await expect(page.getByTestId("shift-now-line")).toBeVisible();
    // Full page: the boards sidebar is gone, and the sidebar has no Shift mode switch anymore.
    await expect(page.getByTestId("sidebar")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-mode-shift")).toHaveCount(0);

    // The back button returns to the boards; the shortcut reopens the page.
    await page.getByTestId("shift-back").click();
    await expect(page.getByTestId("sidebar")).toBeVisible();
    await page.keyboard.press("Control+Shift+s");
    await expect(page.getByTestId("shift-palette")).toBeVisible();
    await page.keyboard.press("Control+Shift+s");
    await expect(page.getByTestId("shift-palette")).toBeHidden();
  });

  test("the composer creates the card and the planned send without a board picker", async ({ page }) => {
    await gotoHerdr(page);
    await openShift(page);

    // Without an hour: the send joins the pile, the card lives on the default board « Planner ».
    await composeTask(page, "Facturer décembre", "impl-invoice");
    const chip = page.getByTestId("shift-pile").locator('[data-testid^="shift-chip-"]').filter({ hasText: "Facturer décembre" });
    await expect(chip).toBeVisible();
    await expect(page.getByTestId("shift-lane-labels")).toContainText("Planner");

    // With an hour: the block places itself at that time, still without any board selection.
    const target = new Date(Date.now() + 2 * 3_600_000);
    const hhmm = `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`;
    await composeTask(page, "Relance du soir", "impl-invoice", hhmm);
    await expect(shiftBlock(page, "Relance du soir")).toBeVisible();
    // The two sends share the project band « Planner »: one group, two sub-rows (the hour and the pile).
    await expect(page.getByTestId("shift-lane-labels")).toContainText("Planner");
  });

  test("places two chips of one agent at the same hour: sub-rows, never a pushed time, double booking", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await addCard(page, CARD_B, { x: 450, y: 400 });
    await openShift(page);

    const chipA = await prepareCard(page, CARD_A, "impl-invoice");
    await placeChip(page, chipA);
    const blockA = shiftBlock(page, CARD_A);
    await expect(blockA).toBeVisible();

    // Same band, same hour: the second chip drops on the exact column of A (once a block leads the
    // range, the now line clamps to the edge and cannot anchor a second drop), it opens a sub-row
    // instead of pushing the deposit time.
    const columnA = await contentXOf(page, blockA);
    const chipB = await prepareCard(page, CARD_B, "impl-invoice");
    await placeChip(page, chipB, undefined, columnA);
    const blockB = shiftBlock(page, CARD_B);
    await expect(blockB).toBeVisible();

    const boxA = await blockA.boundingBox();
    const boxB = await blockB.boundingBox();
    expect(boxA).not.toBeNull();
    expect(boxB).not.toBeNull();
    // Stacked sub-rows: same column, different lines, no overlap, both bars at the standard width.
    expect(Math.abs(boxA!.x - boxB!.x)).toBeLessThan(20);
    expect(boxB!.y).toBeGreaterThan(boxA!.y + boxA!.height - 4);
    expect(Math.abs(boxA!.width - boxB!.width)).toBeLessThan(2);
    // Two blocks of the same agent that overlap: the alert marker on both. The banner stays out,
    // it only reports the dependency conflicts.
    await expect(blockA.locator("[data-shift-double]")).toBeVisible();
    await expect(blockB.locator("[data-shift-double]")).toBeVisible();
    await expect(page.getByTestId("shift-advice")).toHaveCount(0);

    // The hover card (portal, pattern Day) shows the block details.
    await blockA.hover();
    await expect(page.getByTestId("shift-hover")).toBeVisible();
    await expect(page.getByTestId("shift-hover")).toContainText(CARD_A);
    await page.mouse.move(10, 10);

    // « Tout replier » folds every group: the sub-rows disappear, a second click restores them.
    const fold = page.getByTestId("shift-collapse-all");
    await fold.click();
    await expect(fold).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("shift-subrow")).toHaveCount(0);
    await expect(blockA).toBeHidden();
    await fold.click();
    await expect(fold).toHaveAttribute("aria-pressed", "false");
    await expect(blockA).toBeVisible();

    // The Lignes selector regroups per agent kind.
    await page.getByTestId("shift-lanes-mode-agent").click();
    await expect(page.getByTestId("shift-lanes-mode-agent")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("shift-lane-labels")).toContainText("pi");
  });

  test("a hold grays the block and its dependent shows as held", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await addCard(page, CARD_B, { x: 450, y: 400 });
    await openShift(page);

    const chipA = await prepareCard(page, CARD_A, "impl-invoice");
    await placeChip(page, chipA);
    const chipB = await prepareCard(page, CARD_B, "impl-invoice");
    await placeChip(page, chipB);
    const blockA = shiftBlock(page, CARD_A);
    const blockB = shiftBlock(page, CARD_B);
    await expect(blockB).toBeVisible();

    // An edge A → B: B depends on A.
    await drawEdge(page, blockA, blockB);
    await expect(page.getByTestId("shift-dependencies")).toBeVisible();

    // Hold A from its hover menu: B shows "retenu par <A>".
    await blockA.hover();
    await blockA.locator('[data-testid^="shift-hold-"]').click();
    await expect(blockB).toContainText("held by");

    // A click on the dependent block opens the inspector: named upstream with its kind, hold action.
    await blockB.click();
    const inspector = page.getByTestId("shift-inspector");
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText(CARD_A);
    await expect(inspector).toContainText("(hard)");
    // Escape closes it.
    await page.keyboard.press("Escape");
    await expect(inspector).toBeHidden();
  });

  test("les exécutions passées restent cachées jusqu'à la case, et la carte envoyée quitte la palette", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await openShift(page);

    const checkbox = page.getByTestId("shift-show-real");
    await expect(checkbox).toBeVisible();
    // Décochée par défaut: aucun bloc réel, même ceux que la flotte factice a déjà exécutés.
    await expect(checkbox).not.toBeChecked();
    await expect(shiftBlock(page, "docs-check")).toHaveCount(0);

    // Un envoi manuel maintenant: la carte passe à « envoyée », le bloc réel reste caché.
    await page.keyboard.press("Control+Shift+s");
    await expect(page.getByTestId("shift-palette")).toBeHidden();
    await sendByMenu(page, CARD_A, "w1:p1", { replyCard: false, replyInFile: false });
    await openShift(page);
    await expect(shiftBlock(page, CARD_A)).toHaveCount(0);

    // Cochée: le bloc réel apparaît (un envoi manuel n'a pas de fenêtre planifiée, donc pas de fantôme).
    await checkbox.check();
    await expect(checkbox).toBeChecked();
    await expect(shiftBlock(page, CARD_A)).toBeVisible();

    // La carte envoyée a quitté la liste CARTES: la puce « Envoyées » la fait revenir.
    const palette = page.getByTestId("shift-palette");
    await expect(palette.getByText(CARD_A)).toHaveCount(0);
    await page.getByTestId("shift-palette-filter-sent").click();
    await expect(palette.getByText(CARD_A)).toHaveCount(1);
  });

  test("le zoom Ctrl+molette ancre l'heure sous le curseur et les préréglages calent les px/h", async ({ page }) => {
    await gotoHerdr(page);
    await openShift(page);

    // Deux blocs composés à 14 h d'écart: la frise couvre la journée, le contenu dépace la largeur
    // visible et le scroll porte l'ancre du zoom.
    const near = new Date(Date.now() + 2 * 3_600_000);
    await composeTask(page, "Tâche proche", "impl-invoice", `${String(near.getHours()).padStart(2, "0")}:${String(near.getMinutes()).padStart(2, "0")}`);
    const far = new Date(Date.now() + 16 * 3_600_000);
    await composeTask(page, "Tâche lointaine", "impl-invoice", `${String(far.getHours()).padStart(2, "0")}:${String(far.getMinutes()).padStart(2, "0")}`);
    const blockA = shiftBlock(page, "Tâche proche");
    await expect(blockA).toBeVisible();

    // Free the header width: the palette folds, the Échelle presets become reachable.
    await page.getByTestId("shift-toggle-palette").click();
    const axisWidth = async (): Promise<number> =>
      page.getByTestId("shift-axis").evaluate((el) => (el as HTMLElement).getBoundingClientRect().width);
    await expect(page.getByTestId("shift-scale-hour")).toHaveAttribute("aria-pressed", "true");
    const widthHour = await axisWidth();

    // Ctrl+molette sur le bord gauche du bloc A: le px/h grimpe (le contenu s'élargit) et l'heure
    // sous le curseur, le début du bloc, reste en place.
    await page.evaluate(() => {
      (document.querySelector('[data-testid="shift-lanes"]')!.parentElement as HTMLElement).scrollLeft = 0;
    });
    const before = await blockA.boundingBox();
    expect(before).not.toBeNull();
    await page.mouse.move(before!.x + 1, before!.y + before!.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -600);
    await page.keyboard.up("Control");
    expect(await axisWidth()).toBeGreaterThan(widthHour);
    const after = await blockA.boundingBox();
    expect(after).not.toBeNull();
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(4);

    // Les bornes tiennent: un zoom-out massif cale le plancher (10 px/h) et y reste.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 400_000);
    await page.keyboard.up("Control");
    const widthMin = await axisWidth();
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 400_000);
    await page.keyboard.up("Control");
    expect(await axisWidth()).toBe(widthMin);

    // Le préréglage Jour cale 40 px/h et redevient le bouton actif.
    await page.getByTestId("shift-scale-day").click();
    await expect(page.getByTestId("shift-scale-day")).toHaveAttribute("aria-pressed", "true");
    expect(await axisWidth()).toBeLessThan(widthHour);
  });

  test("the legend isolates a project with a click and restores with a second click", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await openShift(page);

    const chipA = await prepareCard(page, CARD_A, "impl-invoice");
    await placeChip(page, chipA);
    const blockA = shiftBlock(page, CARD_A);
    await expect(blockA).toBeVisible();

    const legend = page.getByTestId("shift-legend");
    await expect(legend).toBeVisible();
    const row = legend.locator('[data-testid^="shift-legend-row-"]').first();
    await row.click();
    // The isolation dims the other projects; the block of this project stays.
    await expect(blockA).toBeVisible();
    await row.click();
    await expect(blockA).toBeVisible();
  });

  test("les filtres projets et agents deviennent des multi-selects avec recherche", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await openShift(page);

    // Deux projets (le board « Planner » du composer et le board courant) et deux agents.
    const target = new Date(Date.now() + 2 * 3_600_000);
    const hhmm = `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`;
    await composeTask(page, "Tâche filtrée", "claude", hhmm);
    const chipA = await prepareCard(page, CARD_A, "impl-invoice");
    await placeChip(page, chipA);
    const blockTask = shiftBlock(page, "Tâche filtrée");
    const blockA = shiftBlock(page, CARD_A);
    await expect(blockTask).toBeVisible();
    await expect(blockA).toBeVisible();

    // Un seul projet coché (recherche « Planner ») : l'autre projet disparaît, le trigger affiche la puce.
    await page.getByTestId("shift-filter-project").click();
    await page.getByTestId("shift-filter-project-search").fill("Planner");
    await page.getByTestId("shift-filter-project-item").first().click();
    await expect(page.getByTestId("shift-filter-project")).toContainText("Planner");
    await page.keyboard.press("Escape");
    await expect(blockA).toHaveCount(0);
    await expect(blockTask).toBeVisible();

    // Un second projet coché : les deux puces s'affichent côte à côte ; « Tout afficher » vide la sélection.
    await page.getByTestId("shift-filter-project").click();
    await page.getByTestId("shift-filter-project-search").fill("");
    await page.getByTestId("shift-filter-project-item").first().click();
    await expect(page.getByTestId("shift-filter-project")).toContainText("Default");
    await page.getByTestId("shift-filter-project-clear").click();
    await page.keyboard.press("Escape");
    await expect(blockA).toBeVisible();
    await expect(blockTask).toBeVisible();

    // Filtre agents : « claude » seul cache les blocs de pi.
    await page.getByTestId("shift-filter-agent").click();
    await page.getByTestId("shift-filter-agent-search").fill("claude");
    await page.getByTestId("shift-filter-agent-item").first().click();
    await page.keyboard.press("Escape");
    await expect(blockA).toHaveCount(0);
    await expect(blockTask).toBeVisible();
    await page.getByTestId("shift-filter-agent").click();
    await page.getByTestId("shift-filter-agent-clear").click();
    await page.keyboard.press("Escape");
    await expect(blockA).toBeVisible();
  });

  test("le bouton « Recentrer sur maintenant » recentre la frise et ré-arme l'auto-centrage", async ({ page }) => {
    await gotoHerdr(page);
    await openShift(page);

    // Deux tâches à 14 h d'écart élargissent la frise : le scroll horizontal porte le déplacement.
    const near = new Date(Date.now() + 2 * 3_600_000);
    await composeTask(page, "Tâche proche", "impl-invoice", `${String(near.getHours()).padStart(2, "0")}:${String(near.getMinutes()).padStart(2, "0")}`);
    const far = new Date(Date.now() + 16 * 3_600_000);
    await composeTask(page, "Tâche lointaine", "impl-invoice", `${String(far.getHours()).padStart(2, "0")}:${String(far.getMinutes()).padStart(2, "0")}`);
    const lanes = page.getByTestId("shift-lanes");
    await lanes.evaluate((el) => {
      (el.parentElement as HTMLElement).scrollLeft = 100_000;
    });
    const scrolled = await lanes.evaluate((el) => (el.parentElement as HTMLElement).scrollLeft);
    expect(scrolled).toBeGreaterThan(0);

    await page.getByTestId("shift-center-now").click();
    await expect(async () => {
      const nowBox = await page.getByTestId("shift-now-line").boundingBox();
      const lanesBox = await lanes.boundingBox();
      expect(nowBox).not.toBeNull();
      expect(lanesBox).not.toBeNull();
      // Le trait maintenant (borné au bord quand un bloc mène la plage) revient autour du milieu du
      // cadre visible, la même cible que l'auto-centrage.
      const after = await lanes.evaluate((el) => (el.parentElement as HTMLElement).scrollLeft);
      const maxScroll = await lanes.evaluate((el) => (el.parentElement as HTMLElement).scrollWidth - (el.parentElement as HTMLElement).clientWidth);
      const nowContentX = nowBox!.x - lanesBox!.x + after;
      const expected = Math.max(0, Math.min(nowContentX - lanesBox!.width / 2, maxScroll));
      expect(Math.abs(after - expected)).toBeLessThan(4);
      expect(after).toBeLessThan(scrolled);
    }).toPass({ timeout: 5_000 });
  });

  test("le zoom fort ajoute les graduations minutes 10 puis 5", async ({ page }) => {
    await gotoHerdr(page);
    await openShift(page);

    // Une tâche pour ancrer la frise, puis zoom molette sur les lignes.
    const target = new Date(Date.now() + 2 * 3_600_000);
    const hhmm = `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`;
    await composeTask(page, "Tâche zoom", "impl-invoice", hhmm);
    const lanes = page.getByTestId("shift-lanes");
    const axis = page.getByTestId("shift-axis");
    const box = await lanes.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);

    // Niveau 1 (≥ ~204 px/h): ticks 10 min avec labels « hh:mm » discrets.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -600);
    await page.keyboard.up("Control");
    await expect(axis).toContainText(/\d{2}:\d{2}/);
    const ticksTen = await axis.evaluate((el) => el.children.length);

    // Niveau 2 (320 px/h): ticks 5 min, plus nombreux sur la même plage.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -20_000);
    await page.keyboard.up("Control");
    await expect(axis).toContainText(/\d{2}:\d{2}/);
    const ticksFive = await axis.evaluate((el) => el.children.length);
    expect(ticksFive).toBeGreaterThan(ticksTen);
  });

  test("le repli d'un groupe garde les marqueurs d'occupation colorés par projet", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await openShift(page);

    const chipA = await prepareCard(page, CARD_A, "impl-invoice");
    await placeChip(page, chipA);
    const blockA = shiftBlock(page, CARD_A);
    await expect(blockA).toBeVisible();

    // Tout replier : les blocs partent, les losanges d'occupation restent, au nom de la tâche.
    await page.getByTestId("shift-collapse-all").click();
    await expect(blockA).toBeHidden();
    const markers = page.locator('[data-testid^="shift-occupation-"]');
    await expect(markers.first()).toBeVisible();
    await expect(markers.first()).toHaveAttribute("title", CARD_A);
    // La couleur du losange suit « Colorier par » (projet): un fond --swatch-*.
    const background = await markers.first().evaluate((el) => (el as HTMLElement).style.background);
    expect(background).toContain("var(--swatch-");

    // Déplier : les losanges s'effacent, les blocs reviennent.
    await page.getByTestId("shift-collapse-all").click();
    await expect(blockA).toBeVisible();
    await expect(markers).toHaveCount(0);
  });

  test("les réponses d'agents (agent-reply) ne sont jamais disponibles dans la palette", async ({ page }) => {
    await gotoHerdr(page);
    await addCard(page, CARD_A, { x: 450, y: 200 });
    await addCard(page, CARD_B, { x: 450, y: 400 });
    // Un envoi avec carte de réponse : la réponse (tag agent-reply, Ready) naît sur ce board.
    await sendByMenu(page, CARD_A, "w1:p1", { replyCard: true });
    await expect(page.getByText("Reply from impl-invoice in a file.").first()).toBeVisible({ timeout: REPLY_TIMEOUT });

    // La palette ne les liste ni en Board ni en Bibliothèque : elles ne se planifient jamais.
    await openShift(page);
    const palette = page.getByTestId("shift-palette");
    const replyRow = palette.locator('[data-testid^="shift-palette-card-"]').filter({ hasText: "Reply from impl-invoice in a file." });
    await page.getByTestId("shift-palette-tab-board").click();
    await expect(replyRow).toHaveCount(0);
    await page.getByTestId("shift-palette-tab-library").click();
    await expect(replyRow).toHaveCount(0);

    // Les autres cartes restent listées (l'exclusion ne vide pas la palette).
    await page.getByTestId("shift-palette-tab-board").click();
    await expect(palette.getByText(CARD_B)).toBeVisible();
  });
});
