// The highlight panel (change board-highlight): the library facets as a dialog, plus the
// list of saved highlights. Changes apply on "Apply"; the lens then fits the matches.
// The body mounts only while the dialog is open, so its working copy starts fresh each time.
import { useState } from "react";
import { Check, Flag, Trash2, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { CARD_STATUSES, STATUS_LABELS } from "@/domain/card";
import { UPDATED_RANGE_LABELS } from "@/domain/dates";
import { EMPTY_HIGHLIGHT_FACETS, hasFacets } from "@/domain/highlight";
import type { CardStatus, HighlightFacets, UpdatedRange } from "@/domain/types";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { ScrollArea } from "@/ui/scroll-area";
import { Switch } from "@/ui/switch";

function toggleValue<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((id) => id !== value) : [...values, value];
}

function FacetOption({ selected, onClick, children }: { selected: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-testid="highlight-facet-option"
      onClick={onClick}
      className={cn(
        "flex h-7 w-full items-center gap-2 rounded-md px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <span className="min-w-0 flex-1 truncate text-left">{children}</span>
      {selected && <Check aria-hidden className="size-3 shrink-0" />}
    </button>
  );
}

function FacetGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-foreground/70">{label}</p>
      <div className="ml-3.5 flex flex-col gap-0.5 border-l border-border pl-1.5">{children}</div>
    </div>
  );
}

export function HighlightPanel() {
  const open = useAppStore((state) => state.highlightPanelOpen);
  const setHighlightPanelOpen = useAppStore((state) => state.setHighlightPanelOpen);
  const active = useAppStore((state) => state.boardHighlight);
  return (
    <Dialog open={open} onOpenChange={setHighlightPanelOpen}>
      <DialogContent className="sm:max-w-[380px]" data-testid="highlight-panel">
        <DialogHeader>
          <DialogTitle>Highlight</DialogTitle>
        </DialogHeader>
        <HighlightPanelBody initialFacets={active?.facets ?? EMPTY_HIGHLIGHT_FACETS} />
      </DialogContent>
    </Dialog>
  );
}

/** The facet editor: one working copy per open, applied on demand. */
function HighlightPanelBody({ initialFacets }: { initialFacets: HighlightFacets }) {
  const active = useAppStore((state) => state.boardHighlight);
  const saved = useAppStore((state) => state.savedHighlights);
  const tags = useAppStore((state) => state.tags);
  const boards = useAppStore((state) => state.boards);
  const setBoardHighlight = useAppStore((state) => state.setBoardHighlight);
  const clearBoardHighlight = useAppStore((state) => state.clearBoardHighlight);
  const applySavedHighlight = useAppStore((state) => state.applySavedHighlight);
  const deleteSavedHighlight = useAppStore((state) => state.deleteSavedHighlight);
  const setHighlightPanelOpen = useAppStore((state) => state.setHighlightPanelOpen);
  const [facets, setFacets] = useState<HighlightFacets>(initialFacets);
  const patch = (part: Partial<HighlightFacets>) => setFacets((current) => ({ ...current, ...part }));

  return (
    <>
      <div className="flex flex-col gap-3">
        <Input
          value={facets.text}
          onChange={(event) => patch({ text: event.target.value })}
          placeholder="Search text..."
          data-testid="highlight-text"
        />
        <ScrollArea className="max-h-72">
          <div className="flex flex-col gap-3 pr-2">
            <FacetGroup label="Status">
              {CARD_STATUSES.map((status) => (
                <FacetOption
                  key={status}
                  selected={facets.statuses.includes(status)}
                  onClick={() => patch({ statuses: toggleValue(facets.statuses, status as CardStatus) })}
                >
                  {STATUS_LABELS[status]}
                </FacetOption>
              ))}
            </FacetGroup>
            {tags.length > 0 && (
              <FacetGroup label="Tag">
                {tags.map((tag) => (
                  <FacetOption
                    key={tag.id}
                    selected={facets.tagIds.includes(tag.id)}
                    onClick={() => patch({ tagIds: toggleValue(facets.tagIds, tag.id) })}
                  >
                    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TAG_DOT_CLASS[tag.color])} />
                    {tag.name}
                  </FacetOption>
                ))}
              </FacetGroup>
            )}
            <FacetGroup label="Board">
              <FacetOption
                selected={facets.boardIds.includes("unplaced")}
                onClick={() => patch({ boardIds: toggleValue(facets.boardIds, "unplaced") })}
              >
                Unplaced
              </FacetOption>
              {boards.map((board) => (
                <FacetOption
                  key={board.id}
                  selected={facets.boardIds.includes(board.id)}
                  onClick={() => patch({ boardIds: toggleValue(facets.boardIds, board.id) })}
                >
                  {board.name}
                </FacetOption>
              ))}
            </FacetGroup>
            <FacetGroup label="Updated">
              {(Object.keys(UPDATED_RANGE_LABELS) as UpdatedRange[]).map((range) => (
                <FacetOption key={range} selected={facets.updated === range} onClick={() => patch({ updated: range })}>
                  {UPDATED_RANGE_LABELS[range]}
                </FacetOption>
              ))}
            </FacetGroup>
            <label className="flex h-7 items-center justify-between gap-2 px-2 text-xs text-muted-foreground">
              Due reminder only
              <Switch checked={facets.due} onCheckedChange={(checked) => patch({ due: checked })} data-testid="highlight-due" />
            </label>
          </div>
        </ScrollArea>
        {saved.length > 0 && (
          <FacetGroup label="Saved">
            {saved.map((item) => (
              <div key={item.id} className="flex h-7 items-center gap-2 rounded-md px-2 text-xs hover:bg-accent">
                <button
                  type="button"
                  data-testid="highlight-saved-apply"
                  className="min-w-0 flex-1 truncate text-left"
                  onClick={() => {
                    applySavedHighlight(item.id);
                    setHighlightPanelOpen(false);
                  }}
                >
                  {item.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${item.name}`}
                  data-testid="highlight-saved-delete"
                  onClick={() => void deleteSavedHighlight(item.id)}
                  className="rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 aria-hidden className="size-3.5" />
                </button>
              </div>
            ))}
          </FacetGroup>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button
          data-testid="highlight-apply"
          disabled={!hasFacets(facets)}
          onClick={() => {
            setBoardHighlight(facets);
            setHighlightPanelOpen(false);
          }}
        >
          <Flag aria-hidden />
          Apply
        </Button>
        {active !== null && (
          <Button
            variant="outline"
            data-testid="highlight-panel-clear"
            onClick={() => {
              clearBoardHighlight();
              setHighlightPanelOpen(false);
            }}
          >
            <X aria-hidden />
            Clear
          </Button>
        )}
      </div>
    </>
  );
}
