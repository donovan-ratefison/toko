// Tools of the daily use videos. scripts/daily-video.sh reads film.json: the frames of the splash, the clip part of
// the recording and the subtitle cues (times in seconds from the start of the recording).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { addPointer } from "../human";

export const FPS = 30;

/** Rule of the videos: the light Bamboo theme, never the default black and white. Only the features of a daily use. */
const SETTINGS = {
  theme: "light",
  colorTheme: "bamboo",
  features: { robots: false, planner: false, mods: false, widget: false, day: true, stats: false },
  herdr: { enabled: false, direct: { enabled: false }, hc: { enabled: false } },
};

/** The pointer and the settings of the videos, before the first page loads. */
export async function prepare(page: Page): Promise<void> {
  await addPointer(page);
  await page.addInitScript((settings) => {
    // The page of the app loads once in a video: these settings replace the ones of playwright.config.ts.
    if (location.pathname === "/") localStorage.setItem("toko-settings", JSON.stringify(settings));
  }, SETTINGS);
}

// The splash of the videos: the run of public/splash.html at 1.6 times its speed (3.2 s), with a slower letter swap
// (70 to 95 %) on one smooth arc. In the app, the swap is 0.3 s on two eased segments: on video it looks like a jump.
const RUN_MS = 3200;
const HOLD_MS = 900;
const SWAP = [70, 95];

/** Keyframes of a letter on a half circle from (x, 0) to (0, 0); dy < 0 goes up. Smooth step over the whole arc. */
function arc(name: string, x: number, dy: number, before: string): string {
  const steps = 20;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const s = u * u * (3 - 2 * u);
    const pct = SWAP[0] + (SWAP[1] - SWAP[0]) * u;
    return `${pct.toFixed(2)}% { transform: translate(${(x * (1 - s)).toFixed(2)}px, ${(dy * Math.sin(Math.PI * s)).toFixed(2)}px) scaleY(1); }`;
  });
  return `@keyframes ${name} { ${before} ${frames.join(" ")} 100% { transform: translate(0, 0) scaleY(1); } }`;
}

const SPLASH_CSS = [
  "html, body { background: #fbf7ee !important; } body { color: #3a3d37 !important; }",
  // A logo of video size, and no pointer (the rule "svg" of the splash page also sizes the pointer).
  "body > svg { width: 900px; } #__pointer { display: none; }",
  `.k, .o, .pupil { animation-duration: ${RUN_MS}ms !important; } .k, .o { animation-timing-function: linear !important; }`,
  arc("swap-k", 130, 50, "0% { transform: translate(130px, 0) scaleY(1); }"),
  arc("swap-o", -114, -50, "0%, 45%, 65% { transform: translate(-114px, 0) scaleY(1); } 50%, 60% { transform: translate(-114px, 0) scaleY(0.1); }"),
].join("\n");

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
    /** Renders the splash frame by frame (no dropped frame), to splash-NNN.png. Call it first: the app data comes after. */
    async splash(page: Page) {
      await page.goto("/splash.html");
      await page.addStyleTag({ content: SPLASH_CSS });
      await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      const count = Math.round(((RUN_MS + HOLD_MS) / 1000) * FPS);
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
