// @vitest-environment jsdom
// Tags row of the card editor: the chips follow the card order, drag and drop and Alt+Left or Alt+Right move a chip.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import type { Tag } from "@/domain/types";
import { CardTagRow } from "./CardTagRow";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const tag = (id: string): Tag => ({ id, name: id, color: "blue", createdAt: "", style: null, favorite: false, position: 0 });

let root: Root | null = null;
let reorderCardTags: Mock<AppState["reorderCardTags"]>;

beforeEach(() => {
  reorderCardTags = vi.fn<AppState["reorderCardTags"]>().mockResolvedValue(undefined);
  // The store list is in name order: the row follows the order of tagIds.
  useAppStore.setState({ tags: [tag("a"), tag("b"), tag("c")], reorderCardTags });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function render(tagIds: string[]): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<CardTagRow cardId="card" tagIds={tagIds} />));
}

const chip = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="card-tag"][data-tag-id="${id}"]`)!;

/** jsdom has no DragEvent: a plain event with the fields the row reads. */
function drag(target: HTMLElement, type: string, clientX = 0): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { clientX, dataTransfer: { setData: vi.fn(), effectAllowed: "", dropEffect: "" } });
  act(() => {
    target.dispatchEvent(event);
  });
}

it("Alt+Left and Alt+Right move the focused chip; no call at the ends", async () => {
  await render(["a", "b", "c"]);
  const press = async (id: string, key: string) =>
    act(async () => {
      chip(id).dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }));
    });
  await press("c", "ArrowLeft");
  expect(reorderCardTags).toHaveBeenLastCalledWith("card", ["a", "c", "b"]);
  await press("a", "ArrowRight");
  expect(reorderCardTags).toHaveBeenLastCalledWith("card", ["b", "a", "c"]);
  reorderCardTags.mockClear();
  await press("a", "ArrowLeft");
  await press("c", "ArrowRight");
  expect(reorderCardTags).not.toHaveBeenCalled();
});

it("a drag shows the drop marker and a drop moves the chip", async () => {
  await render(["a", "b", "c"]);
  drag(chip("a"), "dragstart");
  // The rect is empty in jsdom: a positive clientX is on the right half of the chip.
  drag(chip("c"), "dragover", 10);
  expect(document.body.querySelectorAll('[data-testid="card-tag-drop"]')).toHaveLength(1);
  await act(async () => drag(chip("c"), "drop", 10));
  expect(reorderCardTags).toHaveBeenCalledWith("card", ["b", "c", "a"]);
  expect(document.body.querySelector('[data-testid="card-tag-drop"]')).toBeNull();
});

it("a drop next to the dragged chip changes nothing", async () => {
  await render(["a", "b", "c"]);
  drag(chip("b"), "dragstart");
  drag(chip("b"), "dragover", 10);
  expect(document.body.querySelector('[data-testid="card-tag-drop"]')).toBeNull();
  drag(chip("b"), "drop", 10);
  expect(reorderCardTags).not.toHaveBeenCalled();
});
