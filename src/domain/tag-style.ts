// Tag styles (change tag-styles): presets and the rule that turns the tags of a card into one look.
import type { Tag, TagColor, TagIcon, TagMark, TagOutline, TagPresence, TagSilhouette, TagStyle, TagSurface } from "./types";

/** A style with every slot empty. */
export const EMPTY_TAG_STYLE: TagStyle = {
  silhouette: null,
  outline: null,
  halo: false,
  mark: null,
  icon: "check",
  surface: null,
  presence: null,
};

export interface TagStylePreset {
  /** Also the name the preset is shown with. */
  id: "note" | "reply" | "mail" | "todo" | "ref" | "done" | "blocked" | "waiting" | "urgent" | "idea";
  group: "nature" | "state";
  /** One line for the preset select. */
  summary: string;
  /** The color of the mockup. A preset never changes the tag color. */
  color: TagColor;
  style: TagStyle;
}

const preset = (style: Partial<TagStyle>): TagStyle => ({ ...EMPTY_TAG_STYLE, ...style });

export const TAG_STYLE_PRESETS: readonly TagStylePreset[] = [
  { id: "note", group: "nature", summary: "Note, Lined", color: "amber", style: preset({ silhouette: "note", surface: "lined" }) },
  { id: "reply", group: "nature", summary: "Bubble, left", color: "violet", style: preset({ silhouette: "bubble-left" }) },
  { id: "mail", group: "nature", summary: "Letter", color: "blue", style: preset({ silhouette: "letter" }) },
  { id: "todo", group: "nature", summary: "Ticket", color: "teal", style: preset({ silhouette: "ticket" }) },
  { id: "ref", group: "nature", summary: "Tab, Double", color: "orange", style: preset({ silhouette: "tab", outline: "double" }) },
  { id: "done", group: "state", summary: "Stamp check, Faded", color: "emerald", style: preset({ mark: "stamp", icon: "check", presence: "faded" }) },
  { id: "blocked", group: "state", summary: "Sticker lock, Hatched", color: "zinc", style: preset({ mark: "sticker", icon: "lock", surface: "hatched" }) },
  { id: "waiting", group: "state", summary: "Dashed, Sticker hourglass", color: "amber", style: preset({ outline: "dashed", mark: "sticker", icon: "hourglass" }) },
  { id: "urgent", group: "state", summary: "Left rail, Halo, Sticker !", color: "rose", style: preset({ outline: "rail", halo: true, mark: "sticker", icon: "exclamation" }) },
  { id: "idea", group: "state", summary: "Dashed, Watermark light bulb", color: "violet", style: preset({ outline: "dashed", mark: "watermark", icon: "lightbulb" }) },
];

/** Style given to a system tag when the app creates it (the migration 0036 sets the same for existing tags
 * that keep the 0035 default). */
export function defaultStyleForTag(name: string): TagStyle | null {
  return name === "agent-reply" || name === "bot-answer" ? preset({ silhouette: "bubble-left", mark: "badge", icon: "bot" }) : null;
}

/** True when the style fills no slot: store null instead. */
export function isEmptyTagStyle(style: TagStyle): boolean {
  return (
    style.silhouette === null &&
    style.outline === null &&
    !style.halo &&
    style.mark === null &&
    style.surface === null &&
    style.presence === null
  );
}

export interface ResolvedSlot<T> {
  value: T;
  color: TagColor;
  /** The tag that fills the slot. */
  tagId: string;
}

/** The look of one card: each slot comes from the first tag (lowest position) that fills it. */
export interface ResolvedCardStyle {
  silhouette: ResolvedSlot<TagSilhouette> | null;
  outline: ResolvedSlot<TagOutline> | null;
  halo: ResolvedSlot<true> | null;
  /** label: the tag name, the text of a stamp. */
  mark: (ResolvedSlot<TagMark> & { icon: TagIcon; label: string }) | null;
  surface: ResolvedSlot<TagSurface> | null;
  presence: ResolvedSlot<TagPresence> | null;
}

export const NO_CARD_STYLE: ResolvedCardStyle = {
  silhouette: null,
  outline: null,
  halo: null,
  mark: null,
  surface: null,
  presence: null,
};

function byPosition(a: Tag, b: Tag): number {
  return a.position - b.position || a.name.localeCompare(b.name);
}

/**
 * The tags of a card, in any order, give one look. A tag fills the slots its style sets. When two tags
 * set the same slot, the tag with the lower position wins. A faded card has no halo: a finished card
 * does not ask for attention.
 */
export function resolveCardStyle(tags: readonly Tag[]): ResolvedCardStyle {
  const styled = tags.filter((tag) => tag.style !== null).sort(byPosition);
  if (styled.length === 0) return NO_CARD_STYLE;
  const slot = <T>(pick: (style: TagStyle) => T | null | false): ResolvedSlot<T> | null => {
    for (const tag of styled) {
      const value = pick(tag.style as TagStyle);
      if (value !== null && value !== false) return { value, color: tag.color, tagId: tag.id };
    }
    return null;
  };
  const presence = slot((style) => style.presence);
  const markTag = styled.find((tag) => tag.style?.mark != null);
  return {
    silhouette: slot((style) => style.silhouette),
    outline: slot((style) => style.outline),
    halo: presence?.value === "faded" ? null : slot((style) => (style.halo ? (true as const) : null)),
    mark:
      markTag === undefined || markTag.style === null || markTag.style.mark === null
        ? null
        : { value: markTag.style.mark, icon: markTag.style.icon, label: markTag.name, color: markTag.color, tagId: markTag.id },
    surface: slot((style) => style.surface),
    presence,
  };
}

/** Tags for a suggestion list: favorites first, then the others; name order inside each group. */
export function sortTagsForSuggestion(tags: readonly Tag[]): Tag[] {
  return [...tags].sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
  );
}
