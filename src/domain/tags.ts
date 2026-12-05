import type { TagColor } from "@/domain/types";

export const TAG_COLORS: TagColor[] = ["orange", "violet", "amber", "teal", "blue", "rose", "emerald", "zinc"];

export function nextTagColor(tagCount: number): TagColor {
  return TAG_COLORS[tagCount % TAG_COLORS.length];
}

export function normalizeTagName(name: string): string {
  return name.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 40).trimEnd();
}
