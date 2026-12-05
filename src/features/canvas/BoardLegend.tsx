// Board legend (change tag-styles R7, mockup section 7): the styled tags of the cards on this board,
// with the card count. Hover or focus on a row shows the cards of this tag like the board highlight,
// without a change to the saved or active highlight.
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { ChevronDown } from "lucide-react";
import { isCardShownOnBoard } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { Tag } from "@/domain/types";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { TagStylePreview } from "@/features/common/TagStylePreview";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";

const COLLAPSED_KEY = "pf-tag-legend-collapsed";

/** The tag of the legend row under the pointer or the focus. View state only, never saved.
 * Each card node reads it: a hover does not rebuild the React Flow nodes. */
export const useLegendPreview = create<{ tagId: string | null }>(() => ({ tagId: null }));

/** The legend state of one card: "match" or "dim" while a row is hovered, else null. */
export function useLegendMark(tags: readonly Tag[]): "match" | "dim" | null {
  return useLegendPreview((state) =>
    state.tagId === null ? null : tags.some((tag) => tag.id === state.tagId) ? "match" : "dim",
  );
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, String(collapsed));
  } catch {
    // No storage (private mode): the choice lasts for this session only.
  }
}

/** Styled tags on the shown cards of the board, in position order, with their card count. */
function useLegendRows(): { tag: Tag; count: number }[] {
  const placements = useAppStore((state) => state.placements);
  const cards = useAppStore((state) => state.cards);
  const cardTags = useAppStore((state) => state.cardTags);
  const tags = useAppStore((state) => state.tags);
  const settings = useAppStore((state) => state.settings);
  const board = useAppStore((state) => state.board);
  return useMemo(() => {
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (const placement of placements) {
      if (seen.has(placement.cardId) || !isCardShownOnBoard({ cards, settings, board }, placement.cardId)) continue;
      seen.add(placement.cardId);
      for (const tagId of cardTags[placement.cardId] ?? []) counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
    }
    return tags
      .filter((tag) => tag.style !== null && counts.has(tag.id))
      .sort((a, b) => a.position - b.position)
      .map((tag) => ({ tag, count: counts.get(tag.id) ?? 0 }));
  }, [placements, cards, cardTags, tags, settings, board]);
}

function LegendRow({ tag, count }: { tag: Tag; count: number }) {
  // A row can go away under the pointer (collapse, board switch, tag removed): no mouseleave then.
  useEffect(
    () => () => {
      if (useLegendPreview.getState().tagId === tag.id) useLegendPreview.setState({ tagId: null });
    },
    [tag.id],
  );
  const show = () => useLegendPreview.setState({ tagId: tag.id });
  // Back to the row with the focus, if any: the pointer leaves, the keyboard place stays.
  const hide = () => {
    const focused = document.activeElement?.closest<HTMLElement>('[data-testid="board-legend-row"]');
    useLegendPreview.setState({ tagId: focused?.dataset.tagId ?? null });
  };
  return (
    <button
      type="button"
      data-testid="board-legend-row"
      data-tag-id={tag.id}
      aria-label={`${tag.name}: ${count === 1 ? "1 card" : `${count} cards`}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className="flex h-9 w-full shrink-0 items-center gap-2 rounded-sm px-2 text-left text-[13px] outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <TagStylePreview name={tag.name} color={tag.color} style={tag.style} zoom="near" size="mini" />
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])} />
      <span className="min-w-0 truncate">{tag.name}</span>
      <span className="ml-auto text-xs tabular-nums text-muted-foreground">{count}</span>
    </button>
  );
}

export function BoardLegend() {
  const rows = useLegendRows();
  const highlightActive = useAppStore((state) => state.boardHighlight !== null);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  if (rows.length === 0 || highlightActive) return null;

  const toggle = () => {
    writeCollapsed(!collapsed);
    setCollapsed(!collapsed);
  };
  return (
    // Above the canvas controls (bottom-3, 38 px high), also when they lift above the dock (bottom-24).
    <section
      aria-label="Tag styles on this board"
      data-testid="board-legend"
      className="absolute bottom-14 left-3 z-10 w-56 rounded-md border border-border bg-card p-1 shadow-sm @max-[45rem]:bottom-36"
    >
      <div className="flex items-center gap-2 py-0.5 pl-2">
        <p className="text-[11px] font-medium text-muted-foreground">Tag styles</p>
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto text-muted-foreground"
          aria-label={collapsed ? "Show the legend" : "Hide the legend"}
          aria-expanded={!collapsed}
          data-testid="board-legend-toggle"
          onClick={toggle}
        >
          <ChevronDown aria-hidden className={cn(collapsed && "rotate-180")} />
        </Button>
      </div>
      {!collapsed && (
        <div className="flex max-h-64 flex-col overflow-y-auto">
          {rows.map(({ tag, count }) => (
            <LegendRow key={tag.id} tag={tag} count={count} />
          ))}
        </div>
      )}
    </section>
  );
}
