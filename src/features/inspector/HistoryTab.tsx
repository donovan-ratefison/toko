// History tab: revision tree, first click shows the diff, second click restores
// (feedback-1, design 5.5, PRD O6).
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { buildRevisionTree } from "@/domain/revision-tree";
import type { Card } from "@/domain/types";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/ui/scroll-area";
import { DiffView } from "./DiffView";
import { RevisionTree } from "./RevisionTree";
import { useCardDetails } from "./use-card-details";

interface HistoryTabProps {
  card: Card;
}

export function HistoryTab({ card }: HistoryTabProps) {
  const restoreRevision = useAppStore((s) => s.restoreRevision);
  const details = useCardDetails(card.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const revisions = details?.revisions ?? [];
  const tree = buildRevisionTree(revisions);
  const selected = revisions.find((revision) => revision.id === selectedId) ?? null;
  const now = new Date();

  // First click selects and shows the diff, second click on the same row restores.
  function select(revisionId: string): void {
    if (selectedId === revisionId) {
      setSelectedId(null);
      void restoreRevision(card.id, revisionId);
    } else {
      setSelectedId(revisionId);
    }
  }

  // Split like the editor view: the tree on top, the diff in its own pane below, each with its own scroll.
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Escape") setSelectedId(null);
      }}
    >
      <ScrollArea data-testid="history-tree-pane" className={cn("min-h-0", selected === null ? "flex-1" : "flex-[2]")}>
        <div className="px-4 py-2">
          {revisions.length === 0 && (
          <p className="py-3 text-xs text-muted-foreground">
            No revisions yet. Edits save 2 seconds after you stop typing. Saves within 5 minutes merge into the latest revision, so the tree stays short.
          </p>
        )}
        {revisions.length > 0 && (
          <RevisionTree
            card={card}
            rows={tree.rows}
            columns={tree.columns}
            now={now}
            selectedId={selectedId}
            onSelect={select}
          />
        )}
        </div>
      </ScrollArea>
      {selected !== null && (
        <ScrollArea data-testid="history-diff-pane" className="min-h-0 flex-[3] border-t border-border">
          <div className="px-4 py-2">
            <DiffView card={card} revision={selected} />
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
