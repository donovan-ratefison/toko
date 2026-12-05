// @vitest-environment jsdom
// Settings > Tags (change tag-styles): list by position, selection, slot tiles, preset, reset, favorite,
// rename, keyboard reorder, search and sort.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import { TAG_STYLE_PRESETS } from "@/domain/tag-style";
import type { Tag } from "@/domain/types";
import { TagsTab } from "./TagsTab";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;

const DONE = TAG_STYLE_PRESETS.find((preset) => preset.id === "done")!.style;

const tag = (id: string, position: number, style: Tag["style"] = null): Tag => ({
  id,
  name: id,
  color: "blue",
  createdAt: "",
  style,
  favorite: false,
  position,
});

let root: Root | null = null;
let setTagStyle: Mock<AppState["setTagStyle"]>;
let updateTagStyle: Mock<AppState["updateTagStyle"]>;
let setTagFavorite: Mock<AppState["setTagFavorite"]>;
let reorderTags: Mock<AppState["reorderTags"]>;
let renameTag: Mock<AppState["renameTag"]>;

beforeEach(() => {
  localStorage.clear();
  setTagStyle = vi.fn<AppState["setTagStyle"]>().mockResolvedValue(undefined);
  updateTagStyle = vi.fn<AppState["updateTagStyle"]>().mockResolvedValue(undefined);
  setTagFavorite = vi.fn<AppState["setTagFavorite"]>().mockResolvedValue(undefined);
  reorderTags = vi.fn<AppState["reorderTags"]>().mockResolvedValue(undefined);
  renameTag = vi.fn<AppState["renameTag"]>().mockResolvedValue(undefined);
  // Name order differs from position order: the list follows the position.
  useAppStore.setState({
    tags: [tag("alpha", 2), tag("done", 0, DONE), tag("mail", 1)],
    tagCounts: { done: 4 },
    setTagStyle,
    updateTagStyle,
    setTagFavorite,
    reorderTags,
    renameTag,
    setTagColor: vi.fn<AppState["setTagColor"]>().mockResolvedValue(undefined),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<TagsTab />));
}

const one = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
const row = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="tags-row"][data-tag-id="${id}"]`)!;
const selectButton = (id: string) => row(id).querySelector<HTMLElement>('[data-testid="tags-row-select"]')!;
const tile = (slot: string, value: string) =>
  document.body.querySelector<HTMLElement>(`[data-testid="tag-style-tile"][data-slot="${slot}"][data-value="${value}"]`)!;
const nameInput = () => one("tag-name-input") as HTMLInputElement;

async function press(element: HTMLElement, key: string, init: KeyboardEventInit = {}): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
  });
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => element.click());
}

async function type(input: HTMLInputElement, text: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("TagsTab", () => {
  it("sends only the changed slot, so the store keeps the other slots", async () => {
    await render();
    expect(tile("mark", "stamp").getAttribute("aria-checked")).toBe("true");
    await click(tile("silhouette", "ticket"));
    expect(updateTagStyle).toHaveBeenCalledWith("done", { silhouette: "ticket" });
    await click(one("tag-style-halo"));
    expect(updateTagStyle).toHaveBeenLastCalledWith("done", { halo: true });
    expect(setTagStyle).not.toHaveBeenCalled();
  });

  it("the arrow keys start from the focused tile, also when the store is late", async () => {
    await render();
    await click(selectButton("mail"));
    expect(tile("silhouette", "none").getAttribute("aria-checked")).toBe("true");
    await press(tile("silhouette", "none"), "ArrowRight");
    expect(updateTagStyle).toHaveBeenCalledWith("mail", { silhouette: "note" });
    // The mock does not write: the checked tile is still "none", the focus is on "note".
    expect(document.activeElement).toBe(tile("silhouette", "note"));
    await press(tile("silhouette", "note"), "ArrowRight");
    expect(updateTagStyle).toHaveBeenLastCalledWith("mail", { silhouette: "bubble-left" });
  });

  it("the star reads the flag in the store at click time, not in an older render", async () => {
    await render();
    const star = row("mail").querySelector<HTMLElement>('[data-testid="tags-row-favorite"]')!;
    // Inside one act the row does not render again: the click sees the old props.
    await act(async () => {
      useAppStore.setState({ tags: [tag("alpha", 2), tag("done", 0, DONE), { ...tag("mail", 1), favorite: true }] });
      star.click();
    });
    expect(setTagFavorite).toHaveBeenCalledWith("mail", false);
  });

  it("after Enter, the new name shows and the field keeps the focus; a blur during the rename does not rename again", async () => {
    let finish = () => {};
    renameTag.mockImplementation(
      (id, name) =>
        new Promise<void>((resolve) => {
          finish = () => {
            useAppStore.setState({ tags: useAppStore.getState().tags.map((item) => (item.id === id ? { ...item, name } : item)) });
            resolve();
          };
        }),
    );
    await render();
    nameInput().focus();
    await type(nameInput(), "finished");
    await press(nameInput(), "Enter");
    await act(async () => nameInput().dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    await act(async () => finish());
    expect(renameTag).toHaveBeenCalledTimes(1);
    expect(nameInput().value).toBe("finished");
    expect(document.activeElement).toBe(nameInput());
  });

  it("renames on Enter, and Escape puts the name back", async () => {
    await render();
    await type(nameInput(), "finished");
    await press(nameInput(), "Escape");
    expect(nameInput().value).toBe("done");
    await type(nameInput(), "finished");
    await press(nameInput(), "Enter");
    expect(renameTag).toHaveBeenCalledWith("done", "finished");
  });

  it("moves a tag with Alt and the arrow keys", async () => {
    await render();
    await press(selectButton("done"), "ArrowDown", { altKey: true });
    expect(reorderTags).toHaveBeenCalledWith(["mail", "done", "alpha"]);
    await press(selectButton("done"), "ArrowUp", { altKey: true });
    expect(reorderTags).toHaveBeenCalledTimes(1);
  });
});
