// @vitest-environment jsdom
// mods/sdk/ui.js: toko.ui.menu, toko.ui.key, toko.ui.popover, toko.markdown and toko.canvas. ui.js needs window.toko:
// the test gives a small stand-in, as toko.js is not needed here.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import uiSource from "../../../mods/sdk/ui.js?raw";

interface Ui {
  menu(x: number, y: number, items: { label: string; disabled?: boolean; danger?: boolean; icon?: string; onSelect?: () => void }[]): { el: HTMLElement; close(): void };
  key(keys: string, fn: (event: KeyboardEvent) => void): () => void;
  popover(anchor: HTMLElement, content: Node | string, options?: { placement?: string; onClose?: () => void }): { el: HTMLElement; close(): void };
  icon(name: string, options?: { size?: number }): SVGElement;
  toast(text: string, options?: { error?: boolean }): HTMLElement;
}
interface Toko {
  ui: Ui;
  markdown(text: string): string;
  canvas(el: HTMLCanvasElement, options: { fps?: number; draw(ctx: unknown, frame: unknown): void; resize?(size: unknown): void }): {
    start(): void;
    stop(): void;
    size: { width: number; height: number; ratio: number };
  };
}

let toko: Toko;

beforeAll(() => {
  (window as unknown as { toko: object }).toko = {};
  new Function(uiSource)();
  toko = (window as unknown as { toko: Toko }).toko;
});

afterAll(() => {
  vi.restoreAllMocks();
});

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));

describe("toko.ui", () => {
  it("menu: roles, focus on the first active item, arrows skip a disabled item, Enter selects", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const picked: string[] = [];
    const items = ["Open", "Pin", "Delete"].map((label) => ({ label, onSelect: () => picked.push(label) }));
    const { el } = toko.ui.menu(10, 10, [items[0], { ...items[1], disabled: true }, { ...items[2], danger: true, icon: "trash" }]);
    expect(el.getAttribute("role")).toBe("menu");
    const buttons = [...el.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Open", "Pin", "Delete"]);
    expect(document.activeElement).toBe(buttons[0]);
    press(document.activeElement!, "ArrowDown");
    expect(document.activeElement).toBe(buttons[2]);
    press(document.activeElement!, "ArrowDown");
    expect(document.activeElement).toBe(buttons[0]);
    press(document.activeElement!, "ArrowUp");
    press(document.activeElement!, "Enter");
    expect(picked).toEqual(["Delete"]);
    expect(el.isConnected).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it("menu: Escape and a click outside close it", () => {
    const selected = vi.fn();
    const first = toko.ui.menu(0, 0, [{ label: "Open", onSelect: selected }]);
    press(document.activeElement!, "Escape");
    expect(first.el.isConnected).toBe(false);
    const second = toko.ui.menu(0, 0, [{ label: "Open", onSelect: selected }]);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(second.el.isConnected).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });

  it("key: an Escape that closed a menu does not run the Escape shortcut of the mod", () => {
    const escape = vi.fn();
    const stop = toko.ui.key("Escape", escape);
    const menu = toko.ui.menu(0, 0, [{ label: "Open", onSelect: vi.fn() }]);
    press(document.activeElement!, "Escape");
    expect(menu.el.isConnected).toBe(false);
    expect(escape).not.toHaveBeenCalled();
    press(document.body, "Escape");
    expect(escape).toHaveBeenCalledTimes(1);
    stop();
  });

  it("key: runs outside a text field, not inside; modifiers must match", () => {
    const fn = vi.fn();
    const stop = toko.ui.key("f", fn);
    const shift = vi.fn();
    toko.ui.key("shift+a", shift);
    press(document.body, "f");
    press(document.body, "f", { ctrlKey: true });
    const input = document.createElement("input");
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    document.body.append(input, editor);
    press(input, "f");
    press(editor, "f");
    expect(fn).toHaveBeenCalledTimes(1);
    press(document.body, "a");
    press(document.body, "A", { shiftKey: true });
    expect(shift).toHaveBeenCalledTimes(1);
    stop();
    press(document.body, "f");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("popover: aria-expanded on the anchor, Escape closes and gives the focus back", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const onClose = vi.fn();
    const field = document.createElement("input");
    const { el } = toko.ui.popover(anchor, field, { onClose });
    expect(el.className).toBe("tk-pop");
    expect(anchor.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(field);
    press(field, "Escape");
    expect(el.isConnected).toBe(false);
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(anchor);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("toko.markdown", () => {
  it("escapes the text first: a script tag stays text", () => {
    const html = toko.markdown('<script>alert("x")</script> and <img src=x onerror=alert(1)>');
    expect(html).toBe("<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; and &lt;img src=x onerror=alert(1)&gt;</p>");
  });

  it("links: http(s) only", () => {
    expect(toko.markdown("[docs](https://example.com/a?b=1&c=2)")).toBe(
      '<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener">docs</a></p>',
    );
    expect(toko.markdown("[click](javascript:alert(1))")).not.toContain("href");
    expect(toko.markdown('[x](https://a.com" onclick="y)')).not.toContain('" onclick');
  });

  it("code, bold, italic, headings, lists and paragraphs", () => {
    const html = toko.markdown("# Title\n\nSome **bold** and *it* with `a **b** <c>`.\nNext line\n\n- one\n- two\n1. first\n\n```\n<x> **y**\n```");
    expect(html).toBe(
      "<h1>Title</h1><p>Some <strong>bold</strong> and <em>it</em> with <code>a **b** &lt;c&gt;</code>.<br>Next line</p>" +
        "<ul><li>one</li><li>two</li></ul><ol><li>first</li></ol><pre><code>&lt;x&gt; **y**</code></pre>",
    );
  });
});

describe("toko.canvas", () => {
  it("sizes the canvas with the pixel ratio, and keeps the old size when the frame is hidden (size 0)", () => {
    const ctx = { setTransform: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 });
    const el = document.createElement("canvas");
    let width = 300;
    let height = 150;
    Object.defineProperty(el, "clientWidth", { get: () => width });
    Object.defineProperty(el, "clientHeight", { get: () => height });
    const resize = vi.fn();
    const loop = toko.canvas(el, { draw: vi.fn(), resize });
    expect(loop.size).toEqual({ width: 300, height: 150, ratio: 2 });
    expect([el.width, el.height]).toEqual([600, 300]);
    width = 0;
    height = 0;
    window.dispatchEvent(new Event("resize"));
    expect(loop.size).toEqual({ width: 300, height: 150, ratio: 2 });
    expect(el.width).toBe(600);
    width = 400;
    height = 200;
    window.dispatchEvent(new Event("resize"));
    expect(loop.size.width).toBe(400);
    expect(resize).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("gives the first frame a dt of 1 / fps, never 0 (a mod divides by dt)", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: vi.fn() } as never);
    let next: FrameRequestCallback = () => undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((fn) => ((next = fn), 1));
    const el = document.createElement("canvas");
    Object.defineProperty(el, "clientWidth", { value: 300 });
    Object.defineProperty(el, "clientHeight", { value: 150 });
    const draw = vi.fn();
    const loop = toko.canvas(el, { fps: 20, draw });
    next(1000);
    expect(draw.mock.calls[0][1]).toMatchObject({ dt: 0.05, time: 0.05 });
    loop.stop();
  });

  it("does not draw while toko.hidden is true (Toko hides the mod)", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: vi.fn() } as never);
    let next: FrameRequestCallback = () => undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((fn) => ((next = fn), 1));
    const el = document.createElement("canvas");
    Object.defineProperty(el, "clientWidth", { value: 300 });
    Object.defineProperty(el, "clientHeight", { value: 150 });
    const draw = vi.fn();
    const loop = toko.canvas(el, { fps: 20, draw });
    (toko as unknown as { hidden: boolean }).hidden = true;
    next(1000);
    next(2000);
    expect(draw).not.toHaveBeenCalled();
    (toko as unknown as { hidden: boolean }).hidden = false;
    next(3000);
    expect(draw).toHaveBeenCalledTimes(1);
    loop.stop();
  });
});
