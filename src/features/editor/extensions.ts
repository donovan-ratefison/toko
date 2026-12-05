import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { StarterKit } from "@tiptap/starter-kit";

// MIT extensions only (StarterKit, task list, table). Tables come
// from agent replies and pasted Markdown: there is no button to insert one.
// No Markdown extension: at each editor start it makes a new MarkdownManager, which adds
// its tokenizers to the global marked instance and never removes them. After 200 editors,
// a Markdown parse was 65 times slower. The one MarkdownManager of markdown.ts parses and
// serializes for all the editors.
// Underline is off: it has no Markdown form. The MarkdownManager (markdown.ts) only
// receives this list: no Placeholder, no slash menu.
// No automatic link, typed or pasted: "src/app.ts" is text for the agent, not a link
// to http://app.ts. shouldAutoLink also gates the paste rule and the paste handler.
// A link comes only from the Link button.
export const markdownExtensions = [
  StarterKit.configure({
    underline: false,
    link: { openOnClick: false, autolink: false, shouldAutoLink: () => false },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ table: { resizable: false } }),
];

// The slash menu (slash-command.ts) is a plain ProseMirror plugin, not a
// TipTap extension: Extension.create needs @tiptap/core, which is not a
// direct dependency of this project. The CardEditor registers it with
// editor.registerPlugin.
export const editorExtensions = [
  ...markdownExtensions,
  Placeholder.configure({ placeholder: "Write your prompt. Type / for blocks." }),
];
