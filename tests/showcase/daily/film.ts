// Marks of a daily use video (scripts/daily-video.sh reads film.json): the splash part, the clip part and the
// subtitle cues. Times are seconds from the start of the recording.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";

/** Run of public/splash.html (look at the fire, wink, letter swap), plus a short hold on the logo. */
const SPLASH_MS = 2800;

export function film(info: TestInfo, name: string) {
  const begin = Date.now();
  const marks = { name, splash: [0, 0], clip: [0, 0], cues: [] as { at: number; text: string }[] };
  const now = () => (Date.now() - begin) / 1000;
  const save = () => {
    mkdirSync(info.outputDir, { recursive: true });
    writeFileSync(join(info.outputDir, "film.json"), JSON.stringify(marks, null, 2));
  };
  return {
    /** Plays the splash of the app. Call it first: the app data comes after it. */
    async splash(page: Page) {
      await page.goto("/splash.html");
      // A logo of video size, and no pointer (the rule "svg" of the splash page also sizes the pointer).
      await page.addStyleTag({ content: "body > svg { width: 900px } #__pointer { display: none }" });
      marks.splash[0] = now();
      await page.waitForTimeout(SPLASH_MS);
      marks.splash[1] = now();
      save();
    },
    start() {
      marks.clip[0] = now();
      save();
    },
    /** Shows a subtitle from now to the next cue (or to the end of the clip), then waits so a person can read it. */
    async say(page: Page, text: string, readMs = 0) {
      marks.cues.push({ at: now(), text });
      save();
      if (readMs > 0) await page.waitForTimeout(readMs);
    },
    end() {
      marks.clip[1] = now();
      save();
    },
  };
}
