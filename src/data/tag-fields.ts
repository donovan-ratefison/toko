// Tag fields of change tag-styles that both adapters share: the stored or imported style, and the order rule.
// A style can come from an old or a damaged row, or from an export file: every slot is checked against its catalog.
import { EMPTY_TAG_STYLE, isEmptyTagStyle } from "@/domain/tag-style";
import type { TagIcon, TagMark, TagOutline, TagPresence, TagSilhouette, TagStyle, TagSurface } from "@/domain/types";

const SILHOUETTES: readonly TagSilhouette[] = ["note", "bubble-left", "bubble-right", "letter", "ticket", "tab"];
const OUTLINES: readonly TagOutline[] = ["rail", "dashed", "double"];
const MARKS: readonly TagMark[] = ["stamp", "watermark", "sticker", "badge"];
const SURFACES: readonly TagSurface[] = ["tint", "lined", "grid", "hatched", "striped"];
const PRESENCES: readonly TagPresence[] = ["faded", "struck", "raised", "flat"];
const ICONS: readonly TagIcon[] = ["check", "lock", "hourglass", "exclamation", "question", "lightbulb", "mail", "star", "flag", "bookmark", "bug", "bot", "eye", "x"];

function pick<T>(catalog: readonly T[], value: unknown): T | null {
  return catalog.includes(value as T) ? (value as T) : null;
}

/** A TagStyle, or null for a value that is not an object or that fills no slot.
 * A missing key takes the EMPTY_TAG_STYLE value; an unknown value of a slot gives null for that slot. */
export function toTagStyle(value: unknown): TagStyle | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const style: TagStyle = {
    silhouette: pick(SILHOUETTES, raw.silhouette),
    outline: pick(OUTLINES, raw.outline),
    halo: raw.halo === true,
    mark: pick(MARKS, raw.mark),
    icon: pick(ICONS, raw.icon) ?? EMPTY_TAG_STYLE.icon,
    surface: pick(SURFACES, raw.surface),
    presence: pick(PRESENCES, raw.presence),
  };
  return isEmptyTagStyle(style) ? null : style;
}

/** The style of a tag row: JSON text or NULL. Bad JSON gives null. */
export function parseTagStyle(json: string | null): TagStyle | null {
  if (json === null) return null;
  try {
    return toTagStyle(JSON.parse(json));
  } catch {
    return null;
  }
}

/** The text to store: NULL for no style or an empty style. */
export function tagStyleJson(style: TagStyle | null): string | null {
  return style === null || isEmptyTagStyle(style) ? null : JSON.stringify(style);
}

/** The new order of every tag id (TagRepository.reorder): the given ids that exist first, without
 * duplicates, then the other tags in their current order. current: every tag id, in position order. */
export function tagOrder(current: readonly string[], ids: readonly string[]): string[] {
  const known = new Set(current);
  const first = [...new Set(ids)].filter((id) => known.has(id));
  const placed = new Set(first);
  return [...first, ...current.filter((id) => !placed.has(id))];
}
