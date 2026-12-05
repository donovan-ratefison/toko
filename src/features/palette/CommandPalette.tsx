// Command palette (design 10.1): search the library and run commands.
// The body mounts on each open, so its state starts fresh.
import { useState, type KeyboardEvent } from "react";
import { useAppStore } from "@/app/store";
import { plural } from "@/domain/text";
import type { Board, LabelHit, SearchHit } from "@/domain/types";
import { Command } from "@/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/ui/dialog";
import { Kbd } from "@/features/common/Kbd";
import { PaletteInput } from "./PaletteInput";
import { LabelPreview, PalettePreview } from "./PalettePreview";
import { PaletteResults } from "./PaletteResults";
import { usePaletteCommands, type PaletteCommand } from "./palette-commands";
import { usePaletteSearch, type PaletteSearch } from "./use-palette-search";

export function CommandPalette() {
  const paletteOpen = useAppStore((s) => s.paletteOpen);
  const closePalette = useAppStore((s) => s.closePalette);

  return (
    <Dialog
      open={paletteOpen}
      onOpenChange={(open) => {
        if (!open) closePalette();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        data-testid="command-palette"
        className="top-[88px] max-w-[820px] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[820px]"
      >
        <DialogTitle className="sr-only">Search palette</DialogTitle>
        {paletteOpen && <PaletteBody />}
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody() {
  const closePalette = useAppStore((s) => s.closePalette);
  const setView = useAppStore((s) => s.setView);
  const openCard = useAppStore((s) => s.openCard);
  const openFloating = useAppStore((s) => s.openFloating);
  const openLabel = useAppStore((s) => s.openLabel);
  const bringCard = useAppStore((s) => s.bringCard);
  const mode = useAppStore((s) => s.paletteMode);
  const focusCardId = useAppStore((s) => s.focusCardId);
  const boards = useAppStore((s) => s.boards);
  const boardId = useAppStore((s) => s.board?.id ?? null);
  const allCommands = usePaletteCommands();
  // Bring and reference modes only pick a card: a command (for example "Go to board") must not take the Enter key.
  const commands = mode === "open" ? allCommands : [];
  const search = usePaletteSearch(boardId);
  // Reference mode does not offer the focused card: it is already open in the focus editor.
  const hits =
    mode === "reference" && focusCardId !== null
      ? search.hits.filter((hit) => hit.summary.card.id !== focusCardId)
      : search.hits;
  // The labels belong to the plain search only: they cannot become a reference or be brought.
  const labels = mode === "open" ? search.labels : [];
  const searchView = hits === search.hits ? search : { ...search, hits };
  // Starts empty: cmdk selects the first item on mount.
  const [activeValue, setActiveValue] = useState("");

  const activeLabel = findActiveLabel(labels, activeValue) ?? (hits.length === 0 && activeValue === "" ? labels[0] ?? null : null);
  const activeHit = activeLabel === null ? findActiveHit(hits, activeValue) : null;

  function openActiveCard(): void {
    if (activeHit === null) return;
    void openCard(activeHit.summary.card.id);
  }

  function openActiveReference(): void {
    if (activeHit === null) return;
    openReference(activeHit.summary.card.id);
  }

  function openReference(cardId: string): void {
    openFloating(cardId);
    closePalette();
  }

  function openActiveLabel(): void {
    if (activeLabel === null) return;
    closePalette();
    void openLabel(activeLabel.label);
  }

  function bringHere(cardId: string): void {
    setView("board");
    void bringCard(cardId, "here");
    closePalette();
  }

  function bringActiveHere(): void {
    if (activeHit === null) return;
    bringHere(activeHit.summary.card.id);
  }

  function bringActiveCopy(): void {
    if (activeHit === null) return;
    void bringCard(activeHit.summary.card.id, "copy");
    closePalette();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const command = commands.find((candidate) => candidate.value === activeValue);
    if (command !== undefined) {
      command.run();
      closePalette();
      return;
    }
    // The active item decides: a label jumps to its board, a card follows the mode.
    if (activeLabel !== null) {
      if (!event.ctrlKey && !event.altKey) openActiveLabel();
      return;
    }
    // Reference mode never navigates: bring shortcuts would leave the focused editor.
    if (mode === "reference") {
      if (!event.ctrlKey && !event.altKey) openActiveReference();
      return;
    }
    if (event.ctrlKey) bringActiveHere();
    else if (event.altKey) bringActiveCopy();
    // Opened from an empty board: the chosen card comes here instead of opening its own board.
    else if (mode === "bring") bringActiveHere();
    else openActiveCard();
  }

  function handleSelectCommand(command: PaletteCommand): void {
    command.run();
    closePalette();
  }

  function insertPrefix(prefix: string): void {
    search.setInputValue(search.text === "" ? prefix : `${search.text} ${prefix}`);
  }

  return (
    <Command shouldFilter={false} loop value={activeValue} onValueChange={setActiveValue} onKeyDown={handleKeyDown}>
      <PaletteInput
        value={search.text}
        chips={search.chips}
        onlyBoard={search.onlyBoard}
        showArchived={search.showArchived}
        onValueChange={search.setInputValue}
        onRemoveChip={search.removeChip}
        onInputKeyDown={search.handleInputKeyDown}
        onInsertPrefix={insertPrefix}
        onOnlyBoardChange={search.setOnlyBoard}
        onShowArchivedChange={search.setShowArchived}
      />
      <PaletteContent
        search={searchView}
        commands={commands}
        hits={hits}
        labels={labels}
        activeHit={activeHit}
        activeLabel={activeLabel}
        boards={boards}
        mode={mode}
        onOpenCard={(cardId) =>
          mode === "bring" ? bringHere(cardId) : mode === "reference" ? openReference(cardId) : void openCard(cardId)
        }
        onSelectLabel={(labelId) => {
          const hit = labels.find((candidate) => candidate.label.id === labelId);
          if (hit !== undefined) {
            closePalette();
            void openLabel(hit.label);
          }
        }}
        onSelectCommand={handleSelectCommand}
        onOpen={activeLabel !== null ? openActiveLabel : mode === "reference" ? openActiveReference : openActiveCard}
        onOpenLabel={openActiveLabel}
        onBringHere={bringActiveHere}
        onBringCopy={bringActiveCopy}
      />
      <PaletteFooter count={hits.length + labels.length} mode={mode} />
    </Command>
  );
}

/** The active hit follows the cmdk selection, with a fallback on the first result. */
function findActiveHit(hits: SearchHit[], activeValue: string): SearchHit | null {
  return hits.find((hit) => `card:${hit.summary.card.id}` === activeValue) ?? (hits[0] ?? null);
}

interface PaletteContentProps {
  search: PaletteSearch;
  commands: PaletteCommand[];
  hits: SearchHit[];
  labels: LabelHit[];
  activeHit: SearchHit | null;
  activeLabel: LabelHit | null;
  boards: Board[];
  mode: "open" | "bring" | "reference";
  onOpenCard(cardId: string): void;
  onSelectLabel(labelId: string): void;
  onSelectCommand(command: PaletteCommand): void;
  onOpen(): void;
  onOpenLabel(): void;
  onBringHere(): void;
  onBringCopy(): void;
}

function PaletteContent({
  search,
  commands,
  hits,
  labels,
  activeHit,
  activeLabel,
  boards,
  mode,
  onOpenCard,
  onSelectLabel,
  onSelectCommand,
  onOpen,
  onOpenLabel,
  onBringHere,
  onBringCopy,
}: PaletteContentProps) {
  const boardNames =
    activeHit === null
      ? []
      : activeHit.summary.boardIds
          .map((boardId) => boards.find((board) => board.id === boardId)?.name)
          .filter((name) => name !== undefined);
  return (
    <div className="grid h-[420px] grid-cols-[1fr_340px]">
      <PaletteResults
        hits={hits}
        labels={labels}
        words={search.words}
        text={search.text}
        hasChips={search.chips.length > 0}
        hiddenByOrigin={search.hiddenByOrigin}
        commands={commands}
        onSelectCard={onOpenCard}
        onSelectLabel={onSelectLabel}
        onSelectCommand={onSelectCommand}
      />
      {activeLabel === null ? (
        <PalettePreview
          hit={activeHit}
          words={search.words}
          boardNames={boardNames}
          mode={mode}
          onOpen={onOpen}
          onBringHere={onBringHere}
          onBringCopy={onBringCopy}
        />
      ) : (
        <LabelPreview hit={activeLabel} words={search.words} onOpen={onOpenLabel} />
      )}
    </div>
  );
}

/** The active label hit follows the cmdk selection, with a fallback on the first result. */
function findActiveLabel(labels: LabelHit[], activeValue: string): LabelHit | null {
  return labels.find((hit) => `label:${hit.label.id}` === activeValue) ?? null;
}

function PaletteFooter({ count, mode }: { count: number; mode: "open" | "bring" | "reference" }) {
  const enterLabel = mode === "bring" ? "Bring here" : mode === "reference" ? "Open as reference" : "Open";
  return (
    <footer className="flex items-center gap-3 border-t border-border px-3 py-2 text-xs text-muted-foreground">
      <FooterHint keys="↑ ↓" label="Navigate" />
      <FooterHint keys="Enter" label={enterLabel} />
      {mode === "open" && <FooterHint keys="Ctrl Enter" label="Bring here" />}
      {mode !== "reference" && <FooterHint keys="Alt Enter" label="Bring a copy" />}
      <FooterHint keys="Esc" label="Close" />
      <span className="ml-auto" data-testid="palette-count">
        {plural(count, "result")}
      </span>
    </footer>
  );
}

function FooterHint({ keys, label }: { keys: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      {keys.split(" ").map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}{" "}
      {label}
    </span>
  );
}
