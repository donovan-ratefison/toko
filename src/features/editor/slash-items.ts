import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import {
  Code,
  Heading1,
  Heading2,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Type,
  type LucideIcon,
} from "lucide-react";

// @tiptap/core is not a direct dependency: derive its types from the
// exported @tiptap/suggestion types instead of importing it.
export type SlashEditor = SuggestionProps["editor"];
type SlashRange = SuggestionKeyDownProps["range"];

interface SlashItemCommandProps {
  editor: SlashEditor;
  range: SlashRange;
}

export interface SlashItem {
  label: string;
  /** Monospace hint at the right of the menu ("" for no hint). */
  hint: string;
  icon: LucideIcon;
  command: (props: SlashItemCommandProps) => void;
}

// Design 9.1: one entry per basic block, hint is the Markdown shortcut. The last entry starts a note mention.
export const SLASH_ITEMS: SlashItem[] = [
  {
    label: "Text",
    hint: "",
    icon: Type,
    command: ({ editor, range }) => editor.chain().focus().deleteRange(range).setParagraph().run(),
  },
  {
    label: "Heading 1",
    hint: "#",
    icon: Heading1,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
  },
  {
    label: "Heading 2",
    hint: "##",
    icon: Heading2,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
  },
  {
    label: "Bullet list",
    hint: "-",
    icon: List,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    label: "Numbered list",
    hint: "1.",
    icon: ListOrdered,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    label: "Task list",
    hint: "[ ]",
    icon: ListChecks,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    label: "Code block",
    hint: "```",
    icon: Code,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    label: "Quote",
    hint: ">",
    icon: Quote,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    // Types "@": the note mention menu (note-mention.ts) opens.
    label: "Link to note",
    hint: "@",
    icon: Link2,
    command: ({ editor, range }) => editor.chain().focus().deleteRange(range).insertContent("@").run(),
  },
];

/** Keeps the items whose label starts with the query, case-insensitive. */
export function filterSlashItems(query: string): SlashItem[] {
  const prefix = query.toLowerCase();
  return SLASH_ITEMS.filter((item) => item.label.toLowerCase().startsWith(prefix));
}
