// Parts of the agent threads for the phone and the desktop: the thread rows by board, the bubbles of one
// conversation with the agent status, and the reply box. Presentation only: no store, no request.
import { Fragment, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ChevronRight, Loader2, Plus, Send, SlidersHorizontal } from "lucide-react";
import type { CardSendStatus, HerdrAgentStatus } from "@/domain/herdr";
import { agoLabel } from "@/domain/dates";
import { MOBILE_LIMITS, type ThreadMessage, type ThreadResponse, type ThreadSummary } from "@/domain/mobile";
import { isPasteKey, pasteKeyFallback, pastedImages } from "@/features/common/image-paste";
import { StatusDot } from "@/features/herdr/status";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Textarea } from "@/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import type { ThreadSection } from "./sections";

export const STATUS_TEXT: Record<CardSendStatus, string> = {
  scheduled: "not sent yet",
  waiting: "waiting for the reply",
  replied: "replied",
  stopped: "stopped",
  failed: "failed",
  ran: "ran",
};

/** Ctrl+Enter or Cmd+Enter: saves or sends the text. */
export const isSubmitKey = (event: KeyboardEvent): boolean => event.key === "Enter" && (event.ctrlKey || event.metaKey);

/** The choices of an agent reply: one button per choice, in a row that wraps. A click gives the choice text. */
export function ReplyChoices({ choices, onChoose, disabled = false, title, className }: { choices: string[]; onChoose(choice: string): void; disabled?: boolean; title?: string; className?: string }) {
  if (choices.length === 0) return null;
  return (
    <div role="group" aria-label="Choices of the agent" data-testid="reply-choices" title={title} className={cn("flex max-w-full flex-wrap gap-1.5", className)}>
      {choices.map((choice) => (
        <Button key={choice} type="button" variant="outline" size="xs" data-testid="reply-choice" title={choice} disabled={disabled} className="max-w-full" onClick={() => onChoose(choice)}>
          <span className="min-w-0 truncate">{choice}</span>
        </Button>
      ))}
    </div>
  );
}

/** "Working" with a pulsing dot, or the amber chip "Needs you". Nothing for the other states. */
export function AgentActivity({ status }: { status: HerdrAgentStatus | null }) {
  if (status === "working") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-300">
        <StatusDot state="working" />
        Working
      </span>
    );
  }
  if (status === "blocked") {
    return (
      <span className="inline-flex h-[18px] shrink-0 items-center rounded bg-amber-500/15 px-1.5 text-[11px] font-medium whitespace-nowrap text-amber-700 dark:text-amber-300">
        Needs you
      </span>
    );
  }
  return null;
}

interface ThreadRowsProps {
  sections: ThreadSection[];
  now: Date;
  /** rootCardId of the open thread. */
  selectedId?: string | null;
  onOpen(thread: ThreadSummary): void;
  className?: string;
  /** The section key (its boardId, "none" without a board) is folded: its rows do not render. */
  collapsed?(key: string): boolean;
  /** Set: the section title is a button that folds and unfolds the section. */
  onToggle?(key: string): void;
  /** The thread has a new agent message: a dot and a bold title. */
  unread?(thread: ThreadSummary): boolean;
  /** A right click (or the Menu key) on a row, at the pointer. */
  onMenu?(thread: ThreadSummary, at: { x: number; y: number }): void;
  /** Set: a "+" button at the right of each section title starts a new thread on the board of the section. */
  onNewThread?(section: ThreadSection): void;
}

/** The look of a replied send whose reply has the status needs-input or failed (replyFlag). text: on a strip; chip:
 * on a status chip. */
export const REPLY_FLAG_LOOK = {
  "needs-input": { label: "Needs input", text: "text-amber-700 dark:text-amber-300", chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  failed: { label: "Failed (agent)", text: "text-red-600 dark:text-red-400", chip: "bg-red-500/15 text-red-700 dark:text-red-300" },
} as const;

/** The key of a section in ThreadViewSettings.collapsedBoards. */
export const sectionKey = (section: ThreadSection): string => section.boardId ?? "none";

/** The threads by board: a sticky board title, then one row per thread. An archived thread is muted and marked. */
export function ThreadRows({ sections, now, selectedId, onOpen, className, collapsed, onToggle, unread, onMenu, onNewThread }: ThreadRowsProps) {
  return (
    <div className={className}>
      {sections.map((section) => {
        const key = sectionKey(section);
        const open = collapsed?.(key) !== true;
        return (
          <section key={key} aria-label={section.boardName}>
            <h2 className="sticky top-0 z-10 flex items-center border-b border-border bg-muted text-xs font-medium text-muted-foreground">
              {onToggle === undefined ? (
                <span className="min-w-0 flex-1 truncate px-4 py-2">{section.boardName}</span>
              ) : (
                <button
                  type="button"
                  data-testid="thread-section-toggle"
                  data-board-id={key}
                  aria-expanded={open}
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-3 py-2 text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  onClick={() => onToggle(key)}
                >
                  <ChevronRight aria-hidden className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")} />
                  <span className="min-w-0 flex-1 truncate">{section.boardName}</span>
                  {section.threads.some((thread) => unread?.(thread) === true) && (
                    <span className="size-1.5 shrink-0 rounded-full bg-primary">
                      <span className="sr-only">Unread threads</span>
                    </span>
                  )}
                  <span className="shrink-0 tabular-nums">{section.threads.length}</span>
                </button>
              )}
              {onNewThread !== undefined && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      data-testid="thread-section-new"
                      data-board-id={key}
                      aria-label={`New thread on ${section.boardName}`}
                      className="mr-1 size-7 shrink-0 text-muted-foreground"
                      onClick={() => onNewThread(section)}
                    >
                      <Plus aria-hidden className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>New thread on {section.boardName}</TooltipContent>
                </Tooltip>
              )}
            </h2>
            {open && (
              <ul className="divide-y divide-border border-b border-border">
                {section.threads.map((thread) => {
                  const selected = thread.rootCardId === selectedId;
                  const isUnread = unread?.(thread) === true;
                  const flag = thread.replyStatus === undefined ? undefined : REPLY_FLAG_LOOK[thread.replyStatus];
                  const statusText = flag?.label ?? (thread.status === null ? null : STATUS_TEXT[thread.status]);
                  return (
                    <li key={thread.rootCardId}>
                      <button
                        type="button"
                        data-testid="thread-row"
                        data-thread-id={thread.rootCardId}
                        data-unread={isUnread ? "true" : undefined}
                        data-archived={thread.archived ? "true" : undefined}
                        aria-current={selected ? "true" : undefined}
                        className={cn(
                          "flex min-h-14 w-full flex-col gap-1 px-4 py-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent",
                          selected && "bg-accent hover:bg-accent",
                        )}
                        onClick={() => onOpen(thread)}
                        onContextMenu={
                          onMenu === undefined
                            ? undefined
                            : (event) => {
                                event.preventDefault();
                                onMenu(thread, { x: event.clientX, y: event.clientY });
                              }
                        }
                      >
                        <span className="flex w-full items-center gap-2">
                          {isUnread && (
                            <span className="size-2 shrink-0 rounded-full bg-primary">
                              <span className="sr-only">Unread</span>
                            </span>
                          )}
                          <span className={cn("min-w-0 flex-1 truncate", isUnread ? "font-semibold" : "font-medium", thread.archived && "text-muted-foreground")}>
                            {thread.title}
                          </span>
                          {thread.archived && <span className="shrink-0 rounded border border-border px-1 text-[11px] text-muted-foreground">Archived</span>}
                          <AgentActivity status={thread.agentStatus} />
                          <time dateTime={thread.updatedAt} className="shrink-0 text-xs text-muted-foreground">
                            {agoLabel(thread.updatedAt, now)}
                          </time>
                        </span>
                        <span className="line-clamp-2 text-sm break-words text-muted-foreground">
                          {thread.draft ? <span className="font-medium text-foreground">Draft:</span> : `${thread.lastRole}:`} {thread.lastText}
                        </span>
                        {(thread.agentLabel !== null || statusText !== null) && (
                          <span className="truncate text-xs text-muted-foreground">
                            {thread.agentLabel}
                            {thread.agentLabel !== null && statusText !== null && " · "}
                            {statusText !== null && (
                              <span data-testid="thread-row-status" data-reply-status={flag === undefined ? undefined : thread.replyStatus} className={flag?.text}>
                                {statusText}
                              </span>
                            )}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

interface ThreadMessagesProps {
  /** null: nothing loaded yet (an empty list). */
  thread: ThreadResponse | null;
  now: Date;
  /** The text of a bubble. Default: the plain text, line breaks kept. */
  renderText?(message: ThreadMessage): ReactNode;
  /** A node beside the header (role and time) of a bubble. The item has the class "group": the node can show on
   * group-hover. */
  messageActions?(message: ThreadMessage): ReactNode;
  /** A node under the bubble, for example its images. */
  renderExtra?(message: ThreadMessage): ReactNode;
  /** A node at the left of an agent bubble, for example the agent avatar. */
  renderAvatar?(message: ThreadMessage): ReactNode;
  /** A node under the bubble and under renderExtra, on the side of the message, for example a Copy button. */
  messageFooter?(message: ThreadMessage): ReactNode;
  /** The card id of the first new message: a "New" line shows before it. */
  newCardId?: string | null;
  /** A node at the end of the status line of the agent (working, needs you, waiting), for example Use reply.md. */
  statusAction?: ReactNode;
  /** The card id of a message to show with a ring, for example the card of a notification. */
  highlightCardId?: string | null;
  /** Lot H: the answer so far of a direct agent at work. Not empty: it shows in place of the status line. */
  liveText?: string | null;
}

/** The bubbles of the conversation, then a line for the agent at work, the agent that needs you, or the wait. */
export function ThreadMessages({ thread, now, renderText, messageActions, renderExtra, renderAvatar, messageFooter, newCardId, statusAction, highlightCardId, liveText }: ThreadMessagesProps) {
  // A desktop of an other version can answer without messages.
  const messages = Array.isArray(thread?.messages) ? thread.messages : [];
  const agent = thread?.agent ?? null;
  const Bubble = renderText === undefined ? "p" : "div";
  return (
    <ol className="flex flex-col gap-3 p-4">
      {messages.map((message) => {
        const header = (
          <span className="px-1 text-xs text-muted-foreground">
            {message.role} · {agoLabel(message.at, now)}
          </span>
        );
        const actions = messageActions?.(message);
        const avatar = message.side === "agent" ? renderAvatar?.(message) : null;
        const body = (
          <>
            {actions == null ? (
              header
            ) : (
              <div className="flex items-center gap-1">
                {header}
                {actions}
              </div>
            )}
            <Bubble
              className={cn(
                "rounded-lg px-3 py-2 text-[15px] leading-relaxed break-words",
                renderText === undefined && "whitespace-pre-wrap",
                message.side === "you" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
              )}
            >
              {renderText === undefined ? message.text : renderText(message)}
            </Bubble>
            {renderExtra?.(message)}
            {messageFooter?.(message)}
          </>
        );
        return (
          <Fragment key={message.cardId}>
            {message.cardId === newCardId && (
              <li role="separator" data-testid="thread-new-divider" className="flex items-center gap-2 text-xs font-medium text-primary">
                <span className="flex-1 border-t border-primary/40" />
                New
              </li>
            )}
            <li
              data-testid="thread-message"
              data-card-id={message.cardId}
              data-side={message.side}
              data-highlight={message.cardId === highlightCardId ? "true" : undefined}
              className={cn(
                "group flex max-w-[85%] flex-col gap-1 rounded-lg transition-shadow",
                message.side === "you" ? "items-end self-end" : "items-start self-start",
                message.cardId === highlightCardId && "ring-2 ring-primary/60 ring-offset-4 ring-offset-background",
              )}
            >
              {avatar == null ? (
                body
              ) : (
                <div className="flex min-w-0 items-start gap-2">
                  {avatar}
                  <div className="flex min-w-0 flex-col items-start gap-1">{body}</div>
                </div>
              )}
            </li>
          </Fragment>
        );
      })}
      {liveText ? (
        <li data-testid="thread-live-text" aria-busy="true" className="flex max-w-[85%] flex-col items-start gap-1 self-start">
          <span className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
            <StatusDot state="working" />
            {agent?.label ?? "The agent"} is working
          </span>
          <p className="rounded-lg bg-muted px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">{liveText}</p>
        </li>
      ) : agent?.status === "working" ? (
        <li role="status" data-testid="thread-agent-status" className="flex items-center gap-2 self-start px-1 text-sm text-muted-foreground">
          <StatusDot state="working" />
          {agent.label} is working
          {statusAction}
        </li>
      ) : agent?.status === "blocked" ? (
        <li role="status" data-testid="thread-agent-status" className="flex items-center gap-2 self-start rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          {agent.label} needs you. Answer it in Herdr.
          {statusAction}
        </li>
      ) : (
        thread?.pending === true && (
          <li data-testid="thread-agent-status" className="flex items-center gap-2 self-start px-1 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
            Waiting for the reply
            {statusAction}
          </li>
        )
      )}
    </ol>
  );
}

interface ThreadComposerProps {
  /** The label and the placeholder of the text box, for example "Reply to pi · impl-invoice". */
  label: string;
  value: string;
  onChange(value: string): void;
  /** On the send button and on Ctrl+Enter or Cmd+Enter. On the desktop size, also on Enter (Shift+Enter adds a
   * line). */
  onSubmit(): void;
  /** Set: a button beside the send button sends with the options of the send dialog. */
  onSubmitWithOptions?(): void;
  sending: boolean;
  disabled?: boolean;
  /** touch: 44 px targets for the phone; desktop: 36 px. */
  size?: "touch" | "desktop";
  /** Set: a paste of images (and no text) in the text box, also a Ctrl+V of a copied image, gives the read of the
   * images here at its start. The clipboard read can take a moment. */
  onPasteImages?(images: Promise<File[]>): void;
  /** Nodes at the left of the text box, for example an image button. */
  before?: ReactNode;
  /** A node above the row, for example the draft images. */
  above?: ReactNode;
  /** Set: the text box takes the focus with the cursor at the end at the first render and at each change. */
  focusKey?: string;
}

/** Opens the send dialog of the text (desktop): the agent, the templates, the moment and the options. */
export function SendOptionsButton({ disabled, onClick }: { disabled: boolean; onClick(): void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Send with options"
          data-testid="thread-send-options"
          className="size-9 text-muted-foreground"
          disabled={disabled}
          onClick={onClick}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Send with options</TooltipContent>
    </Tooltip>
  );
}

/** The reply box: a text box and the send button. */
export function ThreadComposer({ label, value, onChange, onSubmit, onSubmitWithOptions, sending, disabled = false, size = "touch", onPasteImages, before, above, focusKey }: ThreadComposerProps) {
  const textBox = useRef<HTMLTextAreaElement>(null);
  const pastedAt = useRef(0);
  useEffect(() => {
    const element = textBox.current;
    if (focusKey === undefined || element === null) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, [focusKey]);
  const touch = size === "touch";
  const icon = touch ? "size-5" : "size-4";
  const empty = value.trim() === "";
  const form = (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {before}
      <Textarea
        ref={textBox}
        data-testid="thread-reply-input"
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={MOBILE_LIMITS.maxCardChars}
        rows={1}
        disabled={disabled}
        className={cn("max-h-40 flex-1", touch ? "min-h-11 text-base md:text-base" : "min-h-9 text-sm md:text-sm")}
        onChange={(event) => onChange(event.target.value)}
        onPaste={
          onPasteImages === undefined
            ? undefined
            : (event) => {
                pastedAt.current = Date.now();
                const images = pastedImages(event.clipboardData);
                if (images === null) return;
                event.preventDefault();
                onPasteImages(images);
              }
        }
        onKeyDown={(event) => {
          if (onPasteImages !== undefined && isPasteKey(event)) pasteKeyFallback(() => pastedAt.current, onPasteImages);
          // No send while an input method composes a word.
          const desktopEnter = !touch && event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;
          if (desktopEnter || isSubmitKey(event)) {
            event.preventDefault();
            onSubmit();
          }
        }}
      />
      {onSubmitWithOptions !== undefined && <SendOptionsButton disabled={empty || sending || disabled} onClick={onSubmitWithOptions} />}
      <Button
        type="submit"
        size="icon"
        data-testid="thread-reply-send"
        className={touch ? "size-11" : "size-9"}
        aria-label="Send the reply"
        title={!touch && empty ? "Write a reply" : undefined}
        disabled={empty || sending || disabled}
      >
        {sending ? <Loader2 aria-hidden className={cn(icon, "motion-safe:animate-spin")} /> : <Send aria-hidden className={icon} />}
      </Button>
    </form>
  );
  return above == null ? (
    form
  ) : (
    <div className="flex flex-col gap-2">
      {above}
      {form}
    </div>
  );
}
