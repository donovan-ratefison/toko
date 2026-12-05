// Dot color of each card status (design 7.1, mockup cards.html).
import type { CardStatus } from "@/domain/types";

export const STATUS_DOT_CLASS: Record<CardStatus, string> = {
  draft: "bg-zinc-400",
  ready: "bg-emerald-500",
  sent: "bg-sky-500",
  archived: "bg-zinc-300 dark:bg-zinc-600",
};
