// Library view (design 10.2): filters, grouped list, bulk bar, side panel with the card inspector, row menu.
import { useMemo, useState } from "react";
import { useAppStore } from "@/app/store";
import { LibraryHeader } from "./LibraryHeader";
import { LibraryList } from "./LibraryList";
import { BulkBar } from "./BulkBar";
import { LibraryInspector } from "./LibraryInspector";
import { LibraryRowMenu, type LibraryMenuAnchor } from "./LibraryRowMenu";
import { useLibraryQuery } from "./use-library-query";
import { sortHits } from "./sort";

export function LibraryView() {
  const { hits, hiddenByOrigin } = useLibraryQuery();
  const librarySort = useAppStore((s) => s.settings.librarySort);
  const sorted = useMemo(() => sortHits(hits, librarySort), [hits, librarySort]);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [menu, setMenu] = useState<LibraryMenuAnchor | null>(null);

  function toggleCheck(cardId: string): void {
    setCheckedIds((previous) =>
      previous.includes(cardId) ? previous.filter((id) => id !== cardId) : [...previous, cardId],
    );
  }

  return (
    <div className="flex min-w-0 flex-1" data-testid="library-view">
      <div className="relative flex min-w-0 flex-1 flex-col">
        <LibraryHeader count={hits.length} />
        <LibraryList
          hits={sorted}
          hiddenByOrigin={hiddenByOrigin}
          activeCardId={activeCardId}
          checkedIds={checkedIds}
          onActivate={setActiveCardId}
          onToggleCheck={toggleCheck}
          onContextMenu={(cardId, x, y) => {
            // Like the board: the menu target is also the card shown in the panel.
            setActiveCardId(cardId);
            setMenu({ cardId, x, y });
          }}
        />
        {checkedIds.length > 0 && <BulkBar checkedIds={checkedIds} hits={sorted} onDone={() => setCheckedIds([])} />}
      </div>
      <LibraryInspector activeCardId={activeCardId} onClose={() => setActiveCardId(null)} />
      <LibraryRowMenu
        anchor={menu}
        hits={sorted}
        onClose={() => setMenu(null)}
        onDeleted={(cardId) => setActiveCardId((current) => (current === cardId ? null : current))}
      />
    </div>
  );
}
