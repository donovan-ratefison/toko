// Icons of a tag style mark (change tag-styles). "exclamation" and "question" have no Lucide icon: each is a bold glyph.
import { Bookmark, Bot, Bug, Check, Eye, Flag, Hourglass, Lightbulb, Lock, Mail, Star, X, type LucideIcon } from "lucide-react";
import type { TagIcon } from "@/domain/types";
import { cn } from "@/lib/utils";

/** A null Icon is a bold text glyph, given by GLYPHS. */
export const TAG_ICONS: Record<TagIcon, { label: string; Icon: LucideIcon | null }> = {
  check: { label: "Check", Icon: Check },
  lock: { label: "Lock", Icon: Lock },
  hourglass: { label: "Hourglass", Icon: Hourglass },
  exclamation: { label: "Exclamation mark", Icon: null },
  question: { label: "Question mark", Icon: null },
  lightbulb: { label: "Light bulb", Icon: Lightbulb },
  mail: { label: "Mail", Icon: Mail },
  star: { label: "Star", Icon: Star },
  flag: { label: "Flag", Icon: Flag },
  bookmark: { label: "Bookmark", Icon: Bookmark },
  bug: { label: "Bug", Icon: Bug },
  bot: { label: "Robot", Icon: Bot },
  eye: { label: "Eye", Icon: Eye },
  x: { label: "Cross", Icon: X },
};

const GLYPHS: Partial<Record<TagIcon, string>> = { exclamation: "!", question: "?" };

/** Decorative: the mark icon has no text alternative, the tag chip on the card names the tag. */
export function TagIconGlyph({ icon, className }: { icon: TagIcon; className?: string }) {
  const { Icon } = TAG_ICONS[icon];
  if (Icon === null) {
    return (
      <b aria-hidden className={cn("mark-bang", className)}>
        {GLYPHS[icon]}
      </b>
    );
  }
  return <Icon aria-hidden className={className} />;
}
