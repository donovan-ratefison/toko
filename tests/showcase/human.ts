// Visible gestures for the showcase videos: a drawn mouse pointer, curved moves at human speed, a click ring, and
// typing letter by letter. clip() marks the part of the video to keep.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page, TestInfo } from "@playwright/test";

/** The pointer and the click ring, drawn in the page (the video of Playwright has no pointer). */
const POINTER = `(() => {
  const init = () => {
    if (document.getElementById("__pointer")) return;
    const pointer = document.createElement("div");
    pointer.id = "__pointer";
    pointer.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M3 2 L3 22 L8.5 17 L12 25 L15.5 23.5 L12 15.8 L19.5 15.8 Z" fill="#1c1917" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(pointer.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none", zIndex: "2147483647" });
    const ring = document.createElement("div");
    Object.assign(ring.style, { position: "fixed", left: "0", top: "0", width: "40px", height: "40px", margin: "-20px 0 0 -20px", borderRadius: "50%",
      background: "rgba(245,165,74,.45)", pointerEvents: "none", zIndex: "2147483646", opacity: "0", transition: "opacity .35s, transform .35s" });
    document.documentElement.append(ring, pointer);
    const place = (x, y) => { pointer.style.transform = "translate(" + (x - 3) + "px," + (y - 2) + "px)"; };
    place(-100, -100);
    addEventListener("mousemove", (e) => place(e.clientX, e.clientY), true);
    addEventListener("mousedown", (e) => {
      ring.style.left = e.clientX + "px"; ring.style.top = e.clientY + "px";
      ring.style.transition = "none"; ring.style.opacity = "1"; ring.style.transform = "scale(.6)";
      requestAnimationFrame(() => { ring.style.transition = "opacity .35s, transform .35s"; ring.style.transform = "scale(1)"; });
    }, true);
    addEventListener("mouseup", () => { ring.style.opacity = "0"; ring.style.transform = "scale(1.6)"; }, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})()`;

const positions = new WeakMap<Page, { x: number; y: number }>();

export async function addPointer(page: Page): Promise<void> {
  await page.addInitScript(POINTER);
}

/** A curved, eased move to the point: about 0.3 to 1 s. */
export async function moveTo(page: Page, x: number, y: number): Promise<void> {
  const from = positions.get(page) ?? { x: 1100, y: 650 };
  const distance = Math.hypot(x - from.x, y - from.y);
  positions.set(page, { x, y });
  if (distance < 2) return;
  const steps = Math.max(12, Math.round(Math.min(1000, 300 + distance * 0.7) / 16));
  const bend = 0.1 * distance * (Math.round(from.x + from.y) % 2 ? 1 : -1);
  const cx = (from.x + x) / 2 - ((y - from.y) / distance) * bend;
  const cy = (from.y + y) / 2 + ((x - from.x) / distance) * bend;
  for (let i = 1; i <= steps; i++) {
    const s = i / steps;
    const t = s < 0.5 ? 2 * s * s : 1 - (-2 * s + 2) ** 2 / 2;
    await page.mouse.move((1 - t) ** 2 * from.x + 2 * (1 - t) * t * cx + t * t * x, (1 - t) ** 2 * from.y + 2 * (1 - t) * t * cy + t * t * y);
    await page.waitForTimeout(16);
  }
}

/** Moves the pointer to the center of the element (or to a point inside it). */
export async function point(target: Locator, offset?: { x: number; y: number }): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("The element is not visible");
  const at = { x: box.x + (offset?.x ?? box.width / 2), y: box.y + (offset?.y ?? box.height / 2) };
  await moveTo(target.page(), at.x, at.y);
  return at;
}

export async function click(target: Locator, options: { button?: "left" | "right"; offset?: { x: number; y: number }; pause?: number } = {}): Promise<void> {
  const page = target.page();
  await point(target, options.offset);
  await page.waitForTimeout(180);
  await page.mouse.down({ button: options.button });
  await page.waitForTimeout(70);
  await page.mouse.up({ button: options.button });
  await page.waitForTimeout(options.pause ?? 450);
}

export async function doubleClick(page: Page, x: number, y: number): Promise<void> {
  await moveTo(page, x, y);
  await page.waitForTimeout(180);
  await page.mouse.dblclick(x, y);
  await page.waitForTimeout(400);
}

/** Drags with the mouse from the element to the point, at human speed. */
export async function drag(source: Locator, to: { x: number; y: number }): Promise<void> {
  const page = source.page();
  await point(source);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await moveTo(page, to.x, to.y);
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(400);
}

export async function type(page: Page, text: string, delay = 45): Promise<void> {
  await page.keyboard.type(text, { delay });
}

/** Marks the start or the end of the part of the video to keep (scripts/showcase.sh reads clip.json). */
export function clipMarks(info: TestInfo, name: string) {
  const begin = Date.now();
  const marks: { name: string; start?: number; end?: number } = { name };
  const save = () => {
    mkdirSync(info.outputDir, { recursive: true });
    writeFileSync(join(info.outputDir, "clip.json"), JSON.stringify(marks));
  };
  return {
    start: () => {
      marks.start = (Date.now() - begin) / 1000;
      save();
    },
    end: () => {
      marks.end = (Date.now() - begin) / 1000;
      save();
    },
  };
}
