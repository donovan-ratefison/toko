// List of the library view: sticky group headers and rows (design 10.2).
import { useMemo } from "react";
import { useAppStore } from "@/app/store";
import type { SearchHit } from "@/domain/types";
import { groupHits } from "./group";
import { LibraryRow } from "./LibraryRow";

interface LibraryListProps {
  hits: SearchHit[];
  /** The Generated filter hides the cards that match: the empty state says so. */
  hiddenByOrigin: boolean;
  activeCardId: string | null;
  checkedIds: string[];
  onActivate(cardId: string): void;
  onToggleCheck(cardId: string): void;
  onContextMenu(cardId: string, x: number, y: number): void;
}

export function LibraryList({ hits, hiddenByOrigin, activeCardId, checkedIds, onActivate, onToggleCheck, onContextMenu }: LibraryListProps) {
  const boards = useAppStore((s) => s.boards);
  const groupBy = useAppStore((s) => s.libraryFilter.groupBy);
  const groups = useMemo(() => groupHits(hits, groupBy, boards, new Date()), [hits, groupBy, boards]);

  if (hits.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground" data-testid="library-empty">
        {hiddenByOrigin ? "No cards. The Generated filter hides some cards." : "No cards match these filters."}
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {groups.map((group) => (
        <section key={group.key}>
          <div
            className="sticky top-0 z-10 border-b border-border/60 bg-background/90 px-6 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur"
            data-testid="library-group"
          >
            {group.label}
          </div>
          {group.hits.map((hit) => {
            const cardId = hit.summary.card.id;
            return (
              <LibraryRow
                key={cardId}
                hit={hit}
                boards={boards}
                active={cardId === activeCardId}
                checked={checkedIds.includes(cardId)}
                onActivate={() => onActivate(cardId)}
                onToggleCheck={() => onToggleCheck(cardId)}
                onContextMenu={(x, y) => onContextMenu(cardId, x, y)}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}
