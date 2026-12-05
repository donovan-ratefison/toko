// Diff of one revision against the current card body (design 9.2).
import { diffLines, type DiffLine } from "@/domain/diff";
import type { Card, CardRevision } from "@/domain/types";
import { cn } from "@/lib/utils";

interface DiffViewProps {
  card: Card;
  revision: CardRevision;
}

const LINE_CLASS: Record<DiffLine["kind"], string> = {
  same: "text-muted-foreground",
  added: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  removed: "bg-red-500/10 text-red-700 dark:text-red-400",
};

const LINE_PREFIX: Record<DiffLine["kind"], string> = {
  same: "  ",
  added: "+ ",
  removed: "- ",
};

export function DiffView({ card, revision }: DiffViewProps) {
  const lines = diffLines(revision.bodyMd, card.bodyMd);
  return (
    <div data-testid="revision-diff" className="mt-2 rounded-md border border-border py-2">
      <p className="px-2 pb-2 text-xs text-muted-foreground">
        Changes from this revision to the current version
      </p>
      {lines.map((line, index) => (
        <p
          key={index}
          className={cn("whitespace-pre-wrap px-2 font-mono text-xs", LINE_CLASS[line.kind])}
        >
          {LINE_PREFIX[line.kind] + line.text}
        </p>
      ))}
    </div>
  );
}
