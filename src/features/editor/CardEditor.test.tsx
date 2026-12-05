// @vitest-environment jsdom
// Autosave of the card editor: every change reaches the repositories and comes back after a reload.
import type { Editor } from "@tiptap/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { createMemoryRepositories } from "@/data/memory/repositories";
import type { Repositories } from "@/data/repositories";
import type { Card, JsonDoc } from "@/domain/types";
import { useCardDetails } from "@/features/inspector/use-card-details";
import { CardEditor } from "./CardEditor";
import { docToMarkdown, markdownToDoc } from "./markdown";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("sonner", () => ({ toast: vi.fn() }));

/** The inspector and the focus mode: the card comes from the store. */
function StoreHost({ cardId }: { cardId: string }) {
  const card = useAppStore((s) => s.cards[cardId]);
  const updateCardBody = useAppStore((s) => s.updateCardBody);
  if (card === undefined) return null;
  return <CardEditor key={card.id} card={card} toolbar={false} onChange={(doc, md) => updateCardBody(card.id, doc, md)} />;
}

/** The floating editor: the card comes from useCardDetails, reloaded after each write. */
function DetailsHost({ cardId }: { cardId: string }) {
  const card = useCardDetails(cardId)?.summary.card;
  const updateCardBody = useAppStore((s) => s.updateCardBody);
  if (card === undefined) return null;
  return <CardEditor key={card.id} card={card} toolbar={false} onChange={(doc, md) => updateCardBody(card.id, doc, md)} />;
}

let repos: Repositories;
let container: HTMLDivElement;
let root: Root;

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Seeds one card and mounts the hosts; the editor is ready (its create event ran). */
async function mount(markdown: string, hosts: ("store" | "details")[] = ["store"]): Promise<Card> {
  const card = await repos.cards.create({ bodyDoc: markdownToDoc(markdown), bodyMd: markdown });
  useAppStore.setState({ repos, cards: { [card.id]: card }, saveState: "saved" });
  await act(async () => {
    root.render(
      <>
        {hosts.map((host) =>
          host === "store" ? <StoreHost key={host} cardId={card.id} /> : <DetailsHost key={host} cardId={card.id} />,
        )}
      </>,
    );
  });
  await wait(10);
  return card;
}

function editors(): Editor[] {
  return [...container.querySelectorAll('[data-testid="card-editor"]')].map((dom) => (dom as unknown as { editor: Editor }).editor);
}

function press(editor: Editor, key: string, shiftKey = false): void {
  editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }));
}

function markdownOf(editor: Editor): string {
  return docToMarkdown(editor.getJSON() as JsonDoc).trimEnd();
}

async function saved(cardId: string): Promise<Card> {
  const card = await repos.cards.get(cardId);
  if (card === null) throw new Error("card not found");
  return card;
}

/** Unmounts the editor, reads the card back from the repositories and shows it in a new editor. */
async function reload(cardId: string): Promise<Editor> {
  await act(async () => {
    root.render(null);
  });
  await wait(10);
  useAppStore.setState({ cards: { [cardId]: await saved(cardId) } });
  await act(async () => {
    root.render(<StoreHost cardId={cardId} />);
  });
  await wait(10);
  return editors()[0];
}

/** After the debounced write: the repositories hold the text, and a reload shows the same document. */
async function expectSavedAndShown(card: Card, editor: Editor, markdown: string): Promise<void> {
  const shown = editor.getJSON();
  await wait(500);
  const stored = await saved(card.id);
  expect(stored.bodyMd.trimEnd()).toBe(markdown);
  expect(stored.bodyDoc).toEqual(shown);
  const reloaded = await reload(card.id);
  expect(reloaded.getJSON()).toEqual(shown);
  expect(markdownOf(reloaded)).toBe(markdown);
}

beforeEach(() => {
  vi.useFakeTimers();
  repos = createMemoryRepositories();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  await vi.runOnlyPendingTimersAsync();
  container.remove();
  vi.useRealTimers();
});

describe("delete a selection", () => {
  it("text typed just before the list item is emptied", async () => {
    const card = await mount("Intro\n\n- one\n- two");
    const [editor] = editors();
    editor.commands.insertContentAt(6, " added");
    editor.commands.setTextSelection({ from: 23, to: 26 });
    press(editor, "Backspace");
    await expectSavedAndShown(card, editor, "Intro added\n\n- one");
  });
});

describe("Enter then Tab in a list", () => {
  it("bullet list: new empty item, indented", async () => {
    const card = await mount("- one\n- two");
    const [editor] = editors();
    editor.commands.insertContentAt(13, " more");
    editor.commands.setTextSelection(18);
    press(editor, "Enter");
    press(editor, "Tab");
    expect(JSON.stringify(editor.getJSON())).toContain('"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]');
    await expectSavedAndShown(card, editor, "- one\n- two more");
  });

  it("ordered list: Enter, Tab, then Shift+Tab", async () => {
    const card = await mount("1. one\n2. two");
    const [editor] = editors();
    editor.commands.setTextSelection(13);
    press(editor, "Enter");
    press(editor, "Tab");
    await expectSavedAndShown(card, editor, "1. one\n2. two");
    const [again] = editors();
    // The new empty item: inside the nested list, after "two".
    again.commands.setTextSelection(17);
    press(again, "Tab", true);
    again.commands.insertContent("three");
    await expectSavedAndShown(card, again, "1. one\n2. two\n3. three");
  });
});

describe("flush before the debounce", () => {
  it("typing then an immediate blur writes at once", async () => {
    const card = await mount("Draft");
    const [editor] = editors();
    editor.commands.insertContentAt(6, " now");
    editor.view.dom.dispatchEvent(new FocusEvent("blur"));
    await wait(0);
    expect((await saved(card.id)).bodyMd).toBe("Draft now");
  });

  it("typing then an immediate unmount (board switch) writes", async () => {
    const card = await mount("Draft");
    const [editor] = editors();
    editor.commands.insertContentAt(6, " gone");
    await act(async () => {
      root.render(null);
    });
    await wait(10);
    expect((await saved(card.id)).bodyMd).toBe("Draft gone");
  });

  it("the page gets hidden, or unloads", async () => {
    const card = await mount("Draft");
    const [editor] = editors();
    editor.commands.insertContentAt(6, " hidden");
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await wait(0);
    expect((await saved(card.id)).bodyMd).toBe("Draft hidden");
    editor.commands.insertContent(" closed");
    window.dispatchEvent(new Event("pagehide"));
    await wait(0);
    expect((await saved(card.id)).bodyMd).toBe("Draft hidden closed");
  });
});

describe("two editors of the same card", () => {
  it("the inspector follows the floating editor and never writes its old text back", async () => {
    const card = await mount("Shared", ["store", "details"]);
    const [inspector, floating] = editors();
    floating.commands.insertContentAt(7, " text");
    await wait(500);
    expect(markdownOf(inspector)).toBe("Shared text");
    inspector.view.dom.dispatchEvent(new FocusEvent("blur"));
    await act(async () => {
      root.render(null);
    });
    await wait(10);
    expect((await saved(card.id)).bodyMd).toBe("Shared text");
  });
});

describe("slow writes", () => {
  /** updateBody waits delayOf(call) ms: without a queue the first write lands after the second one, like two SQLite connections. */
  function slowWrites(delayOf: (call: number) => number): void {
    let calls = 0;
    const slow: Repositories = {
      ...repos,
      cards: {
        ...repos.cards,
        async updateBody(id, bodyDoc, bodyMd) {
          calls += 1;
          await new Promise((resolve) => setTimeout(resolve, delayOf(calls)));
          return repos.cards.updateBody(id, bodyDoc, bodyMd);
        },
      },
    };
    useAppStore.setState({ repos: slow });
  }

  it("an older write never lands after a newer one, and never replaces newer text in the editor", async () => {
    const card = await mount("A");
    slowWrites((call) => (call === 1 ? 1000 : 0));
    const [editor] = editors();
    editor.commands.insertContentAt(2, "b");
    await wait(450);
    editor.commands.insertContent("c");
    editor.view.dom.dispatchEvent(new FocusEvent("blur"));
    await wait(1500);
    expect((await saved(card.id)).bodyMd).toBe("Abc");
    expect(markdownOf(editor)).toBe("Abc");
  });

  it("the echo of an older write does not undo newer text that the user keeps editing", async () => {
    const card = await mount("A");
    slowWrites(() => 1000);
    const [editor] = editors();
    editor.commands.insertContentAt(2, "b");
    await wait(450);
    editor.commands.insertContent("c");
    editor.view.dom.dispatchEvent(new FocusEvent("blur"));
    // The first write ("Ab") is done, the second one ("Abc") runs.
    await wait(1000);
    expect(markdownOf(editor)).toBe("Abc");
    editor.commands.insertContent("d");
    await wait(3000);
    expect((await saved(card.id)).bodyMd).toBe("Abcd");
    expect(markdownOf(editor)).toBe("Abcd");
  });

  it("shows saved only when the last write is done and no edit waits", async () => {
    await mount("A");
    slowWrites((call) => (call === 1 ? 1000 : 0));
    const [editor] = editors();
    editor.commands.insertContentAt(2, "b");
    await wait(450);
    expect(useAppStore.getState().saveState).toBe("saving");
    editor.commands.insertContent("c");
    await wait(300);
    expect(useAppStore.getState().saveState).toBe("pending");
    await wait(250);
    expect(useAppStore.getState().saveState).toBe("saving");
    await wait(500);
    expect(useAppStore.getState().saveState).toBe("saved");
  });
});
