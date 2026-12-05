// Note mention in a comment: "@" at the start of a word opens the card menu of the editor.
// The pick writes a card link ([label](#card-<id>)) and a space in the textarea.
import { computePosition, flip, offset, shift } from "@floating-ui/dom";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CARD_HREF } from "@/domain/library-export";
import { loadNoteMentionItems, noteMentionLabel, type NoteMentionItem } from "@/features/editor/note-mention";
import { NoteMentionMenu } from "@/features/editor/NoteMentionMenu";

const QUERY_MAX = 60;
const OFFSET_PX = 6;

export interface MentionQuery {
  /** Index of the "@". */
  start: number;
  query: string;
}

/**
 * The mention query that ends at the cursor, else null. The "@" is the nearest one before the
 * cursor on the same line. It must start a word: "name@mail.com" gives null.
 */
export function mentionQuery(text: string, cursor: number): MentionQuery | null {
  const start = text.lastIndexOf("@", cursor - 1);
  if (start === -1) return null;
  if (start > 0 && !/\s/.test(text[start - 1])) return null;
  const query = text.slice(start + 1, cursor);
  return query.length > QUERY_MAX || query.includes("\n") ? null : { start, query };
}

/** Replaces text[start, cursor) ("@query") with the card link and a space. The new cursor is after the space. */
export function insertMention(
  text: string,
  start: number,
  cursor: number,
  label: string,
  cardId: string,
): { text: string; cursor: number } {
  const link = `[${label}](${CARD_HREF}${cardId}) `;
  return { text: text.slice(0, start) + link + text.slice(cursor), cursor: start + link.length };
}

export type CommentSegment = { text: string } | { label: string; cardId: string };

/** Splits a comment body into plain text and card links. A card id is a UUID: hexadecimal digits and hyphens. */
export function commentSegments(body: string): CommentSegment[] {
  const segments: CommentSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(/\[([^\]]+)\]\(#card-([0-9a-f-]+)\)/gi)) {
    if (match.index > last) segments.push({ text: body.slice(last, match.index) });
    segments.push({ label: match[1], cardId: match[2] });
    last = match.index + match[0].length;
  }
  if (last < body.length) segments.push({ text: body.slice(last) });
  return segments;
}

interface OpenMenu {
  start: number;
  items: NoteMentionItem[];
  selectedIndex: number;
}

/**
 * Mention menu of one comment textarea. Spread `textareaProps` on the textarea, call `sync` after
 * each change, call `onKeyDown` first in the key handler (true: the menu used the key) and render `menu`.
 */
export function useCommentMention(currentCardId: string, setValue: (value: string) => void) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<OpenMenu | null>(null);
  // Number of the last search: a late answer of an old query is dropped.
  const request = useRef(0);
  // Start of the mention closed with Escape: the menu stays closed for this "@".
  const dismissed = useRef<number | null>(null);

  const close = () => {
    request.current += 1;
    setOpen(null);
  };

  const sync = () => {
    const el = textareaRef.current;
    if (el === null) return;
    const match = el.selectionStart === el.selectionEnd ? mentionQuery(el.value, el.selectionStart) : null;
    if (match === null || match.start === dismissed.current) {
      if (match === null) dismissed.current = null;
      close();
      return;
    }
    const id = ++request.current;
    // While the search runs, the menu keeps the previous items.
    void loadNoteMentionItems(match.query, currentCardId).then((items) => {
      if (id !== request.current) return;
      // A query with no result that ends with a space is plain text: the menu closes.
      setOpen(items.length === 0 && match.query.endsWith(" ") ? null : { start: match.start, items, selectedIndex: 0 });
    });
  };

  const pick = (item: NoteMentionItem) => {
    const el = textareaRef.current;
    if (el === null || open === null) return;
    const next = insertMention(el.value, open.start, el.selectionStart, noteMentionLabel(item), item.card.id);
    // The DOM value is set first: the cursor stays in place when React renders the same value.
    el.value = next.text;
    el.setSelectionRange(next.cursor, next.cursor);
    setValue(next.text);
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (open === null) return false;
    const count = open.items.length;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (count === 0) return false;
      const step = event.key === "ArrowDown" ? 1 : count - 1;
      setOpen({ ...open, selectedIndex: (open.selectedIndex + step) % count });
    } else if (event.key === "Enter") {
      // No item: Enter is a line break, but it does not submit the comment.
      if (count === 0) return true;
      pick(open.items[open.selectedIndex]);
    } else if (event.key === "Escape") {
      dismissed.current = open.start;
      close();
    } else {
      return false;
    }
    event.preventDefault();
    // Handled keys do not reach the global shortcuts.
    event.stopPropagation();
    return true;
  };

  useLayoutEffect(() => {
    const el = textareaRef.current;
    const popup = menuRef.current;
    if (open === null || el === null || popup === null) return;
    // The add form is at the bottom of the panel: flip puts the menu above the textarea.
    void computePosition(el, popup, {
      strategy: "fixed",
      placement: "bottom-start",
      middleware: [offset(OFFSET_PX), flip(), shift()],
    }).then(({ x, y }) => {
      popup.style.left = `${x}px`;
      popup.style.top = `${y}px`;
    });
  }, [open]);

  const menu: ReactNode =
    open === null
      ? null
      : createPortal(
          // preventDefault on mousedown: the textarea keeps the focus during a click on an item.
          <div ref={menuRef} className="fixed top-0 left-0 z-50" onMouseDown={(event) => event.preventDefault()}>
            <NoteMentionMenu items={open.items} selectedIndex={open.selectedIndex} onSelect={pick} />
          </div>,
          document.body,
        );

  return { textareaProps: { ref: textareaRef, onSelect: sync, onBlur: close }, sync, onKeyDown, menu };
}
