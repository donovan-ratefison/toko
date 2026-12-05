// @vitest-environment jsdom
// useBoardHighlight keeps the same object between renders: the canvas rebuilds its nodes when it changes.
// A new object on each render looped ("Maximum update depth exceeded") and blanked the app on a highlight.
import { act, useReducer } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { useAppStore } from "@/app/store";
import { EMPTY_HIGHLIGHT_FACETS } from "@/domain/highlight";
import type { SearchHit } from "@/domain/types";
import { useBoardHighlight, type HighlightMatch } from "./use-board-highlight";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

it("returns the same match object until the highlight or its result changes", async () => {
  const seen: HighlightMatch[] = [];
  let rerender = () => {};
  function Probe() {
    const [, force] = useReducer((value: number) => value + 1, 0);
    rerender = force;
    seen.push(useBoardHighlight());
    return null;
  }
  useAppStore.setState({
    placements: [],
    queryCards: async () => [{ summary: { card: { id: "c1" } } } as unknown as SearchHit],
  });
  useAppStore.getState().setBoardHighlight({ ...EMPTY_HIGHLIGHT_FACETS, statuses: ["draft"] });
  root = createRoot(document.createElement("div"));
  act(() => root?.render(<Probe />));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  const active = seen.at(-1);
  expect(active?.active).toBe(true);
  act(() => rerender());
  act(() => rerender());
  expect(seen.at(-1)).toBe(active);
});
