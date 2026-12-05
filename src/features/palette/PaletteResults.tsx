// Left column of the palette: card results, label results and commands (design 10.1).
import { Type } from "lucide-react";
import { useAppStore } from "@/app/store";
import { timeLabel } from "@/domain/dates";
import type { LabelHit, SearchHit } from "@/domain/types";
import { Badge } from "@/ui/badge";
import { CommandGroup, CommandItem, CommandList } from "@/ui/command";
import { Kbd } from "@/features/common/Kbd";
import { StatusDot } from "@/features/common/StatusDot";
import { InStackChip } from "@/features/canvas/InStackChip";
import { Highlight } from "./highlight";
import type { PaletteCommand } from "./palette-commands";

interface PaletteResultsProps {
  hits: SearchHit[];
  labels: LabelHit[];
  words: string[];
  text: string;
  hasChips: boolean;
  /** The Generated filter hides the cards that match: the empty state says so. */
  hiddenByOrigin: boolean;
  commands: PaletteCommand[];
  onSelectCard(cardId: string): void;
  onSelectLabel(labelId: string): void;
  onSelectCommand(command: PaletteCommand): void;
}

export function PaletteResults({
  hits,
  labels,
  words,
  text,
  hasChips,
  hiddenByOrigin,
  commands,
  onSelectCard,
  onSelectLabel,
  onSelectCommand,
}: PaletteResultsProps) {
  const boards = useAppStore((s) => s.boards);
  const query = text.trim().toLowerCase();
  const hasQuery = query !== "" || hasChips;
  const visibleCommands = commands.filter((command) => command.label.toLowerCase().includes(query));

  return (
    <CommandList className="h-full max-h-none overflow-y-auto p-1.5">
      <CommandGroup heading={hasQuery ? "Cards" : "Recent cards"}>
        {hits.map((hit) => (
          <CardResultRow
            key={hit.summary.card.id}
            hit={hit}
            boards={boards}
            words={words}
            onSelect={() => onSelectCard(hit.summary.card.id)}
          />
        ))}
        {hits.length === 0 && (
          <div className="px-2 py-6 text-center text-sm text-muted-foreground" data-testid="palette-empty">
            {hiddenByOrigin ? "No cards. The Generated filter hides some cards." : "No cards found."}
          </div>
        )}
      </CommandGroup>
      {labels.length > 0 && (
        <CommandGroup heading="Labels">
          {labels.map((hit) => (
            <LabelResultRow
              key={hit.label.id}
              hit={hit}
              words={words}
              onSelect={() => onSelectLabel(hit.label.id)}
            />
          ))}
        </CommandGroup>
      )}
      {!hasChips && visibleCommands.length > 0 && (
        <CommandGroup heading="Commands">
          {visibleCommands.map((command) => (
            <CommandItem
              key={command.value}
              value={command.value}
              data-testid="palette-command"
              onSelect={() => onSelectCommand(command)}
              className="px-2 py-1.5"
            >
              <command.icon aria-hidden className="size-4" />
              <span className="text-[13px]">{command.label}</span>
              {command.shortcut !== undefined && <Kbd className="ml-auto">{command.shortcut}</Kbd>}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </CommandList>
  );
}

function LabelResultRow({ hit, words, onSelect }: { hit: LabelHit; words: string[]; onSelect(): void }) {
  return (
    <CommandItem
      value={`label:${hit.label.id}`}
      data-testid="palette-label-result"
      onSelect={onSelect}
      className="items-start gap-2 rounded-md px-2 py-2"
    >
      <Type aria-hidden className="mt-1 size-4 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium">
          <Highlight text={hit.label.text} words={words} />
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <Badge variant="outline">{hit.boardName}</Badge>
        <span className="text-[11px] text-muted-foreground">{timeLabel(hit.label.createdAt, new Date())}</span>
      </div>
    </CommandItem>
  );
}

function CardResultRow({
  hit,
  boards,
  words,
  onSelect,
}: {
  hit: SearchHit;
  boards: { id: string; name: string }[];
  words: string[];
  onSelect(): void;
}) {
  const card = hit.summary.card;
  const boardId = hit.summary.boardIds[0];
  const boardName = boardId === undefined ? null : (boards.find((board) => board.id === boardId)?.name ?? null);
  return (
    <CommandItem
      value={`card:${card.id}`}
      data-testid="palette-result"
      onSelect={onSelect}
      className="items-start gap-2 rounded-md px-2 py-2"
    >
      <StatusDot status={card.status} className="mt-1.5" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 truncate text-[13px] font-medium">
            {card.title === "" ? (
              <span className="text-muted-foreground">Untitled</span>
            ) : (
              <Highlight text={card.title} words={words} />
            )}
          </p>
          <InStackChip cardId={card.id} className="ml-auto" />
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          <Highlight text={hit.excerpt} words={words} />
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        {boardName === null ? (
          <Badge variant="outline" className="border-dashed">
            Unplaced
          </Badge>
        ) : (
          <Badge variant="outline">{boardName}</Badge>
        )}
        <span className="text-[11px] text-muted-foreground">{timeLabel(card.updatedAt, new Date())}</span>
      </div>
    </CommandItem>
  );
}
