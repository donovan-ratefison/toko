// Tools of the daily use videos. scripts/daily-video.sh reads film.json: the frames of the splash, the clip part of
// the recording and the subtitle cues (times in seconds from the start of the recording).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { createCard, expect, gotoApp } from "../../e2e/fixtures";
import { addPointer } from "../human";

export const FPS = 30;

/** Rule of the videos: the light Bamboo theme, never the default black and white. Only the features of a daily use. */
export const DAILY_FEATURES = { robots: false, planner: false, mods: false, widget: false, day: true, stats: false };
const SETTINGS = {
  theme: "light",
  colorTheme: "bamboo",
  features: DAILY_FEATURES,
  herdr: { enabled: false, direct: { enabled: false }, hc: { enabled: false } },
};

/**
 * The pointer and the settings of the videos, before the first page loads. extra replaces top-level settings, for
 * example { features: { ...DAILY_FEATURES, robots: true } } or { herdr: { enabled: false, direct: { enabled: true }, hc: { enabled: false } } }.
 */
export async function prepare(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
  await addPointer(page);
  await page.addInitScript((settings) => {
    // The page of the app loads once in a video: these settings replace the ones of playwright.config.ts.
    if (location.pathname === "/") localStorage.setItem("toko-settings", JSON.stringify(settings));
  }, { ...SETTINGS, ...extra });
}

// The splash of the videos is the splash of the app launch, at the same speed: the run of public/splash.html, then the
// settled logo, 2.5 s in all (MIN_SPLASH_MS of src/platform/splash.ts). Only the size and the background change.
const SPLASH_MS = 2500;
const SPLASH_CSS = [
  "html, body { background: #fbf7ee !important; } body { color: #3a3d37 !important; }",
  // A logo of video size, and no pointer (the rule "svg" of the splash page also sizes the pointer).
  "body > svg { width: 900px; } #__pointer { display: none; }",
].join("\n");

// Points of the double-clicks that create the cards: a 2 x 2 grid near the center of the board.
const SPOTS = [
  { x: 520, y: 220 },
  { x: 880, y: 220 },
  { x: 520, y: 470 },
  { x: 880, y: 470 },
];

export const boardItem = (page: Page, name: string) =>
  page.locator("div[data-board-id]").filter({ hasText: name }).getByTestId("board-item");

/** Closes the editor, clears the selection and waits for the toasts to go: a calm board before the clip. */
export async function calm(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  const close = page.getByTestId("inspector-close");
  if (await close.isVisible()) await close.click();
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 400 } });
  await page.mouse.move(1100, 700);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(600);
}

/**
 * A board of the story. The first line of a card is its title. spots: the points of the double-clicks (default: a
 * 2 x 2 grid, so 4 cards at most). background: the board background that suits the project (Toko setting of the
 * board): "blueprint" (squares) for a plan or a build, "notebook" (lines) for notes and writing, "dots" for ideas.
 */
export interface StageBoard {
  name: string;
  cards: string[];
  spots?: { x: number; y: number }[];
  background?: "dots" | "blueprint" | "notebook";
}

const BACKGROUND_LABELS = { dots: "Dots", blueprint: "Blueprint", notebook: "Notebook" };

/** Sets the background of the open board with its settings dialog (right-click on the board > Board settings). */
export async function setBoardBackground(page: Page, background: keyof typeof BACKGROUND_LABELS): Promise<void> {
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByTestId("menu-board-settings").click();
  await expect(page.getByTestId("board-settings-dialog")).toBeVisible();
  await page.getByTestId("board-settings-background").click();
  await page.getByRole("option", { name: BACKGROUND_LABELS[background], exact: true }).click();
  await page.getByTestId("board-settings-save").click();
  await expect(page.getByTestId("board-settings-dialog")).toBeHidden();
  await expect(page.locator("[data-background]")).toHaveAttribute("data-background", background);
}

/**
 * Loads the app with only the boards of the story, then opens the start board. The board and the tags of the
 * starting data go, so the sidebar shows only the story.
 */
export async function stage(page: Page, boards: StageBoard[], start: string): Promise<void> {
  await gotoApp(page);
  for (const board of boards) {
    await page.getByTestId("new-board-button").click();
    await page.getByTestId("new-board-input").fill(board.name);
    await page.getByTestId("create-board").click();
    await expect(page.getByTestId("board-switcher")).toContainText(board.name);
    if (board.background !== undefined) await setBoardBackground(page, board.background);
    for (const [i, text] of board.cards.entries()) await createCard(page, text, (board.spots ?? SPOTS)[i]);
    await calm(page);
  }
  const templates = page.locator("div[data-board-id]").filter({ hasText: "Prompt templates" });
  await templates.getByTestId("board-item").hover();
  await templates.getByTestId("board-actions").click();
  await page.getByTestId("board-delete").click();
  await page.getByTestId("board-delete-with-cards").click();
  await page.getByTestId("board-delete-confirm").click();
  await expect(templates).toHaveCount(0);
  for (const tag of ["prompt-footer", "prompt-header"]) {
    const row = page.locator("div[data-tag-id]").filter({ hasText: tag });
    await row.hover();
    await row.getByTestId("tag-actions").click();
    await page.getByTestId("tag-delete").click();
    await expect(row).toHaveCount(0);
  }
  await boardItem(page, start).click();
  await expect(page.getByTestId("board-switcher")).toContainText(start);
  await calm(page);
}

export function film(info: TestInfo, name: string) {
  const begin = Date.now();
  const marks = { name, fps: FPS, splashFrames: 0, clip: [0, 0], cues: [] as { at: number; text: string }[] };
  let cueEnd = 0;
  const now = () => (Date.now() - begin) / 1000;
  const save = () => {
    mkdirSync(info.outputDir, { recursive: true });
    writeFileSync(join(info.outputDir, "film.json"), JSON.stringify(marks, null, 2));
  };
  /** Waits until the current subtitle has been on screen long enough to read it aloud. */
  const finishCue = async (page: Page) => {
    const wait = cueEnd - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
  };
  return {
    /**
     * Renders the splash frame by frame to splash-NNN.png: the screen recording drops frames, and the letter swap
     * (0.3 s) then looks like a jump. Call it first: the app data comes after it.
     */
    async splash(page: Page) {
      await page.goto("/splash.html");
      await page.addStyleTag({ content: SPLASH_CSS });
      await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      const count = Math.round((SPLASH_MS / 1000) * FPS);
      mkdirSync(info.outputDir, { recursive: true });
      for (let i = 0; i < count; i++) {
        await page.evaluate((t) => document.getAnimations().forEach((a) => (a.currentTime = t)), (i * 1000) / FPS);
        await page.screenshot({ path: join(info.outputDir, `splash-${String(i).padStart(3, "0")}.png`) });
      }
      marks.splashFrames = count;
      save();
    },
    start() {
      marks.clip[0] = now();
      save();
    },
    /** Shows a subtitle after the previous one had its time. It stays until the next cue, or the end of the clip. */
    async say(page: Page, text: string) {
      await finishCue(page);
      marks.cues.push({ at: now(), text });
      // Time to read it aloud at a calm pace: 0.7 s, plus 70 ms for each character.
      cueEnd = Date.now() + 700 + text.length * 70;
      save();
    },
    async end(page: Page, holdMs = 600) {
      await finishCue(page);
      await page.waitForTimeout(holdMs);
      marks.clip[1] = now();
      save();
    },
  };
}
