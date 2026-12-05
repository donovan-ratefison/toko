export type MergeSeparator = "blank" | "rule" | "heading";

export function mergeMarkdown(parts: { title: string; bodyMd: string }[], separator: MergeSeparator): string {
  const bodies = parts.map((part) => part.bodyMd.trim());
  if (separator === "rule") return bodies.join("\n\n---\n\n");
  if (separator === "blank") return bodies.join("\n\n");
  return parts.map((part, index) => `## ${part.title || "Untitled"}\n\n${bodies[index]}`).join("\n\n");
}
