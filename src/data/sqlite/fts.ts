// Builds an FTS5 prefix query: each word becomes "word"* with inner quotes doubled.
export function toFtsQuery(query: string): string | null {
  const words = query.split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) return null;
  return words.map((word) => `"${word.replaceAll('"', '""')}"*`).join(" ");
}
