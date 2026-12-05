// @vitest-environment jsdom
// The mods that are not a view (change view-mods, phase 4): the skin link, the overlay, the card frames and their
// limit on a board.
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReactFlowProvider } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import type { ModInfo } from "@/domain/mods";
import type { Card, Placement, Tag } from "@/domain/types";
import { platform } from "@/platform";
import { CardNode } from "@/features/canvas/CardNode";
import { CARD_FRAME_LIMIT, cardModsOf } from "./card-mods";
import { ModSkin } from "./ModLayers";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const modInfo = (id: string, kind: string, patch: Partial<ModInfo> = {}): ModInfo => ({
  id,
  name: id,
  version: "0.1.0",
  kind,
  entry: kind === "skin" ? "style.css" : "index.html",
  description: "",
  permissions: [],
  commands: [],
  phone: false,
  immersive: false,
  cardTag: kind === "card" ? "chart" : null,
  window: null,
  error: null,
  ...patch,
});

let root: Root | null = null;

async function render(node: React.ReactNode): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(node));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const links = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[data-mod="neon"]')].map((link) => link.getAttribute("href"));

describe("ModSkin", () => {
  it("adds a stylesheet link, reloads it on a new stamp and removes it on unmount", async () => {
    vi.useFakeTimers();
    let stamp = 5;
    vi.spyOn(platform.mods, "stamp").mockImplementation(async () => stamp);
    await render(<ModSkin mod={modInfo("neon", "skin")} />);
    expect(links()).toEqual(["toko-mod://localhost/neon/style.css?v=0"]);
    expect(document.head.querySelector('link[data-mod="neon"]')?.getAttribute("rel")).toBe("stylesheet");
    await act(async () => vi.advanceTimersByTimeAsync(700));
    stamp = 9;
    await act(async () => vi.advanceTimersByTimeAsync(700));
    expect(links()).toEqual(["toko-mod://localhost/neon/style.css?v=9"]);
    act(() => root?.unmount());
    root = null;
    expect(links()).toEqual([]);
  });
});

const card = (id: string): Card => ({
  id,
  kind: "prompt",
  title: `Card ${id}`,
  titleIsAuto: false,
  bodyDoc: { type: "doc", content: [] },
  bodyMd: "Text of the card",
  status: "draft",
  color: null,
  rating: null,
  remindAt: null,
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
  archivedAt: null,
});

const CHART_TAG: Tag = { id: "t-chart", name: "Chart", color: "zinc", createdAt: "2026-11-01T10:00:00Z", style: null, favorite: false, position: 0 };

function boardState(count: number, patch: Partial<AppState> = {}): Pick<AppState, "placements" | "cards" | "settings" | "board" | "cardTags" | "tags" | "modsOn" | "modsHidden"> {
  const ids = Array.from({ length: count }, (_, index) => `c-${index}`);
  return {
    placements: ids.map((cardId) => ({ id: `p-${cardId}`, cardId }) as Placement),
    cards: Object.fromEntries(ids.map((id) => [id, card(id)])),
    settings: useAppStore.getState().settings,
    board: null,
    cardTags: Object.fromEntries(ids.map((id) => [id, [CHART_TAG.id]])),
    tags: [CHART_TAG],
    modsOn: [modInfo("chart", "card")],
    modsHidden: false,
    ...patch,
  };
}

describe("card mods", () => {
  it("at most CARD_FRAME_LIMIT cards, in placement order; none when the mods are hidden", () => {
    const shown = cardModsOf(boardState(15));
    expect(shown.size).toBe(CARD_FRAME_LIMIT);
    expect([...shown.keys()].at(-1)).toBe("c-11");
    expect(cardModsOf(boardState(15, { modsHidden: true })).size).toBe(0);
    expect(cardModsOf(boardState(3, { modsOn: [modInfo("chart", "card", { cardTag: "other" })] })).size).toBe(0);
  });

  it("the same Map while the inputs do not change", () => {
    const state = boardState(2);
    expect(cardModsOf(state)).toBe(cardModsOf({ ...state }));
  });

  const nodeProps = (selected: boolean) =>
    ({
      id: "p-c-0",
      selected,
      data: { card: card("c-0"), tags: [CHART_TAG], commentCount: 0, boardCount: 1, order: null, imageCount: 0, robotBadge: null, runPending: false, expanded: false, width: 240, highlight: null, highlightColor: null },
    }) as unknown as ComponentProps<typeof CardNode>;

  beforeEach(() => {
    useAppStore.setState(boardState(1));
  });

  it("a card with the tag shows the frame in place of the text; the pointer reaches it only when selected", async () => {
    await render(
      <ReactFlowProvider>
        <CardNode {...nodeProps(false)} />
      </ReactFlowProvider>,
    );
    const frame = () => document.querySelector<HTMLIFrameElement>('[data-testid="mod-frame"]');
    expect(frame()?.getAttribute("src")).toBe("toko-mod://localhost/chart/index.html");
    expect(frame()?.style.pointerEvents).toBe("none");
    expect(document.body.textContent).not.toContain("Text of the card");
    await act(async () =>
      root?.render(
        <ReactFlowProvider>
          <CardNode {...nodeProps(true)} />
        </ReactFlowProvider>,
      ),
    );
    expect(frame()?.style.pointerEvents).toBe("");
    act(() => useAppStore.setState({ modsHidden: true }));
    expect(frame()).toBeNull();
    expect(document.body.textContent).toContain("Text of the card");
  });
});
