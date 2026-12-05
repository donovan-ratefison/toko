// @vitest-environment jsdom
// Tag picker: favorites first under headings, star toggle that does not pick the tag (change tag-styles R9).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { Tag } from "@/domain/types";
import { TagPicker } from "./TagPicker";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
// cmdk scrolls the selected item into view; jsdom has no scrollIntoView.
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {});

function tag(id: string, name: string, favorite = false): Tag {
  return { id, name, color: "blue", createdAt: "2026-10-20T00:00:00.000Z", style: null, favorite, position: 0 };
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("TagPicker", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root;
  const setTagFavorite = vi.fn(async () => {});
  const addTag = vi.fn(async () => {});
  const removeTag = vi.fn(async () => {});

  beforeEach(() => {
    vi.clearAllMocks();
    root = createRoot(container);
  });

  async function open(tags: Tag[], props: { cardIds?: string[]; onPickTag?: (tag: Tag) => void } = {}): Promise<void> {
    useAppStore.setState({ tags, setTagFavorite, addTag, removeTag });
    await act(async () => {
      root.render(
        <TagPicker activeTagIds={[]} {...props}>
          <button type="button" data-testid="open-picker">
            Tags
          </button>
        </TagPicker>,
      );
    });
    await act(async () => {
      document.body.querySelector('[data-testid="open-picker"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
  }

  it("the star toggles the favorite and does not pick the tag", async () => {
    const onPickTag = vi.fn();
    await open([tag("t1", "alpha"), tag("t2", "beta", true)], { onPickTag });
    const stars = Array.from(document.body.querySelectorAll('[data-testid="tag-favorite-toggle"]')) as HTMLButtonElement[];
    expect(stars.map((star) => star.getAttribute("aria-label"))).toEqual(["Remove from favorites", "Add to favorites"]);

    await act(async () => {
      stars[1].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(setTagFavorite).toHaveBeenCalledWith("t1", true);
    await act(async () => {
      stars[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(onPickTag).not.toHaveBeenCalled();

    // Control: a click on the row itself picks the tag.
    await act(async () => {
      document.body.querySelector('[data-testid="tag-option"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onPickTag).toHaveBeenCalledTimes(1);
  });

  it("after a star click the focus goes back to the search field, and Escape closes only the picker", async () => {
    await open([tag("t1", "alpha")], { cardIds: ["c1"] });
    const star = document.body.querySelector('[data-testid="tag-favorite-toggle"]') as HTMLButtonElement;
    star.focus();
    await act(async () => {
      star.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(document.body.querySelector("[cmdk-input]"));
    // The global shortcuts listen on window: Escape must not reach them.
    const globalKeys = vi.fn();
    window.addEventListener("keydown", globalKeys);
    await act(async () => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await flush();
    window.removeEventListener("keydown", globalKeys);
    expect(document.body.querySelector('[data-testid="tag-picker"]')).toBeNull();
    expect(globalKeys).not.toHaveBeenCalled();
  });
});
