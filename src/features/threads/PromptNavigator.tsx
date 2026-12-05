import { useEffect, useState, type RefObject } from "react";
import type { ThreadMessage } from "@/domain/mobile";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

/** Puts the text on one line and cuts it after max characters. */
function preview(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}

/** The width in px of the pointed dash, then of its neighbors at 1 and 2 steps (a dock effect). */
const POINTED_WIDTHS = [28, 20, 14];
const DASH_WIDTH = 10;

/** One dash per prompt of the user at the left edge of the conversation; a click goes to the prompt. */
export function PromptNavigator({
  messages,
  scrollRef,
  onJump,
}: {
  messages: ThreadMessage[];
  scrollRef: RefObject<HTMLDivElement | null>;
  onJump(cardId: string): void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);

  // The active prompt: the last prompt above the top third of the scroll container.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller === null) return;
    const update = () => {
      const box = scroller.getBoundingClientRect();
      const line = box.top + box.height / 3;
      let active: string | null = null;
      for (const item of scroller.querySelectorAll<HTMLElement>('li[data-testid="thread-message"][data-side="you"]')) {
        if (item.getBoundingClientRect().top <= line) active = item.dataset.cardId ?? null;
      }
      setActiveId(active);
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    return () => scroller.removeEventListener("scroll", update);
  }, [scrollRef, messages]);

  const prompts = messages.flatMap((message, index) =>
    message.side === "you" && message.draft !== true ? [{ message, reply: messages[index + 1]?.side === "agent" ? messages[index + 1] : undefined }] : [],
  );
  if (prompts.length < 2) return null;
  const active = activeId ?? prompts.at(-1)!.message.cardId;

  return (
    <nav
      aria-label="Prompts"
      data-testid="thread-prompt-nav"
      className="absolute top-1/2 left-0 z-10 flex max-h-[80%] w-10 -translate-y-1/2 flex-col overflow-y-auto p-1 [scrollbar-width:none]"
      onMouseLeave={() => setPointed(null)}
      onBlur={() => setPointed(null)}
    >
      {prompts.map(({ message, reply }, index) => {
        const prompt = preview(message.text, 120);
        const step = pointed === null ? null : Math.abs(index - pointed);
        const width = step === null ? DASH_WIDTH : (POINTED_WIDTHS[step] ?? DASH_WIDTH);
        return (
          <Tooltip key={message.cardId} delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="thread-prompt-dash"
                data-card-id={message.cardId}
                aria-label={`Go to prompt: ${prompt}`}
                className="flex h-1.5 w-full shrink-0 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onMouseEnter={() => setPointed(index)}
                onFocus={() => setPointed(index)}
                onClick={() => onJump(message.cardId)}
              >
                <span
                  style={{ width }}
                  className={cn(
                    "h-0.5 rounded-full transition-[width,background-color] duration-150 ease-out",
                    step === 0
                      ? "bg-foreground"
                      : step !== null && step <= 2
                        ? "bg-muted-foreground/70"
                        : message.cardId === active
                          ? "bg-foreground/70"
                          : "bg-muted-foreground/40",
                  )}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="right"
              sideOffset={8}
              className="max-w-72 rounded-lg border border-border bg-popover px-3 py-2 text-left text-popover-foreground shadow-md [&_svg]:hidden"
            >
              <p className="truncate text-sm font-medium text-foreground">{prompt}</p>
              {reply !== undefined && <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{preview(reply.text, 240)}</p>}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}
