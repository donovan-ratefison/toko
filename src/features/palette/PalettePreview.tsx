// Right column of the palette: full content of the active result (design 10.1).
import { MessageSquare, Type } from "lucide-react";
import { bodyWithoutAutoTitle, previewText, STATUS_LABELS } from "@/domain/card";
import { timeLabel } from "@/domain/dates";
import type { LabelHit, SearchHit } from "@/domain/types";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Kbd } from "@/features/common/Kbd";
import { StatusDot } from "@/features/common/StatusDot";
import { TagChip } from "@/features/common/TagChip";
import { Highlight } from "./highlight";

interface PalettePreviewProps {
  hit: SearchHit | null;
  words: string[];
  boardNames: string[];
  mode: "open" | "bring" | "reference";
  onOpen(): void;
  onBringHere(): void;
  onBringCopy(): void;
}

/** Right column for an active label: text, board and the jump action (change board-labels). */
export function LabelPreview({ hit, words, onOpen }: { hit: LabelHit; words: string[]; onOpen(): void }) {
  return (
    <div className="flex min-h-0 flex-col border-l border-border p-4" data-testid="palette-preview">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Type aria-hidden className="size-3" />
        Label
      </div>
      <h2 className="mt-1.5 text-[15px] font-medium leading-snug">
        <Highlight text={hit.label.text} words={words} />
      </h2>
      <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
        On board:
        <Badge variant="outline">{hit.boardName}</Badge>
      </p>
      <div className="min-h-0 flex-1" />
      <p className="pt-2 text-[11px] text-muted-foreground">Created {timeLabel(hit.label.createdAt, new Date())}</p>
      <div className="flex items-center gap-2 pt-3">
        <Button variant="outline" size="sm" data-testid="palette-open" onClick={onOpen}>
          Open
          <Kbd>Enter</Kbd>
        </Button>
      </div>
    </div>
  );
}

export function PalettePreview({ hit, words, boardNames, mode, onOpen, onBringHere, onBringCopy }: PalettePreviewProps) {
  if (hit === null) {
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-sm text-muted-foreground" data-testid="palette-preview">
        Select a card to see its content.
      </div>
    );
  }
  const card = hit.summary.card;
  return (
    <div className="flex min-h-0 flex-col border-l border-border p-4" data-testid="palette-preview">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <StatusDot status={card.status} />
        {STATUS_LABELS[card.status]}
        {hit.summary.commentCount > 0 && (
          <span className="ml-auto flex items-center gap-1">
            <MessageSquare aria-hidden className="size-3" />
            {hit.summary.commentCount}
          </span>
        )}
      </div>
      <h2 className="mt-1.5 text-[15px] font-medium leading-snug">
        {card.title === "" ? (
          <span className="text-muted-foreground">Untitled</span>
        ) : (
          <Highlight text={card.title} words={words} />
        )}
      </h2>
      <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        On boards:
        {boardNames.length === 0 ? (
          <Badge variant="outline" className="border-dashed">
            Unplaced
          </Badge>
        ) : (
          boardNames.map((name) => (
            <Badge key={name} variant="secondary">
              {name}
            </Badge>
          ))
        )}
      </p>
      {hit.summary.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {hit.summary.tags.map((tag) => (
            <TagChip key={tag.id} tag={tag} />
          ))}
        </div>
      )}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto whitespace-pre-line text-sm leading-relaxed">
        <Highlight text={previewText(bodyWithoutAutoTitle(card), 2000)} words={words} />
      </div>
      <p className="pt-2 text-[11px] text-muted-foreground">Updated {timeLabel(card.updatedAt, new Date())}</p>
      {mode === "reference" ? (
        <div className="flex items-center gap-2 pt-3">
          <Button variant="outline" size="sm" data-testid="palette-open" onClick={onOpen}>
            Open as reference
            <Kbd>Enter</Kbd>
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 pt-3">
            <Button variant="outline" size="sm" data-testid="palette-open" onClick={onOpen}>
              Open
              <Kbd>Enter</Kbd>
            </Button>
            <Button size="sm" data-testid="palette-bring-here" onClick={onBringHere}>
              Bring here
              <Kbd>Ctrl Enter</Kbd>
            </Button>
          </div>
          <Button variant="link" size="sm" data-testid="palette-bring-copy" onClick={onBringCopy} className="mt-1 self-start px-0">
            Bring a copy
            <Kbd>Alt Enter</Kbd>
          </Button>
        </>
      )}
    </div>
  );
}
