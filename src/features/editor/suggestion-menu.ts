import type { ComponentType } from "react";
import type { PluginKey } from "@tiptap/pm/state";
import { computePosition, flip, offset, shift } from "@floating-ui/dom";
import { ReactRenderer } from "@tiptap/react";
import { exitSuggestion, type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";

const OFFSET_PX = 6;

/** Props of a popup menu rendered by ReactRenderer (slash menu, note mention menu). */
export interface SuggestionMenuProps<I> {
  items: I[];
  selectedIndex: number;
  onSelect: (item: I) => void;
}

export interface SuggestionMenuOptions<I> {
  menu: ComponentType<SuggestionMenuProps<I>>;
  /** The key of the Suggestion plugin, for exitSuggestion (Escape). */
  pluginKey: PluginKey;
  /** true: the menu closes for this query when it has no item. */
  closeWhenEmpty?: (query: string) => boolean;
}

/** Mutable state of the currently open menu. */
interface MenuSession<I> {
  component: ReactRenderer | null;
  items: I[];
  selectedIndex: number;
  latest: SuggestionProps<I> | null;
}

/** Handlers returned by the Suggestion render option. */
export interface SuggestionMenuHandlers<I> {
  onStart: (props: SuggestionProps<I>) => void;
  onUpdate: (props: SuggestionProps<I>) => void;
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
  onExit: (props: SuggestionProps<I>) => void;
}

function applyProps<I>(session: MenuSession<I>): void {
  session.component?.updateProps({ items: session.items, selectedIndex: session.selectedIndex });
}

function positionPopup<I>(session: MenuSession<I>): void {
  const clientRect = session.latest?.clientRect;
  const popup = session.component?.element;
  if (clientRect == null || popup === undefined) return;
  const rect = clientRect();
  if (rect === null) return;
  void computePosition({ getBoundingClientRect: () => rect }, popup, {
    placement: "bottom-start",
    middleware: [offset(OFFSET_PX), flip(), shift()],
  }).then(({ x, y }) => {
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
  });
}

function mount<I>(session: MenuSession<I>, options: SuggestionMenuOptions<I>, props: SuggestionProps<I>): void {
  session.component = new ReactRenderer(options.menu, {
    editor: props.editor,
    props: {
      items: session.items,
      selectedIndex: session.selectedIndex,
      onSelect: (item: I) => session.latest?.command(item),
    },
  });
  const popup = session.component.element;
  popup.style.position = "fixed";
  popup.style.inset = "0 auto auto 0";
  popup.style.zIndex = "50";
  // A click on an item must not take the focus from the editor: the text typed next would go to the page.
  popup.addEventListener("mousedown", (event) => event.preventDefault());
  document.body.appendChild(popup);
}

function onKeyDown<I>(session: MenuSession<I>, pluginKey: PluginKey, { event }: SuggestionKeyDownProps): boolean {
  // Handled keys do not reach the global shortcuts (Escape would close focus mode).
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    const count = session.items.length;
    if (count > 0) {
      const step = event.key === "ArrowDown" ? 1 : count - 1;
      session.selectedIndex = (session.selectedIndex + step) % count;
      applyProps(session);
    }
    event.stopPropagation();
    return true;
  }
  if (event.key === "Enter" || event.key === "Tab") {
    const item = session.items[session.selectedIndex];
    if (item === undefined) return false;
    session.latest?.command(item);
    event.stopPropagation();
    return true;
  }
  if (event.key === "Escape") {
    const view = session.latest?.editor.view;
    if (view === undefined) return false;
    exitSuggestion(view, pluginKey);
    event.stopPropagation();
    return true;
  }
  return false;
}

/**
 * Render option of a Suggestion plugin: a popup under the cursor, Up/Down to move,
 * Enter or Tab to pick, Escape to close and keep the typed text. The popup shows
 * after the first answer of items(): a slow search does not flash an empty menu.
 */
export function suggestionMenu<I>(options: SuggestionMenuOptions<I>): () => SuggestionMenuHandlers<I> {
  return () => {
    const session: MenuSession<I> = { component: null, items: [], selectedIndex: 0, latest: null };
    const update = (props: SuggestionProps<I>) => {
      session.latest = props;
      // While items() runs, the menu keeps the previous items.
      if (props.loading === true) return;
      if (props.items.length === 0 && options.closeWhenEmpty?.(props.query) === true) {
        exitSuggestion(props.editor.view, options.pluginKey);
        return;
      }
      session.items = props.items;
      session.selectedIndex = 0;
      if (session.component === null) mount(session, options, props);
      else applyProps(session);
      positionPopup(session);
    };
    return {
      onStart: update,
      onUpdate: update,
      onKeyDown: (props) => onKeyDown(session, options.pluginKey, props),
      onExit() {
        session.component?.destroy();
        session.component = null;
        session.latest = null;
        session.items = [];
      },
    };
  };
}
