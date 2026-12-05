// Small TipTap editor with the format toolbar, for the system prompts
// (change bots-openrouter, round 2). Stores Markdown, no image paste, no slash menu.
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useEffect, useRef, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { EditorToolbar } from "./EditorToolbar";
import { editorExtensions } from "./extensions";
import { docToMarkdown, markdownToDoc } from "./markdown";
import type { JsonDoc } from "@/domain/types";
import "./editor.css";

interface MarkdownEditorProps {
  /** Markdown of the current value; read at mount only. */
  value: string;
  onChange(markdown: string): void;
  ariaLabel: string;
  testId: string;
  placeholder?: string;
  /** Gets a function that calls onChange at once with the pending edit (onChange waits 300 ms after a key). */
  flushRef?: RefObject<(() => void) | null>;
  /** The editor takes the full height of its flex column and its text box scrolls. */
  fill?: boolean;
}

export function MarkdownEditor({ value, onChange, ariaLabel, testId, placeholder, flushRef, fill = false }: MarkdownEditorProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const editor: Editor | null = useEditor({
    extensions: editorExtensions,
    content: markdownToDoc(value),
    immediatelyRender: true,
    editorProps: {
      attributes: {
        class: fill ? "toko-prose min-h-full" : "toko-prose min-h-20",
        "data-testid": testId,
        "aria-label": ariaLabel,
        "data-placeholder": placeholder ?? "",
      },
    },
    onUpdate({ editor: updated }) {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        const doc = updated.getJSON() as JsonDoc;
        onChangeRef.current(docToMarkdown(doc));
      }, 300);
    },
  });

  useEffect(() => {
    const flush = () => {
      if (editor === null || editor.isDestroyed || timer.current === null) return;
      clearTimeout(timer.current);
      timer.current = null;
      onChangeRef.current(docToMarkdown(editor.getJSON() as JsonDoc));
    };
    if (flushRef !== undefined) flushRef.current = flush;
    // Flush the pending edit when the editor unmounts (dialog close).
    return flush;
  }, [editor, flushRef]);

  return (
    <div className={cn("flex flex-col gap-1", fill && "min-h-0 flex-1")}>
      {editor !== null && <EditorToolbar editor={editor} />}
      <div className={cn("rounded-md border border-border px-3 py-2", fill && "min-h-0 flex-1 overflow-y-auto")}>
        <EditorContent editor={editor} className={fill ? "h-full" : undefined} />
      </div>
    </div>
  );
}
