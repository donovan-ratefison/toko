// Color picker: swatch grid for card and frame colors (feedback-1, design 5.2).
import type { SurfaceColor } from "@/domain/types";
import { cn } from "@/lib/utils";
import { SURFACE_COLORS, SURFACE_LABELS, SWATCH_CLASS } from "./surface-colors";

interface ColorPickerProps {
  value: SurfaceColor | null;
  onChange(color: SurfaceColor | null): void;
  /** false: no "No color" option, for a value that always has a color. */
  allowNone?: boolean;
}

// Soft gray: the ring token is almost black in the light theme and too harsh next to pastel swatches.
const SELECTED_CLASS = "ring-2 ring-muted-foreground/40 ring-offset-2 ring-offset-popover";
// The picker focuses the first swatch when it opens: the browser outline is almost black, use a soft gray one.
const FOCUS_CLASS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-muted-foreground/50";

function NoneOption({ selected, onChange }: { selected: boolean; onChange(): void }) {
  return (
    <button
      type="button"
      data-testid="color-option-none"
      aria-label="No color"
      aria-pressed={selected}
      title="No color"
      onClick={onChange}
      className={cn(
        "flex size-6 items-center justify-center rounded-full border border-border hover:bg-accent",
        FOCUS_CLASS,
        selected && SELECTED_CLASS,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
        <line
          x1="5"
          y1="19"
          x2="19"
          y2="5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function ColorButton({ color, selected, onChange }: { color: SurfaceColor; selected: boolean; onChange(): void }) {
  return (
    <button
      type="button"
      data-testid={`color-option-${color}`}
      aria-label={SURFACE_LABELS[color]}
      title={SURFACE_LABELS[color]}
      aria-pressed={selected}
      onClick={onChange}
      className={cn(
        "size-6 rounded-full border border-border",
        FOCUS_CLASS,
        SWATCH_CLASS[color],
        selected && SELECTED_CLASS,
      )}
    />
  );
}

export function ColorPicker({ value, onChange, allowNone = true }: ColorPickerProps) {
  return (
    <div
      className={cn("grid gap-1.5 p-1", allowNone ? "grid-cols-5" : "grid-cols-4")}
      data-testid="color-picker"
      role="group"
      aria-label="Color"
    >
      {allowNone && <NoneOption selected={value === null} onChange={() => onChange(null)} />}
      {SURFACE_COLORS.map((color) => (
        <ColorButton
          key={color}
          color={color}
          selected={value === color}
          onChange={() => onChange(color)}
        />
      ))}
    </div>
  );
}
