import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useEffect, useRef, type RefObject } from "react";
import { useAppStore } from "@/app/store";
import { hasText, pastedImageFiles, readDataUrls } from "@/features/common/image-paste";
import { cardIdFromHref } from "@/domain/library-export";
import type { Card, JsonDoc } from "@/domain/types";
import { EditorBubbleMenu } from "./EditorBubbleMenu";
import { EditorToolbar } from "./EditorToolbar";
import { editorExtensions } from "./extensions";
import { docToMarkdown } from "./markdown";
import { createNoteMentionPlugin, noteMentionPluginKey } from "./note-mention";
import { createSlashCommandPlugin, slashPluginKey } from "./slash-command";
import type { Plugin } from "@tiptap/pm/state";
import "./editor.css";

interface CardEditorProps {
  card: Card;
  /** Writes the body. The editor does not follow outside changes while its writes run. */
  onChange: (bodyDoc: JsonDoc, bodyMd: string) => Promise<void>;
  /** "inspector" (default) or "focus" (larger text, toko-prose-focus class). */
  variant?: "inspector" | "focus";
  /** Fixed format toolbar above the content (feedback-1, design 5.4). */
  toolbar?: boolean;
}

const DEBOUNCE_MS = 400;
const FOCUS_EDITOR_EVENT = "toko:focus-editor";
type TimerRef = RefObject<ReturnType<typeof setTimeout> | null>;
type EmitRef = RefObject<(editor: Editor) => void>;

// Debounced emit: TipTap writes are batched (design 9.1, 400 ms).
function scheduleEmit(editor: Editor, timer: TimerRef, emit: EmitRef): void {
  if (timer.current !== null) clearTimeout(timer.current);
  timer.current = setTimeout(() => {
    timer.current = null;
    emit.current(editor);
  }, DEBOUNCE_MS);
}

// Flush the pending change on blur, on destroy (unmount), when the page is hidden and before it unloads:
// no typing is lost between two debounced saves.
function bindFlush(editor: Editor, timer: TimerRef, emit: EmitRef): void {
  const flush = () => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
    emit.current(editor);
  };
  const flushWhenHidden = () => {
    if (document.visibilityState === "hidden") flush();
  };
  editor.view.dom.addEventListener("blur", flush);
  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", flush);
  document.addEventListener("visibilitychange", flushWhenHidden);
  editor.on("destroy", () => {
    flush();
    window.removeEventListener("pagehide", flush);
    window.removeEventListener("beforeunload", flush);
    document.removeEventListener("visibilitychange", flushWhenHidden);
  });
}

// Slash menu and note mention: plain ProseMirror plugins (no @tiptap/core Extension), see slash-command.ts.
function useSuggestionPlugins(editor: Editor | null, cardId: string): void {
  useEffect(() => {
    if (editor === null) return;
    // First in the list: the menus must see Enter and Tab before the keymaps of the editor
    // (registerPlugin appends by default, and the Enter of the editor splits the paragraph).
    const first = (plugin: Plugin, plugins: Plugin[]) => [plugin, ...plugins];
    editor.registerPlugin(createSlashCommandPlugin(editor), first);
    editor.registerPlugin(createNoteMentionPlugin(editor, cardId), first);
    return () => {
      editor.unregisterPlugin([slashPluginKey, noteMentionPluginKey]);
    };
  }, [editor, cardId]);
}

// The edit session of the card lasts while an editor of the card shows: one revision per edit, and the
// floating editor can put back the start state (beginEdit, endEdit, cancelEdit).
function useEditSession(cardId: string): void {
  const beginEdit = useAppStore((s) => s.beginEdit);
  const endEdit = useAppStore((s) => s.endEdit);
  useEffect(() => {
    beginEdit(cardId);
    return () => endEdit(cardId);
  }, [cardId, beginEdit, endEdit]);
}

// Focus requests from the shell: Enter on a card, focus mode open.
function useFocusRequest(editor: Editor | null): void {
  useEffect(() => {
    const focusEditor = () => {
      if (editor && !editor.isDestroyed) editor.commands.focus("end");
    };
    window.addEventListener(FOCUS_EDITOR_EVENT, focusEditor);
    return () => window.removeEventListener(FOCUS_EDITOR_EVENT, focusEditor);
  }, [editor]);
}

export function CardEditor({ card, onChange, variant = "inspector", toolbar = true }: CardEditorProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Count of the writes of this editor that are not done.
  const writing = useRef(0);
  const emit = useRef<(editor: Editor) => void>(() => {});

  useEffect(() => {
    emit.current = (editor) => {
      const bodyDoc = editor.getJSON() as JsonDoc;
      let bodyMd: string;
      try {
        bodyMd = docToMarkdown(bodyDoc);
      } catch {
        // A serializer error must never drop the save: bodyDoc keeps the content, bodyMd the text.
        bodyMd = editor.getText();
      }
      writing.current += 1;
      void onChange(bodyDoc, bodyMd).finally(() => {
        writing.current -= 1;
      });
    };
  });

  const editor = useEditor({
    extensions: editorExtensions,
    content: card.bodyDoc,
    immediatelyRender: true,
    // PRD C1: a new (empty) card opens with the cursor in the editor.
    autofocus: card.bodyMd === "" ? "end" : false,
    editorProps: {
      attributes: {
        class: variant === "focus" ? "toko-prose toko-prose-focus" : "toko-prose",
        "data-testid": "card-editor",
        "aria-label": "Card body",
      },
      // An image paste attaches the image to the card, under the tags; a text paste stays text.
      handlePaste(_view, event) {
        const files = pastedImageFiles(event.clipboardData);
        if (files.length > 0) {
          void readDataUrls(files).then((dataUrls) => useAppStore.getState().addImages(card.id, dataUrls));
          return true;
        }
        if (hasText(event.clipboardData)) return false;
        // No text and no file: the desktop webview hides the image, the platform reads it.
        void useAppStore.getState().pasteClipboardImage(card.id);
        return true;
      },
      // A card link (library robot answer, note mention) opens that card in a floating editor. Other links do nothing.
      handleClick(_view, _pos, event) {
        const anchor = event.target instanceof Element ? event.target.closest("a") : null;
        const cardId = cardIdFromHref(anchor?.getAttribute("href") ?? "");
        if (cardId === null) return false;
        event.preventDefault();
        useAppStore.getState().openFloating(cardId);
        return true;
      },
    },
    onCreate({ editor: created }) {
      bindFlush(created, timer, emit);
    },
    onUpdate({ editor: updated }) {
      // The editor has unwritten changes: flag it before the debounced write.
      useAppStore.getState().markPending(card.id);
      scheduleEmit(updated, timer, emit);
    },
  });

  // The card body changed outside this editor (another editor, restore, another window):
  // an idle editor follows the new content. An editor with unwritten changes never moves.
  // While its writes run, the editor gets them back one by one: an older one must not replace newer text.
  const lastSeenMd = useRef(card.bodyMd);
  useEffect(() => {
    if (editor === null || editor.isDestroyed) return;
    if (card.bodyMd === lastSeenMd.current) return;
    lastSeenMd.current = card.bodyMd;
    if (timer.current !== null || writing.current > 0) return;
    const currentMd = docToMarkdown(editor.getJSON() as JsonDoc);
    if (currentMd === card.bodyMd) return;
    // No update event: following an outside change must not write it back.
    editor.commands.setContent(card.bodyDoc, { emitUpdate: false });
  }, [card.bodyDoc, card.bodyMd, editor]);

  useSuggestionPlugins(editor, card.id);
  useFocusRequest(editor);
  useEditSession(card.id);

  return (
    <>
      {toolbar && editor !== null && <EditorToolbar editor={editor} />}
      <EditorContent editor={editor} />
      {/* The bubble menu covered the fixed toolbar: one of the two only. */}
      {!toolbar && editor !== null && <EditorBubbleMenu editor={editor} />}
    </>
  );
}
