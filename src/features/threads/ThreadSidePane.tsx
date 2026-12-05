// Side by side reply: a pane at the right of the conversation with the rich editor and its format bar. It opens with
// the draft of the reply box and gives each edit back (onChange). Ctrl+Enter or Cmd+Enter sends; Enter adds a line.
import { useRef, useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { isPasteKey, pasteKeyFallback, pastedImages } from "@/features/common/image-paste";
import { MarkdownEditor } from "@/features/editor/MarkdownEditor";
import { Button } from "@/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { AddImageButton, DraftImages, type DraftImage } from "./ThreadComposerBar";
import { isSubmitKey, SendOptionsButton } from "./thread-parts";

interface ThreadSidePaneProps {
  agentLabel: string;
  /** The Markdown draft at the open. */
  initial: string;
  images: DraftImage[];
  onAddImages(files: File[]): void;
  /** See ThreadComposer. */
  onPasteImages(images: Promise<File[]>): void;
  /** A paste reads the clipboard: a waiting tile shows with the images. */
  pasting: boolean;
  onRemoveImage(image: DraftImage): void;
  /** Each edit of the editor, 300 ms after a key. */
  onChange(markdown: string): void;
  /** Close: the Markdown of the editor goes back to the reply box. */
  onClose(markdown: string): void;
  onSend(markdown: string): void;
  /** Send with options: the send dialog. */
  onSendWithOptions(markdown: string): void;
  sending: boolean;
  error: string | null;
}

export function ThreadSidePane({ agentLabel, initial, images, onAddImages, onPasteImages, pasting, onRemoveImage, onChange, onClose, onSend, onSendWithOptions, sending, error }: ThreadSidePaneProps) {
  // The editor gives its Markdown 300 ms after a key: flush reads the pending edit at once.
  const markdown = useRef(initial);
  const flush = useRef<(() => void) | null>(null);
  const pastedAt = useRef(0);
  const [empty, setEmpty] = useState(initial.trim() === "");
  const current = () => {
    flush.current?.();
    return markdown.current;
  };
  const send = (withOptions = false) => {
    const text = current();
    if (text.trim() !== "" && !sending) (withOptions ? onSendWithOptions : onSend)(text);
  };

  return (
    <aside
      data-testid="thread-side-pane"
      aria-label={`Reply to ${agentLabel}`}
      className="flex w-1/2 min-w-80 flex-col border-l border-border"
      // Capture: before the editor, which adds a line break on Ctrl+Enter and reads the paste.
      onKeyDownCapture={(event) => {
        if (isPasteKey(event)) pasteKeyFallback(() => pastedAt.current, onPasteImages);
        if (!isSubmitKey(event) || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        send();
      }}
      onPasteCapture={(event) => {
        pastedAt.current = Date.now();
        const images = pastedImages(event.clipboardData);
        if (images === null) return;
        event.preventDefault();
        event.stopPropagation();
        onPasteImages(images);
      }}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium">Reply to {agentLabel}</h3>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Close" data-testid="thread-side-close" onClick={() => onClose(current())}>
              <X aria-hidden className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <MarkdownEditor
          value={initial}
          onChange={(value) => {
            markdown.current = value;
            setEmpty(value.trim() === "");
            onChange(value);
          }}
          flushRef={flush}
          fill
          ariaLabel={`Reply to ${agentLabel}`}
          testId="thread-side-editor"
          placeholder="Write a reply"
        />
      </div>
      <div className="flex shrink-0 flex-col gap-2 border-t border-border p-3">
        <DraftImages images={images} pending={pasting} onRemove={onRemoveImage} />
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <AddImageButton onAdd={onAddImages} />
          <span className="ml-auto text-xs text-muted-foreground">Ctrl+Enter to send</span>
          <SendOptionsButton disabled={sending || empty} onClick={() => send(true)} />
          <Button data-testid="thread-side-send" disabled={sending || empty} title={empty ? "Write a reply" : undefined} onClick={() => send()}>
            {sending ? <Loader2 aria-hidden className="motion-safe:animate-spin" /> : <Send aria-hidden />}
            Send
          </Button>
        </div>
      </div>
    </aside>
  );
}
