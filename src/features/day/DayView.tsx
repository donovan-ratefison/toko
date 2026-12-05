// The day view (change day-view): the reminders of one day on the horizontal ruler of the
// validated "Carnet" template. Drag reschedules to the minute, click on the ruler offers to
// create a reminder or to schedule an existing card, and the panel on the right is the same
// inspector as the library (editor, comments, history). Overdue cards ride the red rail.
// Below the axis live the day blocks (change day-blocks): a palette of block types that
// inserts, splits and repaints the bottom line, and warns when a reminder lands in sleep.
import { useMemo, useRef, useState } from "react";
import { useAppStore } from "@/app/store";
import { blockIndexAt, minutesOfNow, splitDayBlock } from "@/domain/timeblocks";
import { minutesOfDay, splitByDay, timeIsoAt } from "@/domain/day-schedule";
import { dayKey } from "@/domain/dates";
import type { DayBlock } from "@/domain/types";
import { LibraryInspector } from "@/features/library/LibraryInspector";
import { useNow } from "@/features/common/use-now";
import { notify } from "@/app/notify";
import { DayAxis, type DayHit } from "./DayAxis";
import { DayBlockPalette } from "./DayBlockPalette";
import { DayHeader } from "./DayHeader";
import { typeLabel } from "./DayBlockLine";
import { SchedulePicker } from "./SchedulePicker";
import { useDayBlocks } from "./use-day-blocks";
import { useDayQuery } from "./use-day-query";

const pad = (n: number): string => String(n).padStart(2, "0");

interface PaletteDrag {
  typeId: string;
  x: number;
  y: number;
}

export function DayView() {
  const hits = useDayQuery();
  const setReminder = useAppStore((s) => s.setReminder);
  const createScheduledCard = useAppStore((s) => s.createScheduledCard);
  const commitDayBlocks = useAppStore((s) => s.commitDayBlocks);
  const addTimeblockType = useAppStore((s) => s.addTimeblockType);
  const updateTimeblockType = useAppStore((s) => s.updateTimeblockType);
  const removeTimeblockType = useAppStore((s) => s.removeTimeblockType);
  const timeblockTypes = useAppStore((s) => s.timeblockTypes);
  const now = useNow(30_000);
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [newCardId, setNewCardId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ minutes: number } | null>(null);
  const { blocks } = useDayBlocks(day);
  // Live state of a line drag: the tints follow the pointer until the commit lands.
  const [draft, setDraft] = useState<DayBlock[] | null>(null);
  // A palette row dragged toward the line.
  const [paletteDrag, setPaletteDrag] = useState<PaletteDrag | null>(null);
  const dragTipRef = useRef<HTMLDivElement>(null);

  const shownBlocks = draft ?? blocks;

  // A deleted or archived card closes the panel (derived, no effect): undo reopens it.
  const activeCardGone =
    activeCardId !== null && activeCardId !== newCardId && !hits.some((hit) => hit.summary.card.id === activeCardId);
  const panelCardId = activeCardGone ? null : activeCardId;

  const cards = useMemo(() => hits.map((hit) => hit.summary.card), [hits]);
  const { overdue, scheduled } = useMemo(() => splitByDay(cards, day), [cards, day]);
  const items = useMemo<DayHit[]>(() => {
    const byId = new Map(hits.map((hit) => [hit.summary.card.id, hit]));
    return scheduled
      .map((item) => ({ hit: byId.get(item.card.id), minutes: item.minutes }))
      .filter((entry): entry is DayHit => entry.hit !== undefined);
  }, [hits, scheduled]);
  const overdueItems = useMemo<DayHit[]>(() => {
    const byId = new Map(hits.map((hit) => [hit.summary.card.id, hit]));
    return overdue
      .map((card) => ({ hit: byId.get(card.id), minutes: card.remindAt === null ? 0 : minutesOfDay(card.remindAt) }))
      .filter((entry): entry is DayHit => entry.hit !== undefined);
  }, [overdue, hits]);

  async function createAt(minutes: number): Promise<void> {
    const cardId = await createScheduledCard(timeIsoAt(day, minutes));
    if (cardId !== null) {
      setNewCardId(cardId);
      setActiveCardId(cardId);
    }
  }

  function describeBlockAt(minute: number): string | null {
    const block = shownBlocks[blockIndexAt(shownBlocks, Math.min(Math.max(minute, 0), 24 * 60 - 1))];
    if (block === undefined) return null;
    const label = typeLabel(timeblockTypes, block.typeId);
    return label === "" ? null : label;
  }

  // A reminder dropped inside a sleep block gets a way out (change day-blocks).
  function handleReschedule(cardId: string, remindAt: string | null): void {
    void setReminder([cardId], remindAt);
    if (remindAt === null || shownBlocks.length === 0) return;
    const at = new Date(remindAt);
    if (dayKey(at) !== day) return;
    const minutes = minutesOfDay(remindAt);
    const block = shownBlocks[blockIndexAt(shownBlocks, minutes)];
    if (block === undefined || block.typeId !== "tb-sleep") return;
    const work = shownBlocks.find((candidate) => candidate.typeId === "tb-work" && candidate.end > minutes);
    const target = work === undefined ? 9 * 60 : Math.max(work.start, minutes);
    notify(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)} is inside Sleep.`, {
      label: "Move to working time",
      run: () => void setReminder([cardId], timeIsoAt(day, target)),
    });
  }

  function startPaletteDrag(typeId: string, x: number, y: number): void {
    setPaletteDrag({ typeId, x, y });
    function onMove(event: PointerEvent): void {
      setPaletteDrag((current) => (current === null ? current : { ...current, x: event.clientX, y: event.clientY }));
    }
    function onUp(): void {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setPaletteDrag(null);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function dropPaletteType(minute: number): void {
    if (paletteDrag === null) return;
    void commitDayBlocks(day, splitDayBlock(shownBlocks, minute, paletteDrag.typeId));
  }

  return (
    <div className="flex min-w-0 flex-1" data-testid="day-view">
      <div className="flex min-w-0 flex-1 flex-col">
        <DayHeader day={day} onDay={setDay} scheduledCount={scheduled.length} overdueCount={overdue.length} />
        <DayAxis
          day={day}
          items={items}
          overdue={overdueItems}
          now={now}
          dragTipRef={dragTipRef}
          blocks={shownBlocks}
          types={timeblockTypes}
          dropType={paletteDrag?.typeId ?? null}
          onPreviewBlocks={setDraft}
          onCommitBlocks={(next) => void commitDayBlocks(day, next)}
          onDropBlockType={dropPaletteType}
          describeBlockAt={describeBlockAt}
          onSelect={setActiveCardId}
          onReschedule={handleReschedule}
          onCreate={(minutes) => void createAt(minutes)}
          onPickCard={(minutes) => setPicked({ minutes })}
        />
        <DayBlockPalette
          types={timeblockTypes}
          blocks={shownBlocks}
          onInsertAtNow={(typeId) => void commitDayBlocks(day, splitDayBlock(shownBlocks, minutesOfNow(now), typeId))}
          onAddType={(label, color) => void addTimeblockType(label, color)}
          onUpdateType={(id, label, color) => void updateTimeblockType(id, { label, color })}
          onRemoveType={(id) => void removeTimeblockType(id)}
          onDragStart={startPaletteDrag}
        />
      </div>
      {/* Collapsed while no card is selected: the ruler uses the full width. */}
      {panelCardId !== null && (
        <LibraryInspector
          activeCardId={panelCardId}
          onClose={() => setActiveCardId(null)}
          focusTitle={panelCardId === newCardId}
        />
      )}
      <SchedulePicker
        open={picked !== null}
        when={picked === null ? "" : `${pad(Math.floor(picked.minutes / 60))}:${pad(picked.minutes % 60)}`}
        onOpenChange={(open) => {
          if (!open) setPicked(null);
        }}
        onPick={(cardId) => {
          if (picked === null) return;
          void setReminder([cardId], timeIsoAt(day, picked.minutes));
        }}
      />
      {/* L'etiquette de drag : une seule, alimentee par les losanges des deux rails. */}
      <div
        ref={dragTipRef}
        data-testid="day-drag-tip"
        className="pointer-events-none fixed z-50 hidden -translate-x-1/2 -translate-y-[150%] rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-900 shadow-md"
      />
      {/* Fantome du type palette glisse vers la ligne. */}
      {paletteDrag !== null && (
        <div
          data-testid="day-block-drag-ghost"
          className="pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs shadow-md"
          style={{ left: paletteDrag.x + 10, top: paletteDrag.y + 8 }}
        >
          <span
            aria-hidden
            className="size-2.5 rounded-[3px]"
            style={{ background: timeblockTypes.find((type) => type.id === paletteDrag.typeId)?.color }}
          />
          {typeLabel(timeblockTypes, paletteDrag.typeId)}
        </div>
      )}
    </div>
  );
}
