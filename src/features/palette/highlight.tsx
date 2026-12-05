// Wraps case-insensitive matches of the search words in a mark element (design 10.1).
// Light: the yellow of the color theme, so the mark stays visible on warm theme backgrounds.
const MARK_CLASS =
  "rounded-sm bg-[color-mix(in_oklab,var(--swatch-yellow)_45%,transparent)] px-0.5 text-foreground dark:bg-amber-500/30";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function Highlight({ text, words }: { text: string; words: string[] }) {
  const pattern = words
    .filter((word) => word !== "")
    .map(escapeRegExp)
    .join("|");
  if (pattern === "") return <>{text}</>;
  const regex = new RegExp(`(${pattern})`, "gi");
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className={MARK_CLASS}>
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
