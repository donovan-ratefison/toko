import type { Plugin } from "@tiptap/pm/state";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";
import { useAppStore } from "@/app/store";
import { CARD_HREF, cardLabel } from "@/domain/library-export";
import type { Board, Card, SearchHit } from "@/domain/types";
import { NoteMentionMenu } from "./NoteMentionMenu";
import type { SlashEditor } from "./slash-items";
import { suggestionMenu } from "./suggestion-menu";

const ITEM_LIMIT = 8;
// Recipes and the edited card are removed after the query: ask for more hits than shown.
const QUERY_LIMIT = 20;
const QUERY_MAX = 60;

export const noteMentionPluginKey = new PluginKey("noteMention");

export interface NoteMentionItem {
  card: Card;
  /** Name of the first board of the card, null for an unplaced card. */
  boardName: string | null;
}

/** Prompt cards of the hits, not archived, without the edited card, 8 at most. */
export function noteMentionItems(hits: SearchHit[], currentCardId: string, boards: Board[]): NoteMentionItem[] {
  return hits
    .filter(({ summary: { card } }) => card.kind === "prompt" && card.archivedAt === null && card.id !== currentCardId)
    .slice(0, ITEM_LIMIT)
    .map(({ summary }) => ({
      card: summary.card,
      boardName: boards.find((board) => board.id === summary.boardIds[0])?.name ?? null,
    }));
}

/** The text of the inserted link: "<board name>/<card label>", or the card label alone for an unplaced card. */
export function noteMentionLabel({ card, boardName }: NoteMentionItem): string {
  const label = cardLabel(card, "Untitled note");
  return boardName === null ? label : `${boardName}/${label}`;
}

// Empty query: the search sorts by updatedAt descending, so the recent cards come first.
export async function loadNoteMentionItems(query: string, currentCardId: string): Promise<NoteMentionItem[]> {
  const { queryCards, boards } = useAppStore.getState();
  const hits = await queryCards({ text: query.trim(), limit: QUERY_LIMIT });
  return noteMentionItems(hits, currentCardId, boards);
}

/**
 * Note mention plugin: "@" at the start of a word opens a list of prompt cards. The pick
 * replaces "@query" with a card link ([label](#card-<id>)) and a space. Card links
 * have a hover preview and open the card on click (CardEditor handleClick).
 * The Suggestion plugin aborts the items() call of an old query: a late answer is dropped.
 */
export function createNoteMentionPlugin(editor: SlashEditor, currentCardId: string): Plugin {
  return Suggestion<NoteMentionItem>({
    pluginKey: noteMentionPluginKey,
    editor,
    char: "@",
    // Only after a space or at the start of a text: "name@mail.com" does not open the menu.
    allowedPrefixes: [" "],
    // Titles have many words.
    allowSpaces: true,
    shouldShow: ({ query }) => query.length <= QUERY_MAX,
    items: ({ query }) => loadNoteMentionItems(query, currentCardId),
    command: ({ editor: target, range, props }) =>
      target
        .chain()
        .focus()
        .insertContentAt(range, [
          { type: "text", text: noteMentionLabel(props), marks: [{ type: "link", attrs: { href: `${CARD_HREF}${props.card.id}` } }] },
          // The space has no link mark: the typing goes on outside the link.
          { type: "text", text: " " },
        ])
        .run(),
    // A query with no result that ends with a space is plain text: the menu closes.
    render: suggestionMenu({ menu: NoteMentionMenu, pluginKey: noteMentionPluginKey, closeWhenEmpty: (query) => query.endsWith(" ") }),
  });
}
