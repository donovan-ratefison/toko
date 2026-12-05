// Palette of the day blocks (change day-blocks): the vertical list of block types below the
// axis. A row inserts its type at the current time (+), drops onto the line by drag, edits
// its label and color (pencil, built-in types included), and removes itself when unused (x).
// The form at the bottom adds a new type.
import { useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import type { DayBlock, TimeblockType } from "@/domain/types";
import { cn } from "@/lib/utils";

/** Evenly spaced hues: swatches must stay distinguishable at a glance. */
const SWATCHES = ["#ef4444", "#f59e0b", "#84cc16", "#10b981", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899"];

interface DayBlockPaletteProps {
  types: TimeblockType[];
  blocks: DayBlock[];
  /** Inserts the type at the current minute of the shown day. */
  onInsertAtNow(typeId: string): void;
  onAddType(label: string, color: string): void;
  /** Renames and recolors a type (built-in ones included). */
  onUpdateType(id: string, label: string, color: string): void;
  onRemoveType(id: string): void;
  /** Starts the drag of a palette row onto the line. */
  onDragStart(typeId: string, x: number, y: number): void;
}

/** One row of color swatches; the selected color carries a ring. */
function SwatchRow({ value, onSelect }: { value: string; onSelect(color: string): void }) {
  return (
    <span className="flex items-center gap-1" data-testid="day-block-swatch-row">
      {SWATCHES.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`Color ${color}`}
          aria-pressed={value === color}
          onClick={() => onSelect(color)}
          className={cn(
            "size-4 rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === color && "ring-2 ring-ring ring-offset-1 ring-offset-card",
          )}
          style={{ background: color }}
        />
      ))}
    </span>
  );
}

export function DayBlockPalette({ types, blocks, onInsertAtNow, onAddType, onUpdateType, onRemoveType, onDragStart }: DayBlockPaletteProps) {
  const [name, setName] = useState("");
  const [swatch, setSwatch] = useState(SWATCHES[0]);
  const [editing, setEditing] = useState<{ id: string; label: string; color: string } | null>(null);

  const counts = new Map<string, number>();
  for (const block of blocks) counts.set(block.typeId, (counts.get(block.typeId) ?? 0) + 1);

  function submitAdd(): void {
    const label = name.trim();
    if (label === "") return;
    onAddType(label, swatch);
    setName("");
  }

  function submitEdit(): void {
    if (editing === null) return;
    const label = editing.label.trim();
    if (label === "") return;
    onUpdateType(editing.id, label, editing.color);
    setEditing(null);
  }

  return (
    <section
      data-testid="day-block-palette"
      className="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border border-border bg-card"
    >
      <h2 className="sticky top-0 z-[1] shrink-0 border-b border-border bg-card px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Block types
      </h2>
      <div className="flex flex-col">
        {types.map((type) => {
          const used = counts.get(type.id) ?? 0;
          const isEditing = editing?.id === type.id;
          if (isEditing && editing !== null) {
            return (
              <div key={type.id} data-type-id={type.id} className="border-b border-border px-3 py-2 last:border-b-0">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={editing.label}
                    onChange={(event) => setEditing({ ...editing, label: event.target.value })}
                    aria-label="Block type name"
                    data-testid="day-block-edit-name"
                    autoFocus
                    className="h-7 w-40 rounded-md border border-border bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onKeyDown={(event) => {
                      if (event.key === "Enter") submitEdit();
                      if (event.key === "Escape") setEditing(null);
                    }}
                  />
                  <SwatchRow value={editing.color} onSelect={(color) => setEditing({ ...editing, color })} />
                  <button
                    type="button"
                    data-testid="day-block-edit-save"
                    className="h-7 rounded-md border border-border px-2.5 text-xs outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={submitEdit}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    data-testid="day-block-edit-cancel"
                    className="h-7 rounded-md px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            );
          }
          return (
            <div
              key={type.id}
              data-testid="day-block-type-row"
              data-type-id={type.id}
              className="flex cursor-grab items-center gap-2.5 border-b border-border px-3 py-1.5 last:border-b-0 hover:bg-foreground/[0.03] active:cursor-grabbing"
              onPointerDown={(event) => {
                if (event.button !== 0 || event.target instanceof Element && event.target.closest("button")) return;
                onDragStart(type.id, event.clientX, event.clientY);
              }}
            >
              <span aria-hidden className="size-3 shrink-0 rounded-[4px]" style={{ background: type.color }} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{type.label}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground" data-testid="day-block-type-count">
                {used === 0 ? "unused" : `${used} on the timeline`}
              </span>
              <button
                type="button"
                aria-label={`Insert ${type.label} at the current time`}
                data-testid="day-block-type-insert"
                className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onInsertAtNow(type.id)}
              >
                <Plus aria-hidden className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Edit ${type.label}`}
                data-testid="day-block-type-edit"
                className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setEditing({ id: type.id, label: type.label, color: type.color })}
              >
                <Pencil aria-hidden className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Remove ${type.label}`}
                data-testid="day-block-type-remove"
                disabled={used > 0}
                title={used > 0 ? "Type in use on the timeline" : "Remove this type"}
                className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35 disabled:hover:text-muted-foreground"
                onClick={() => onRemoveType(type.id)}
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <form
        className="mt-auto flex flex-wrap items-center gap-2 border-t border-border px-3 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitAdd();
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New block type"
          aria-label="New block type name"
          data-testid="day-block-type-name"
          className="h-7 w-40 rounded-md border border-border bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <SwatchRow value={swatch} onSelect={setSwatch} />
        <button
          type="submit"
          data-testid="day-block-type-add"
          className="h-7 rounded-md border border-border px-2.5 text-xs outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
        >
          Add
        </button>
      </form>
    </section>
  );
}
