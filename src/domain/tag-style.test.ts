import { describe, expect, it } from "vitest";
import { EMPTY_TAG_STYLE, isEmptyTagStyle, NO_CARD_STYLE, resolveCardStyle, sortTagsForSuggestion } from "./tag-style";
import type { Tag, TagColor, TagStyle } from "./types";

function tag(id: string, position: number, color: TagColor, style: Partial<TagStyle> | null, favorite = false): Tag {
  return {
    id,
    name: id,
    color,
    createdAt: "",
    style: style === null ? null : { ...EMPTY_TAG_STYLE, ...style },
    favorite,
    position,
  };
}

describe("resolveCardStyle", () => {
  it("gives no style without a styled tag, and fills the slots of one tag with its color", () => {
    expect(resolveCardStyle([])).toBe(NO_CARD_STYLE);
    expect(resolveCardStyle([tag("plain", 0, "blue", null)])).toBe(NO_CARD_STYLE);
    const resolved = resolveCardStyle([tag("urgent", 0, "rose", { outline: "rail", halo: true, mark: "sticker", icon: "exclamation" })]);
    expect(resolved).toEqual({
      silhouette: null,
      outline: { value: "rail", color: "rose", tagId: "urgent" },
      halo: { value: true, color: "rose", tagId: "urgent" },
      mark: { value: "sticker", icon: "exclamation", label: "urgent", color: "rose", tagId: "urgent" },
      surface: null,
      presence: null,
    });
  });

  it("gives a slot to the tag with the lower position, then by name; the other slots stay per tag", () => {
    const resolved = resolveCardStyle([
      tag("low", 5, "blue", { silhouette: "ticket", surface: "grid" }),
      tag("high", 1, "violet", { silhouette: "bubble-left" }),
    ]);
    expect(resolved.silhouette).toEqual({ value: "bubble-left", color: "violet", tagId: "high" });
    expect(resolved.surface).toEqual({ value: "grid", color: "blue", tagId: "low" });
    const tie = resolveCardStyle([tag("b", 0, "blue", { silhouette: "ticket" }), tag("a", 0, "rose", { silhouette: "note" })]);
    expect(tie.silhouette?.tagId).toBe("a");
  });

  it("turns the halo off on a faded card", () => {
    const resolved = resolveCardStyle([tag("urgent", 0, "rose", { halo: true }), tag("done", 1, "emerald", { presence: "faded" })]);
    expect(resolved.halo).toBeNull();
    expect(resolved.presence?.value).toBe("faded");
  });
});

describe("sortTagsForSuggestion", () => {
  it("puts favorites first, then name order without case in each group", () => {
    const tags = [tag("delta", 0, "blue", null), tag("Beta", 1, "blue", null, true), tag("alpha", 2, "blue", null), tag("charlie", 3, "blue", null, true)];
    expect(sortTagsForSuggestion(tags).map((item) => item.name)).toEqual(["Beta", "charlie", "alpha", "delta"]);
  });
});

describe("isEmptyTagStyle", () => {
  it("is true only when no slot is set; the icon alone is not a slot", () => {
    expect(isEmptyTagStyle(EMPTY_TAG_STYLE)).toBe(true);
    expect(isEmptyTagStyle({ ...EMPTY_TAG_STYLE, icon: "lock" })).toBe(true);
    expect(isEmptyTagStyle({ ...EMPTY_TAG_STYLE, halo: true })).toBe(false);
    expect(isEmptyTagStyle({ ...EMPTY_TAG_STYLE, presence: "flat" })).toBe(false);
  });
});
