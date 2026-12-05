// Card title input (design 9.2). Enter or blur commits, Escape resets.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";
import { cn } from "@/lib/utils";

interface TitleInputProps {
  card: Card;
  /** "inspector" (default) or "focus" (big title, no side padding). */
  variant?: "inspector" | "focus";
  /** Focuses the field when mounted: the day view opens it on a freshly created card. */
  focusOnMount?: boolean;
}

export function TitleInput({ card, variant = "inspector", focusOnMount = false }: TitleInputProps) {
  const setCardTitle = useAppStore((s) => s.setCardTitle);
  const [value, setValue] = useState(card.title);
  const focused = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Follow external title changes (rename, undo, revision restore) while not focused.
  useEffect(() => {
    if (!focused.current) setValue(card.title);
  }, [card.title]);

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  const commit = () => {
    if (value === card.title) return;
    setCardTitle(card.id, value.trim() === "" ? null : value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    }
    if (event.key === "Escape") {
      setValue(card.title);
    }
  };

  return (
    <input
      ref={inputRef}
      value={value}
      placeholder="Untitled"
      aria-label="Card title"
      title={card.titleIsAuto ? "Title from the first line. Type to set a custom title." : undefined}
      data-testid="card-title-input"
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      className={cn(
        "w-full bg-transparent pt-2 font-medium outline-none placeholder:text-muted-foreground",
        variant === "focus" ? "text-2xl" : "px-4 text-base",
        // An automatic title repeats the first line of the body: show it muted.
        card.titleIsAuto && "text-muted-foreground focus:text-foreground",
      )}
    />
  );
}
