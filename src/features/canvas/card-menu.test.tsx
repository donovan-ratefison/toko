// @vitest-environment jsdom
// Card menu (menu option A): the arrow keys, the search of a submenu, the entries for several cards and Send to computer.
// Herdr entries: card-menu-herdr.test.tsx.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import type { Card, CardKind, Tag } from "@/domain/types";
import { DropdownMenu, DropdownMenuContent } from "@/ui/dropdown-menu";
import { TooltipProvider } from "@/ui/tooltip";
import { CardMenuItems } from "./card-menu-items";
import type { MenuTarget } from "./menu-parts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// radix-ui positions the menu with ResizeObserver, missing in jsdom.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

const card = (id: string, kind: CardKind = "prompt") => ({ id, kind, status: "draft" }) as unknown as Card;
const target = (id: string, partial: Partial<MenuTarget> = {}): MenuTarget => ({ id, status: "draft", tags: [], remindAt: null, ...partial });

let root: Root | null = null;
let onDone: Mock;
let onOpenMove: Mock;

beforeEach(() => {
  onDone = vi.fn();
  onOpenMove = vi.fn();
  useAppStore.setState({
    cards: { c1: card("c1"), c2: card("c2"), r1: card("r1", "recipe") },
    frames: [],
    boards: [],
    board: null,
    robots: [],
    dockItems: [],
    settings: { ...useAppStore.getState().settings, copyFormat: "markdown", herdr: { ...DEFAULT_HERDR_SETTINGS, enabled: false, direct: { enabled: false, agents: [] } } },
    openInspector: vi.fn(),
    duplicateCards: vi.fn(async () => {}),
    archiveCards: vi.fn(async () => {}),
    restoreCards: vi.fn(async () => {}),
    requestDelete: vi.fn(),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function renderMenu(cardIds: string[], targets: MenuTarget[] = cardIds.map((id) => target(id))): void {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <TooltipProvider>
        <DropdownMenu open>
          <DropdownMenuContent>
            <CardMenuItems cardIds={cardIds} placementIds={cardIds.map((id) => `p-${id}`)} targets={targets} onOpenCreate={() => {}} onOpenReminder={() => {}} onOpenMove={onOpenMove} onDone={onDone} />
          </DropdownMenuContent>
        </DropdownMenu>
      </TooltipProvider>,
    ),
  );
}

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

function openSub(testId: string): HTMLElement {
  const trigger = find(testId);
  if (trigger === null) throw new Error(`No ${testId}`);
  act(() => {
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  const id = trigger.getAttribute("aria-controls");
  const content = id === null ? null : document.getElementById(id);
  if (content === null) throw new Error(`No content for ${testId}`);
  return content;
}

const findAll = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

function search(testId: string): HTMLInputElement {
  const input = find(testId);
  if (!(input instanceof HTMLInputElement)) throw new Error(`No ${testId}`);
  return input;
}

function press(target: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("card menu groups", () => {
  it("the left and right arrows move in a row", () => {
    renderMenu(["c1"]);
    const press = (key: string) =>
      act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    act(() => find("menu-edit")?.focus());
    press("ArrowRight");
    expect(document.activeElement).toBe(find("menu-focus"));
    press("ArrowLeft");
    press("ArrowLeft");
    expect(document.activeElement).toBe(find("menu-edit"));
    act(() => find("menu-archive")?.focus());
    press("ArrowRight");
    expect(document.activeElement).toBe(find("menu-delete"));
  });

  it("the search keeps the letters, ArrowDown goes to the first item, a letter on an item goes to the search", () => {
    useAppStore.setState({
      tags: [
        { id: "t1", name: "work", color: "blue" },
        { id: "t2", name: "home", color: "green" },
      ] as unknown as Tag[],
    });
    renderMenu(["c1"]);
    openSub("menu-tag");
    const input = search("menu-tag-search");
    act(() => input.focus());
    // A letter does not reach the Radix typeahead: the focus stays in the field.
    expect(press(input, "h").defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(input);
    // ArrowLeft moves the caret: the submenu stays open.
    press(input, "ArrowLeft");
    expect(find("menu-tag-search")).not.toBeNull();
    press(input, "ArrowDown");
    expect(document.activeElement).toBe(findAll("menu-tag-item")[0]);
    press(findAll("menu-tag-item")[0] as HTMLElement, "o");
    expect(document.activeElement).toBe(search("menu-tag-search"));
    expect(search("menu-tag-search").value).toBe("o");
    expect(findAll("menu-tag-item").map((item) => item.textContent)).toEqual(["work", "home"]);
  });

  it("Send to computer: one row per SSH host, even while Herdr is disabled; a host sends the cards", () => {
    const sendCards = vi.fn(async () => {});
    const hosts = [
      { id: "tower", label: "Tower", sshTarget: "tower", program: "herdr", recentFolders: [] },
      { id: "atlas", label: "atlas", sshTarget: "atlas", program: "herdr", recentFolders: [] },
    ];
    useAppStore.setState({ sendCards, settings: { ...useAppStore.getState().settings, herdr: { ...DEFAULT_HERDR_SETTINGS, enabled: false, remoteHosts: hosts } } });
    renderMenu(["c1", "c2"]);
    const content = openSub("menu-send-to-computer");
    const rows = [...content.querySelectorAll<HTMLElement>('[data-testid="menu-send-to-computer-item"]')];
    expect(rows.map((row) => row.textContent)).toEqual(["Tower", "atlas"]);
    act(() => rows[0]?.click());
    expect(sendCards).toHaveBeenCalledWith(["c1", "c2"], "tower");
    expect(onDone).toHaveBeenCalled();
  });
});
